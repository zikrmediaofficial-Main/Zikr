#!/usr/bin/env node
/**
 * One hold for every deploy step that cannot measure or cannot act because Supabase is restricted.
 *
 * On 22 December the project answered HTTP 402 "exceed_egress_quota" for hours. Three different
 * deploy steps died on it for the same reason and each was found separately:
 *
 *   - Prove the admin Worker can read its data  -> 503 read_failed, now held;
 *   - Mint the admin sweep's session            -> the password grant answered 402, fixed last;
 *   - Retire the Worker page cache              -> the version bump answered 402.
 *
 * The first two were fixed one at a time and the second stayed red for hours because nobody had
 * asked which step ran FIRST. This module is the answer to that: one decision, one date, one
 * sentence, so a reader does not have to work out that the hold on one step covers another.
 *
 * A gate that cannot measure is not a gate, and a pipeline that is red every day for a reason
 * nobody can fix teaches people to ignore red. So while the hold is in force the step says in
 * capitals what it did not do, that the deploy is unverified on that surface, and that this is not
 * a pass. On 7 January the hold has passed and the same step fails again by itself.
 *
 * Usage:
 *   node scripts/ci/restriction-hold.mjs --label "ADMIN SURFACE UNMEASURED" \
 *     --reason "The password grant answered 402." [--required true] [--hold-until 2027-01-06]
 *
 * Prints the annotation and exits 0 when held (or when the step is not required), 1 when the
 * requirement bites. --state prints held|expired|unset instead, for a shell that decides itself.
 */
import { pathToFileURL } from "node:url";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Whether the hold is in force on a given day.
 *
 * "unset" for an empty or malformed date, and it holds nothing: a date written 2026-01-06 instead
 * of 2027-01-06 is in the past and would hold nothing, which is the mistake this shape exists to
 * make visible rather than silent.
 */
export function holdState({ today, holdUntil }) {
  if (typeof holdUntil !== "string" || !ISO_DATE.test(holdUntil.trim())) return "unset";
  if (typeof today !== "string" || !ISO_DATE.test(today.trim())) return "unset";
  return today.trim() <= holdUntil.trim() ? "held" : "expired";
}

/** A message that is the Supabase restriction, rather than some other failure wearing its shape. */
export function isRestriction(message) {
  return /exceed_egress_quota|\b402\b/i.test(String(message ?? ""));
}

/**
 * The decision: what to print and what to exit with.
 *
 * required=false keeps the old behaviour for surfaces that were never required: a notice and a
 * green run, which is right for a measurement nobody has asked for yet.
 */
export function decide({ label, reason, required, today, holdUntil }) {
  const state = holdState({ today, holdUntil });
  const held = state === "held";
  const text = String(reason ?? "").trim();
  if (required && !held) {
    const why =
      state === "unset"
        ? " (the hold date is empty or malformed, so it holds nothing)"
        : state === "expired"
          ? ` (the hold ended on ${holdUntil}, so it holds nothing today)`
          : "";
    return {
      state,
      held: false,
      exitCode: 1,
      annotation: "::error::",
      message: `${label}. ${text}${why}`,
    };
  }
  if (held) {
    return {
      state,
      held: true,
      exitCode: 0,
      annotation: "::warning::",
      message:
        `${label} - HELD UNTIL ${holdUntil} by the owner's decision of 22 Dec: Supabase is restricted until 6 Jan 2027 ` +
        `and nobody in this repository can fix that. This deploy proceeds unverified on that surface; it is NOT a pass. ` +
        `${text} The hold expires by itself on 7 January, when this step fails the deploy again.`,
    };
  }
  return {
    state,
    held: false,
    exitCode: 0,
    annotation: "::notice::",
    message: `${label}. ${text}`,
  };
}

function parseArgs(argv) {
  const args = { label: "", reason: "", required: false, holdUntil: "", today: "", state: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--label") args.label = argv[++i] ?? "";
    else if (arg === "--reason") args.reason = argv[++i] ?? "";
    else if (arg === "--required") args.required = (argv[++i] ?? "").trim().toLowerCase() === "true";
    else if (arg === "--hold-until") args.holdUntil = argv[++i] ?? "";
    else if (arg === "--today") args.today = argv[++i] ?? "";
    else if (arg === "--state") args.state = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const today = args.today || new Date().toISOString().slice(0, 10);
  if (args.state) {
    process.stdout.write(`${holdState({ today, holdUntil: args.holdUntil })}\n`);
    return;
  }
  const verdict = decide({
    label: args.label,
    reason: args.reason,
    required: args.required,
    today,
    holdUntil: args.holdUntil,
  });
  process.stdout.write(`${verdict.annotation}${verdict.message}\n`);
  process.exit(verdict.exitCode);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
