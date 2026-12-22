#!/usr/bin/env node
/**
 * The verdict for the admin data probe, as a decision instead of a status comparison.
 *
 * The deploy step that proves the admin Worker can read its own data used to read the HTTP code
 * and nothing else. On 2026-12-22 it got a 503 whose body was the Worker's own answer -
 * {"ok":false,"code":"read_failed"} - and the step reported "refused before it reached the
 * Worker". The Worker had answered. It said its read failed. The message sent the next person to
 * look at Bot Fight Mode, which had nothing to do with it, and the deploy's red stayed unexplained
 * for a day.
 *
 * A status code names the layer that answered, but only the body says who answered. The Worker
 * always answers JSON with a boolean `ok`; the edge answers an HTML challenge page or a bare
 * "error code: NNNN". So the body decides, and the status is a fallback for when there is no body
 * worth reading.
 *
 * The hold exists because a gate that cannot measure is not a gate. While Supabase is restricted
 * (until 6 January 2027, the owner's decision of 22 Dec), the admin Worker's read fails for a
 * reason nobody in the repository can fix, and a deploy that is red every day for fifteen days is
 * a deploy nobody reads - the next real red lands in a sea of red. So the read failure is a loud
 * warning with an expiry date, and it says in capitals that it is not a pass. The hold covers the
 * read failure only: a refusal at the edge is a different cause and still fails the deploy.
 *
 * Usage, as a kind for the retry loop:
 *   node scripts/ci/admin-data-probe-verdict.mjs --kind --code 503 --body-file /tmp/body.json
 * Usage, as the verdict that prints its annotation and sets the exit code:
 *   node scripts/ci/admin-data-probe-verdict.mjs --code 503 --body-file /tmp/body.json \
 *     --hold-until 2027-01-06
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Codes only Cloudflare produces, used when a body cannot be read at all. */
const EDGE_CODES = new Set(["000", "1027", "520", "521", "522", "523", "524"]);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The Worker's own answer, or null.
 *
 * The Worker's contract is a JSON object carrying a boolean `ok`. Anything else - an HTML
 * challenge page, a bare "error code: 1027" line, an empty body from a connection that never
 * opened, or JSON that is not this shape - is not the Worker speaking and returns null.
 */
export function workerBody(body) {
  if (typeof body !== "string") return null;
  const trimmed = body.trim();
  if (trimmed === "") return null;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  if (typeof parsed.ok !== "boolean") return null;
  return parsed;
}

/** What the probe actually saw: the Worker reading, the Worker failing, or something else. */
export function classifyProbe({ code, body }) {
  const worker = workerBody(body);
  if (worker) return worker.ok ? "ok" : "worker-error";
  // No body from the Worker. A 200 without its answer is still not a measurement.
  if (String(code) === "200") return "unreadable";
  return "edge-refused";
}

/**
 * Whether the hold is in force on a given day.
 *
 * "unset" is returned for an empty or malformed date and it holds nothing: a date written
 * 2026-01-06 instead of 2027-01-06 is in the past and would hold nothing, which is the mistake
 * this shape exists to make visible rather than silent.
 */
export function holdState({ today, holdUntil }) {
  if (typeof holdUntil !== "string" || !ISO_DATE.test(holdUntil.trim())) return "unset";
  if (typeof today !== "string" || !ISO_DATE.test(today.trim())) return "unset";
  return today.trim() <= holdUntil.trim() ? "held" : "expired";
}

/** The read the Worker said failed, when it named one. */
function readName(worker) {
  if (!worker) return "";
  const code = typeof worker.code === "string" ? worker.code : "";
  return code;
}

/**
 * The whole decision: what happened, whether the hold excuses it, what to print, and the exit code.
 */
export function decide({ code, body, today, holdUntil }) {
  const kind = classifyProbe({ code, body });
  const worker = workerBody(body);
  const read = readName(worker);
  const readText = read ? ` (${read})` : "";

  if (kind === "ok") {
    return {
      kind,
      held: false,
      exitCode: 0,
      annotation: "::notice::",
      message: `the admin Worker read its data (HTTP ${code})`,
    };
  }

  if (kind === "edge-refused") {
    return {
      kind,
      held: false,
      exitCode: 1,
      annotation: "::error::",
      message:
        `the admin data probe was refused before it reached the Worker (HTTP ${code}), so this deploy cannot be called verified: ` +
        `nothing showed the admin Worker can read its data. The hold does not cover this: it is a refusal at the edge, not the ` +
        `Supabase read failure it was written for. Re-run the probe, or re-dispatch once the edge stops refusing.`,
    };
  }

  if (kind === "unreadable") {
    return {
      kind,
      held: false,
      exitCode: 1,
      annotation: "::error::",
      message: `the admin data probe answered HTTP 200 with a body that is not the Worker's answer, so nothing was proved. The Worker answers JSON with a boolean ok; this was not that.`,
    };
  }

  // The Worker answered and its own read failed.
  const state = holdState({ today, holdUntil });
  const detail = `the admin Worker's data read answered HTTP ${code}${readText}`;
  if (state === "held") {
    return {
      kind,
      held: true,
      exitCode: 0,
      annotation: "::warning::",
      message:
        `ADMIN DATA UNVERIFIED - HELD UNTIL ${holdUntil} by the owner's decision of 22 Dec: ${detail} because Supabase is ` +
        `restricted until 6 Jan 2027, which nobody in this repository can fix. This deploy proceeds unverified on the admin ` +
        `surface; it is NOT a pass. Every admin screen may render «غير متاح» instead of failing loudly. The hold expires by ` +
        `itself on 7 January, when this check fails the deploy again.`,
    };
  }
  const why = state === "unset" ? " (the hold date is empty or malformed, so it holds nothing)" : "";
  return {
    kind,
    held: false,
    exitCode: 1,
    annotation: "::error::",
    message: `${detail}${why}. Every admin screen would render «غير متاح» instead of failing loudly.`,
  };
}

function parseArgs(argv) {
  const args = { kind: false, code: "", bodyFile: "", holdUntil: "", today: "" };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--kind") args.kind = true;
    else if (arg === "--code") args.code = argv[++i] ?? "";
    else if (arg === "--body-file") args.bodyFile = argv[++i] ?? "";
    else if (arg === "--hold-until") args.holdUntil = argv[++i] ?? "";
    else if (arg === "--today") args.today = argv[++i] ?? "";
    else throw new Error(`unknown argument: ${arg}`);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  let body = "";
  if (args.bodyFile) {
    try {
      body = readFileSync(args.bodyFile, "utf8");
    } catch {
      body = "";
    }
  }
  if (args.kind) {
    process.stdout.write(`${classifyProbe({ code: args.code, body })}\n`);
    return;
  }
  const today = args.today || new Date().toISOString().slice(0, 10);
  const verdict = decide({ code: args.code, body, today, holdUntil: args.holdUntil });
  process.stdout.write(`${verdict.annotation}${verdict.message}\n`);
  process.exit(verdict.exitCode);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
