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
 * in (limit, limit + 1000]: just past the server's own cancellation, never far past it.
 *
 * `limit` itself is not inside that band. A client timeout equal to the server's gives up at the
 * instant the database does, which is the same defect as being under it — on 2026-12-18 the
 * search RPC's 5 s server ceiling and the app's 5 s guard were exactly that pair, and the app
 * never read a single 57014. The lower bound is exclusive and this file fails on equality.
 *
 * The exception is a function that carries its own statement_timeout. Those values are read from
 * `supabase/migrations` below rather than typed here, because a number remembered in this file is
 * not the number the database enforces: this guard recorded `search_public_content` at 20_000 for
 * two days after the function had been lowered to 5_000, and the stale copy was the reason the
 * guard stayed green on a pair it should have failed.
 *
 * The role limits are still checked in, because a test cannot read pg_db_role_setting. If the role
 * limits change, this file changes with them, and that is the point: the pair is a decision,
 * recorded. The function limits are not checked in, because the migrations are the record.
 */
import assert from "node:assert/strict";
import { appendFileSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { stripComments } from "../lib/source-code.mjs";

// Which role a call runs as decides the limit. PostgREST sets the role from the key:
// the anon key runs as `anon`, the service key as `service_role`, and the connection itself
// is `authenticator`. Read from pg_db_role_setting on 2026-12-14; `service_role` has no
// setting of its own and inherits the database default.
const ROLE_LIMITS_MS = { anon: 3_000, authenticated: 8_000, authenticator: 8_000, service_role: 120_000 };
const DEFAULT_LIMIT_MS = ROLE_LIMITS_MS.authenticator;
/** How far above the layer's own limit the client may sit, so the server cancellation is read. */
const BAND_MS = 1_000;
/** Roles whose statement timeout is a policy, so the client must outlive it to read its error. */
const BANDED_ROLES = new Set(["anon", "authenticated", "authenticator"]);

const MIGRATIONS_DIR = "supabase/migrations";

/** Milliseconds from a Postgres interval literal: '5s', '20s', '500ms', '2min'. */
function intervalMs(literal) {
  const match = /^([0-9.]+)\s*(ms|s|min|m|h)?$/i.exec(literal.trim());
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const unit = (match[2] ?? "ms").toLowerCase();
  const factor = unit === "ms" ? 1 : unit === "s" ? 1_000 : unit === "min" || unit === "m" ? 60_000 : 3_600_000;
  return Math.round(value * factor);
}

/**
 * The statement_timeout every function carries, read from the migrations that set it.
 *
 * A function's own ceiling overrides its role's, so this is the number a call to that function is
 * really measured against — and it lives in the migration, not in this test. Migrations are read in
 * filename order and the last one to touch a function wins, because that is the order they are
 * applied in.
 *
 * Two forms set it, and both are read: `alter function public.f(...) set statement_timeout = '5s'`
 * (the setting beside the function) and `set statement_timeout to '5s'` in the header of a
 * `create or replace function` body (the setting inside it, which a replaced body carries itself).
 * `alter function ... reset statement_timeout` hands the function back to its role, so it removes
 * the entry rather than leaving a ceiling that no longer exists.
 */
function readFunctionLimits(dir = MIGRATIONS_DIR) {
  const limits = new Map();
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files) {
    // Comments out: the migrations argue about timeouts in prose at length, and a value quoted in
    // that prose must not be read as a value the database was given.
    const sql = stripComments(readFileSync(join(dir, file), "utf8"));
    for (const match of sql.matchAll(
      /alter\s+function\s+(?:public\.)?(\w+)\s*\([^)]*\)\s+set\s+statement_timeout\s*(?:=|to)\s*'([^']+)'/gi,
    )) {
      const ms = intervalMs(match[2]);
      if (ms !== null) limits.set(match[1], { ms, file });
    }
    for (const match of sql.matchAll(/alter\s+function\s+(?:public\.)?(\w+)\s*\([^)]*\)\s+reset\s+statement_timeout/gi)) {
      limits.delete(match[1]);
    }
    for (const match of sql.matchAll(
      /create\s+or\s+replace\s+function\s+(?:public\.)?(\w+)\s*\([\s\S]{0,8000}?\bas\s+\$[a-z]*\$/gi,
    )) {
      const setting = match[0].match(/set\s+statement_timeout\s*(?:=|to)\s*'([^']+)'/i);
      if (!setting) continue;
      const ms = intervalMs(setting[1]);
      if (ms !== null) limits.set(match[1], { ms, file });
    }
  }
  return limits;
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(path)) out.push(path);
  }
  return out;
}

