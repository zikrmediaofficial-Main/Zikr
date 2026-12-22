import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { stripComments } from "../lib/source-code.mjs";

/**
 * The step that retires the page cache must fail when the bump fails.
 *
 * Measured on 22 December, in the 01:21Z deploy: the bump answered HTTP 402 exceed_egress_quota,
 * the step "Retire the Worker page cache for this build" concluded SUCCESS, and the page cache kept
 * serving the previous build under an unchanged token for a day. The script was not the defect -
 * scripts/ci/bump-cache-version.mjs already exits 1 - the step was:
 *
 *   node scripts/ci/bump-cache-version.mjs | tee -a "$GITHUB_STEP_SUMMARY"
 *
 * takes the status of `tee`, which is 0, so the shell threw the script's verdict away. One missing
 * `set -o pipefail` in a three-thousand-line workflow turned a failed cache retirement into a green
 * step, and that is what this test exists to stop coming back.
 *
 * Two halves, because a fix to either alone still loses the failure: the script must exit non-zero,
 * and the step must not swallow it.
 */

const STEP = "Retire the Worker page cache for this build";
const BUMP = "node scripts/ci/bump-cache-version.mjs";
/**
 * The workflow with its comments removed, so a comment cannot satisfy this guard.
 *
 * The YAML `#` lines go first and by hand: `stripComments` knows line and block comments, and a YAML
 * comment is full of apostrophes ("a step's status") that would open a string it never closes and
 * blank the rest of the file. Removing them first leaves only code for the stripper to read, and
 * neither step changes the line count, so a reported line still points at the real one.
 */
function withoutComments(source) {
  return stripComments(source.replace(/^[ \t]*#.*$/gm, ""));
}

const file = withoutComments(readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8"));

// Scoped to the deploy job, not the whole file: other jobs have their own steps, and a whole-file
// search would accept a pipefail set in a job that never runs this step.
const start = file.indexOf("\n  deploy:\n");
assert.ok(start >= 0, "the deploy workflow must still have a job named deploy");
const rest = file.slice(start + 1);
const next = /\n  [a-zA-Z0-9_-]+:\n/.exec(rest.slice("deploy:".length + 2));
const workflow = next ? rest.slice(0, "deploy:".length + 2 + next.index) : rest;

// The newline matters: "Deploy" is a prefix of "Deploy the admin worker", and a prefix match would
// report the wrong step - the same mistake #1809's ordering test caught in its own author.
const marker = `      - name: ${STEP}\n`;
const first = workflow.indexOf(marker);
assert.ok(
  first >= 0,
  `the deploy workflow must still have a step named "${STEP}" - if it was renamed, update this test rather than deleting the assertion`,
);
assert.equal(
  workflow.indexOf(marker, first + marker.length),
  -1,
  `the deploy workflow has more than one step named "${STEP}", so this test would not know which one it read`,
);

// The step's own block: from its name to the next step. A guard that reads past the end of the step
// would accept a pipefail set somewhere below it and prove nothing.
const after = workflow.slice(first + marker.length);
const nextStep = after.search(/\n {6}- name: /);
const step = nextStep === -1 ? after : after.slice(0, nextStep);

assert.ok(step.includes(BUMP), `"${STEP}" must still run ${BUMP}: this test reads the step that retires the cache`);

// Half one: the shell must not discard the script's exit status. The bump is piped to tee, so
// without pipefail the step's status is tee's, which is 0 on a 402.
assert.match(
  step,
  /^\s+set -[a-z]*o pipefail\s*$/m,
  `"${STEP}" must set pipefail: its bump is piped to tee, so without it a failed bump reports SUCCESS - which is how a 402 hid for a day`,
);

// Half two: the script itself must fail. A pipefail around a script that always exits 0 is the same
// green step with more lines.
const script = stripComments(readFileSync("scripts/ci/bump-cache-version.mjs", "utf8"));
// The one failure this script may hold is the Supabase restriction, and it holds it through the
// shared decision. Everything else still exits 1: a bump that failed for any other reason is the
// defect this script exists to make loud.
assert.match(
  script,
  /if \(isRestriction\(message\)\)[\s\S]{0,900}?process\.exit\(verdict\.exitCode\)[\s\S]{0,200}?process\.exit\(1\)/,
  "scripts/ci/bump-cache-version.mjs must exit non-zero when the bump fails for anything but the restriction: pipefail only carries a verdict that exists",
);
{
  const { decide } = await import("../ci/restriction-hold.mjs");
  const held = decide({ label: "PAGE CACHE ROW NOT BUMPED", reason: "bump answered 402", required: true, today: "2026-12-22", holdUntil: "2027-01-06" });
  assert.equal(held.exitCode, 0, "the restriction is held, not red");
  const expired = decide({ label: "PAGE CACHE ROW NOT BUMPED", reason: "bump answered 402", required: true, today: "2027-01-07", holdUntil: "2027-01-06" });
  assert.equal(expired.exitCode, 1, "and after the hold it fails the deploy again");
}

console.log(`deploy cache step: "${STEP}" fails when the bump fails, and the bump reports the failure`);
