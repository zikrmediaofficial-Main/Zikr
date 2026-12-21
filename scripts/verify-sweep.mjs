// Run every verify-*.mjs and report only what is NEW since main.
//
// This repo keeps the same rule in many places: a page's permission, a route's canonical path, the
// shape of a panel. The scripts under scripts/verify-* check those rules, and a change that moves a
// rule breaks every copy of it. Twice on 21 December a verifier that nobody had opened failed a pull
// request for exactly that reason, and both times it was found by CI minutes after the push rather
// than by the person who made the change.
//
// Running all of them is not enough on its own: a dozen fail for reasons that have nothing to do
// with any change - a missing environment variable, no network, a live endpoint - and a check that
// reports those every time is a check everybody learns to ignore. So this diffs against a baseline
// of "fails on main too":
//
//   fails and is in the baseline      -> known, reported as a count, not a failure
//   fails and is NOT in the baseline  -> failure, with the script named
//   passes and IS in the baseline     -> failure too, so the baseline cannot rot
//
// The last line matters as much as the first: a baseline that only grows is a graveyard, and one
// that has to shrink when something is fixed is a ratchet.
//
//   node scripts/verify-sweep.mjs                 check against the baseline
//   node scripts/verify-sweep.mjs --write-baseline record what fails today (run it on main)

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const BASELINE_PATH = "scripts/verify-sweep-baseline.json";
const PER_SCRIPT_TIMEOUT_MS = 120_000;

const scripts = readdirSync("scripts")
  .filter((name) => /^verify-.*\.mjs$/.test(name))
  .sort();

if (scripts.length === 0) {
  console.error("verify-sweep: found no scripts/verify-*.mjs - refusing to report a clean sweep of nothing.");
  process.exit(2);
}

const failures = [];
const timedOut = [];
const passes = [];
for (const name of scripts) {
  const run = spawnSync(process.execPath, [`scripts/${name}`], {
    encoding: "utf8",
    timeout: PER_SCRIPT_TIMEOUT_MS,
  });
  // A script killed for taking too long is not the same as one that ran and failed, and the
  // difference decides whether the reader has a finding or a broken instrument. It still fails the
  // sweep - an unmeasured check has not passed - but it is named as what it is.
  if (run.error && run.error.code === "ETIMEDOUT") {
    timedOut.push(name);
    failures.push(name);
  } else if (run.status === 0) {
    passes.push(name);
  } else {
    failures.push(name);
  }
}

if (process.argv.includes("--write-baseline")) {
  writeFileSync(BASELINE_PATH, JSON.stringify(failures.sort(), null, 2) + "\n");
  console.log(
    `verify-sweep: recorded ${failures.length} failing of ${scripts.length} in ${BASELINE_PATH}. ` +
      "Run this on main, not on a branch, or the baseline records the branch's own breakage.",
  );
  process.exit(0);
}

let baseline = [];
if (existsSync(BASELINE_PATH)) {
  baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
} else {
  console.error(
    `verify-sweep: ${BASELINE_PATH} is missing, so every environment failure would read as a finding. ` +
      "Run with --write-baseline on main first.",
  );
  process.exit(2);
}

const baselineSet = new Set(baseline);
const newFailures = failures.filter((name) => !baselineSet.has(name));
const nowPassing = baseline.filter((name) => passes.includes(name));

console.log(
  `verify-sweep: ${scripts.length} scripts, ${passes.length} pass, ${failures.length} fail, ` +
    `${failures.length - newFailures.length} of those known on main.`,
);
if (newFailures.length > 0) {
  console.error("verify-sweep: these fail here and pass on main - they are this change's:");
  for (const name of newFailures) {
    const why = timedOut.includes(name) ? ` (timed out after ${PER_SCRIPT_TIMEOUT_MS / 1000}s - a failed measurement, not a failed check)` : "";
    console.error(`  ✗ ${name}${why}`);
  }
}
if (nowPassing.length > 0) {
  console.error("verify-sweep: these pass now but are recorded as failing on main - drop them from the baseline:");
  for (const name of nowPassing) console.error(`  ✓ ${name}`);
}
if (newFailures.length > 0 || nowPassing.length > 0) process.exit(1);
console.log("verify-sweep: nothing new fails, and nothing recorded as failing has started to pass.");