/**
 * The name of the call a `timeoutMs` option belongs to.
 *
 * An option is not a fact about a file; it is a fact about the call whose argument object holds it.
 * So the option's own call is resolved by walking back from the key and balancing brackets: the
 * first `(` that is not already closed by something to its right is the argument list the option
 * sits in, and the identifier in front of it is the callee. Generics between the two
 * (`supabaseServerContentRequest<unknown[]>(`) are skipped.
 *
 * This replaced a 400-character look-back window, which is a guess about layout: a comment or a
 * blank line between the call and the option was enough to push the callee out of the window and
 * the line was skipped. Nine request timeouts were being skipped that way, and the one this guard
 * was written for — `search.ts`, where a three-line comment sits between the call and the option —
 * was among them. A comment cannot move a bracket.
 */
function enclosingCall(source, index) {
  let depth = 0;
  for (let i = index - 1; i >= 0; i--) {
    const char = source[i];
    if (char === ")" || char === "]" || char === "}") depth += 1;
    else if (char === "(" || char === "[" || char === "{") {
      if (depth > 0) {
        depth -= 1;
        continue;
      }
      // An enclosing object or array literal is part of the argument, not the call: keep walking
      // out until the argument list itself is reached.
      if (char !== "(") continue;
      let j = i - 1;
      while (j >= 0 && /\s/.test(source[j])) j--;
      if (source[j] === ">") {
        let angle = 0;
        for (; j >= 0; j--) {
          if (source[j] === ">") angle += 1;
          else if (source[j] === "<") {
            angle -= 1;
            if (angle === 0) {
              j--;
              break;
            }
          }
        }
        while (j >= 0 && /\s/.test(source[j])) j--;
      }
      const end = j + 1;
      while (j >= 0 && /[\w$.]/.test(source[j])) j--;
      const callee = source.slice(j + 1, end);
      return callee || null;
    }
  }
  return null;
}

/** A callee that issues a request: the Supabase helpers, a fetch wrapper, or fetch itself. */
function isRequestCallee(callee) {
  return /Request$/.test(callee) || callee === "fetchWithTimeout" || callee === "fetch";
}

const functionLimits = readFunctionLimits();
// A parser that finds nothing is not a pass. The search RPC is the function this guard exists for,
// and it is the one the migrations have moved twice; if the migrations stop parsing, this fails
// rather than exempting every call to it.
assert.ok(
  functionLimits.has("search_public_content"),
  `no statement_timeout for search_public_content was found in ${MIGRATIONS_DIR} — the migrations are the record and this scan is not reading them`,
);

const offenders = [];
const seen = new Map();
let checked = 0;
let skipped = 0;

