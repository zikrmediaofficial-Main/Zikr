/**
 * An app timeout above the database's limit is decoration.
 *
 * PostgREST connects as `authenticator`, whose role setting on production is
 * statement_timeout=8s (`anon` 3s, `authenticated` 8s, database default 120s — read from
 * pg_db_role_setting on 2026-12-14). The search RPC carried `timeoutMs: 12_000`, so the
 * database cancelled at eight seconds and the app's twelve-second guard never ran: the code
 * described a decision the system never made, and the fallback fired for a reason the app
 * could not see. That is #584.
 *
 * The rule this enforces: an app-side request timeout must sit below the statement timeout of
 * the role that request connects as, so the app decides what to do about a slow answer instead
 * of racing a cancellation it never sees.
 *
 * That sentence is why the band exists, and it is half the rule. A client strictly below the
 * server gives up first, so the server cancellation arrives with nobody listening and the
 * reader gets a generic timeout instead of the sentence that says what happened. A client far
 * above the server waits on an answer the database already killed. The client therefore belongs
 * in [limit, limit + 1000]: just past the server own cancellation, never far past it.
 *
 * The exception is a function that carries its own statement_timeout. `search_public_content`
 * now sets 20s on itself, so a 12s app guard against it is correctly ordered — the app sits
 * below the function's limit even though it sits above the role's.
 *
 * The numbers are checked in because a test cannot read pg_db_role_setting. If the role limits
 * change, this file changes with them, and that is the point: the pair is a decision, recorded.
 */
import assert from "node:assert/strict";
import { appendFileSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// Which role a call runs as decides the limit. PostgREST sets the role from the key:
// the anon key runs as `anon`, the service key as `service_role`, and the connection itself
// is `authenticator`. Read from pg_db_role_setting on 2026-12-14; `service_role` has no
// setting of its own and inherits the database default.
const ROLE_LIMITS_MS = { anon: 3_000, authenticated: 8_000, authenticator: 8_000, service_role: 120_000 };
const DEFAULT_LIMIT_MS = ROLE_LIMITS_MS.authenticator;
/** How far above the layer own limit the client may sit, so the server cancellation is read. */
const BAND_MS = 1_000;
/** Roles whose statement timeout is a policy, so the client must outlive it to read its error. */
const BANDED_ROLES = new Set(["anon", "authenticated", "authenticator"]);

/** Functions that carry their own statement_timeout, and the value they carry. */
const FUNCTION_LIMITS_MS = { search_public_content: 20_000 };

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(path)) out.push(path);
  }
  return out;
}


const offenders = [];
const seen = new Map();
let checked = 0;
let skipped = 0;