for (const path of walk("src")) {
  // Comments out before anything is matched. A comment must not be able to hide a line from this
  // scan, and it must not be able to stand in for one either.
  const source = stripComments(readFileSync(path, "utf8"));
  for (const match of source.matchAll(/timeoutMs:\s*([0-9_]+)/g)) {
    const raw = Number(match[1].replace(/_/g, ""));
    // A timeout only matters when it is an option of a request. The same key names a field in the
    // omnis workflow form - a definition's own timeout, next to maxAttempts and baseDelayMs - which
    // never reaches a database role, and counting it made the ratchet measure its own vocabulary.
    // So a timeout is judged by the call it belongs to, and the call is resolved from the brackets
    // rather than from how much text happens to precede it.
    const callee = enclosingCall(source, match.index);
    if (!callee || !isRequestCallee(callee)) {
      skipped += 1;
      continue;
    }
    // The block a timeout lives in: enough context to see which endpoint it guards.
    //
    // Measured in code, not in characters. Comments are already spaces, but spaces still take up
    // room, and a ten-line comment above a call would push the endpoint out of a fixed character
    // window exactly as it pushed the helper out of the old one. Collapsing whitespace first means
    // the window holds the same amount of code however much prose sits between it.
    const window = source.slice(Math.max(0, match.index - 3000), match.index + 200).replace(/\s+/g, " ");
    // The nearest endpoint named in that window is the one this option guards: two endpoints in one
    // file are not a hypothetical, and the first key in iteration order is not the right answer.
    const namedFunction = [...functionLimits.keys()]
      .map((name) => ({ name, at: window.lastIndexOf(name) }))
      .filter((found) => found.at >= 0)
      .sort((a, b) => b.at - a.at)[0]?.name;
    // Which key the call uses decides which role it runs as, and so which limit applies. The helper
    // that was called answers that directly, and it is the same bracket-resolved callee the request
    // check used: a content read runs as the service role because supabaseServerContentRequest holds
    // the service key. Reading the role out of the text around the option was the same proximity
    // guess that hid nine lines - a long argument list put the helper more than 600 characters
    // behind the option, and the call was judged as `authenticator` when it ran as `service_role`.
    // The surrounding text is only a fallback, for a helper this file has not been taught.
    const calleeRole = /supabaseServerAdminRequest|supabaseServerContentRequest/.test(callee)
      ? "service_role"
      : /supabaseServerAnonRequest/.test(callee)
        ? "anon"
        : null;
    const role =
      calleeRole ?? (/serviceKey/.test(window) ? "service_role" : /anonKey/.test(window) ? "anon" : "authenticator");
    const limit = namedFunction ? functionLimits.get(namedFunction).ms : ROLE_LIMITS_MS[role];
    checked += 1;
    // The band, not a ceiling. At or below the server limit the client gives up first: the
    // connection drops, the server goes on to cancel at its own limit, nobody reads that
    // cancellation, and the reader gets a generic timeout instead of the sentence that says what
    // happened. Far above it, the client waits past a cancellation it will never see, which is the
    // waste this ratchet was written to stop. So the client sits just above the server: long enough
    // for the server's own error to arrive, short enough that it never waits on nothing. 1000ms is a
    // round trip plus slack. A real path that needs more is a measurement, and it changes the band
    // with a number.
    // The band applies where the limit is a policy someone set for this API: anon at 3s and
    // authenticator at 8s, and a function that carries its own. It does not apply to service_role,
    // whose 120s is the database default rather than a decision - no reader should wait two
    // minutes for a cancellation to be readable, so there the old ceiling is the whole rule.
    const banded = Boolean(namedFunction) || BANDED_ROLES.has(role);
    const outOfBand = banded ? raw <= limit || raw > limit + BAND_MS : raw >= limit;
    if (outOfBand) {
      const line = source.slice(0, match.index).split("\n").length;
      const judgement = namedFunction
        ? `${namedFunction}'s ${limit}ms (${functionLimits.get(namedFunction).file})`
        : `${role}'s ${limit}ms`;
      // The key is the finding, not its line. A keyed-by-line ratchet reds whenever unrelated lines
      // are added above an offender, which teaches everyone to rewrite the baseline without reading
      // it - and a guard nobody reads is a ritual. The line stays in the message, where it is useful.
      //
      // The occurrence number keeps the count honest: three identical offenders in one file are three
      // entries, so adding a fourth is still caught. It counts in source order, so adding lines above
      // them does not renumber anything.
      const base = `${path}  timeoutMs ${raw}ms must sit above ${judgement} and no higher than ${limit + BAND_MS}ms`;
      const occurrence = (seen.get(base) ?? 0) + 1;
      seen.set(base, occurrence);
      offenders.push({
        key: occurrence === 1 ? base : `${base} (occurrence ${occurrence})`,
        message: `${path}:${line}  timeoutMs ${raw}ms must sit above ${judgement} and no higher than ${limit + BAND_MS}ms${occurrence === 1 ? "" : ` (occurrence ${occurrence})`}`,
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