for (const path of walk("src")) {
  const source = readFileSync(path, "utf8");
  for (const match of source.matchAll(/timeoutMs:\s*([0-9_]+)/g)) {
    const raw = Number(match[1].replace(/_/g, ""));
    // A timeout only matters when it is an option of a request. The same key names a field in the
    // omnis workflow form - a definition's own timeout, next to maxAttempts and baseDelayMs - which
    // never reaches a database role, and counting it made the ratchet measure its own vocabulary.
    // So a timeout is judged only where the code around it calls a request helper.
    const callWindow = source.slice(Math.max(0, match.index - 400), match.index);
    const isRequestCall =
      /supabaseServer[A-Za-z]*Request\s*[<(]/.test(callWindow) ||
      /fetchWithTimeout\s*\(/.test(callWindow) ||
      /(^|[^.\w])fetch\s*\(/.test(callWindow);
    if (!isRequestCall) {
      skipped += 1;
      continue;
    }
    // The block a timeout lives in: enough context to see which endpoint it guards.
    const window = source.slice(Math.max(0, match.index - 600), match.index + 200);
    const namedFunction = Object.keys(FUNCTION_LIMITS_MS).find((name) => window.includes(name));
    // Which key the call uses decides which role it runs as, and so which limit applies.
    // A content read now runs as the service role: supabaseServerContentRequest holds the service key.
    const role = /supabaseServerAdminRequest|supabaseServerContentRequest|serviceKey/.test(window)
      ? "service_role"
      : /supabaseServerAnonRequest|anonKey/.test(window)
        ? "anon"
        : "authenticator";
    const limit = namedFunction ? FUNCTION_LIMITS_MS[namedFunction] : ROLE_LIMITS_MS[role];
    checked += 1;
    // The band, not a ceiling. Below the server limit the client gives up first: the connection
    // drops, the server goes on to cancel at its own limit, nobody reads that cancellation, and the
    // reader gets a generic timeout instead of the sentence that says what happened. Far above it,
    // the client waits past a cancellation it will never see, which is the waste this ratchet was
    // written to stop. So the client sits just above the server: long enough for the server own
    // error to arrive, short enough that it never waits on nothing. 1000ms is a round trip plus
    // slack. A real path that needs more is a measurement, and it changes the band with a number.
    // The band applies where the limit is a policy someone set for this API: anon at 3s and
    // authenticator at 8s, and a function that carries its own. It does not apply to service_role,
    // whose 120s is the database default rather than a decision - no reader should wait two
    // minutes for a cancellation to be readable, so there the old ceiling is the whole rule.
    const banded = Boolean(namedFunction) || BANDED_ROLES.has(role);
    const outOfBand = banded ? raw < limit || raw > limit + BAND_MS : raw >= limit;
    if (outOfBand) {
      const line = source.slice(0, match.index).split("\n").length;
      const judgement = namedFunction ? `${namedFunction}'s ${limit}ms` : `${role}'s ${limit}ms`;
      // The key is the finding, not its line. A keyed-by-line ratchet reds whenever unrelated lines
      // are added above an offender, which teaches everyone to rewrite the baseline without reading
      // it - and a guard nobody reads is a ritual. The line stays in the message, where it is useful.
      //
      // The occurrence number keeps the count honest: three identical offenders in one file are three
      // entries, so adding a fourth is still caught. It counts in source order, so adding lines above
      // them does not renumber anything.
      const base = `${path}  timeoutMs ${raw}ms is outside ${judgement} + 1000ms (or below it)`;
      const occurrence = (seen.get(base) ?? 0) + 1;
      seen.set(base, occurrence);
      offenders.push({
        key: occurrence === 1 ? base : `${base} (occurrence ${occurrence})`,
        message: `${path}:${line}  timeoutMs ${raw}ms is outside ${judgement} + 1000ms (or below it)${occurrence === 1 ? "" : ` (occurrence ${occurrence})`}`,
      });
    }
  }
}

assert.ok(checked > 0, "no request timeouts were found — the scan is looking in the wrong place");

// A ratchet, because the class is wider than one fix. The offenders found on the first run are
// recorded rather than fixed blind: each needs the call's role confirmed before its timeout is
// changed, and changing dozens at once tonight would be a different repair. What the ratchet
// holds is that the list cannot grow, and it prints the ones that have since been fixed.
const BASELINE_PATH = "scripts/app-timeouts-baseline.json";
if (process.argv.includes("--write-baseline")) {
  const { writeFileSync } = await import("node:fs");
  writeFileSync(BASELINE_PATH, JSON.stringify([...new Set(offenders.map((finding) => finding.key))].sort(), null, 2) + "\n");
  console.log(`recorded ${offenders.length} offender(s) in ${BASELINE_PATH}`);
  process.exit(0);
}
let baseline = [];
try {
  baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
} catch {
  baseline = [];
}
const known = new Set(baseline);
const offenderKeys = new Set(offenders.map((finding) => finding.key));
const added = offenders.filter((finding) => !known.has(finding.key));
const fixed = baseline.filter((key) => !offenderKeys.has(key));

// The ratchet fails closed in both directions. A new offender is red, and a recorded offender
// that has stopped offending is red too, because a baseline entry nobody removes becomes a
// permanent exemption. The entry leaves in the change that fixed it, alongside that fix - never
// on its own, deleted to turn this green.
const summary = `app-timeouts ratchet: ${offenders.length} recorded of ${checked} request timeout(s) scanned, ${skipped} timeoutMs field(s) that are not a request call, ${fixed.length} fixed since the baseline`;
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");

assert.deepEqual(
  added,
  [],
  `a new app timeout above the layer that enforces one is decoration:\n${added.map((finding) => finding.message).join("\n")}`,
);
assert.equal(
  fixed.length,
  0,
  `${fixed.length} recorded offender(s) no longer offend. Remove them from ${BASELINE_PATH} in the change that fixed them, not on their own to make this pass:\n${fixed.join("\n")}`,
);

console.log(
  `app-timeouts-below-role-limits: ok (${checked} request timeout(s) checked against the role each call runs as; ${skipped} timeoutMs field(s) skipped as not a request call; ${offenders.length} recorded, ${fixed.length} fixed since the baseline)`,
);
