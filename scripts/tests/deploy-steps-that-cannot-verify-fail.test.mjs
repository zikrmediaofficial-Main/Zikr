/**
 * Six branches in deploy-cloudflare.yml where a green run used to mean less than it looked.
 *
 * The inventory that produced this test is in the todo "Deploy workflow cannot report success without
 * deploying". On main f3175cf4 the file had 20 `exit 0` statements in non-success branches; three of
 * them were the defect and three were a degraded measurement reported as a clean one. The line
 * numbers below are from that commit, and each assertion matches the branch by its text so a
 * re-indent does not break the test while a behaviour change does.
 *
 *   L1280  the admin data probe was refused before it reached the Worker      -> must fail
 *   L1587  the health endpoint answered a 1027 quota page                     -> must fail
 *   L2483  could not read the served commit after a rollback or cancellation  -> must fail
 *   L1985  the contrast net fell back to the committed baseline reference     -> stays green, says so
 *   L2167  no page was in scope for the contrast net                          -> stays green, says so
 *   L2279  the admin surface was not measured                                 -> stays green, says so
 *
 * A workflow change that parses is not a workflow change that fails when it should, so every case is
 * asserted by name: what the branch prints, and what it exits with.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments, stripCommentsForFile } from "../lib/source-code.mjs";

// Comments stripped: a guard that matches source text without stripping them can be satisfied by
// writing about the thing instead of doing it, and this file asserts on the text of the deploy
// workflow and of the probe's verdict module.
// The workflow is YAML, so its `#` lines go first and by hand: an apostrophe in a YAML comment
// ("next build's workers") would open a single-quoted string in the JavaScript scanner that
// never closes, blanking the rest of the file. Same pattern as deploy-bump-fails-the-step.
const workflow = stripCommentsForFile(
  ".github/workflows/deploy-cloudflare.yml",
  readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8"),
);

/** The lines of the branch that starts at the first line containing `marker`, up to its `fi`/`}`. */
function branchAfter(marker) {
  const at = workflow.indexOf(marker);
  assert.notEqual(at, -1, `the branch "${marker}" must exist`);
  // Start at the beginning of the line that carries the marker: the marker is usually inside the
  // echo's message, and the ::error:: or ::warning:: prefix is at the start of that same line.
  const start = workflow.lastIndexOf("\n", at) + 1;
  const rest = workflow.slice(start);
  const end = rest.search(/\n\s*(fi|\})\s*\n/);
  assert.notEqual(end, -1, `the branch "${marker}" must end`);
  return rest.slice(0, end);
}

// The three that could not verify the deploy.
{
  // The message moved into scripts/ci/admin-data-probe-verdict.mjs when the classification became a
  // decision instead of a status comparison: the step asks which of the three it saw and exits with
  // the answer. The contract is unchanged - a probe that cannot verify is an error and fails the run
  // - so the assertion follows it rather than being deleted.
  const verdictModule = stripComments(readFileSync("scripts/ci/admin-data-probe-verdict.mjs", "utf8"));
  assert.match(
    verdictModule,
    /if \(kind === "edge-refused"\)[\s\S]{0,200}annotation: "::error::"/,
    "L1280: a refused admin probe must be an error, not a warning",
  );
  assert.match(
    verdictModule,
    /if \(kind === "edge-refused"\)[\s\S]{0,200}exitCode: 1/,
    "L1280: and must fail the run - a deploy that cannot show the panel reads its data is unverified",
  );
  const adminStep = workflow.slice(workflow.indexOf("Prove the admin Worker can read its data"));
  assert.match(
    adminStep,
    /verdict "\$refused"\n\s+exit \$\?/,
    "L1280: the step must exit with the verdict's code instead of deciding the colour itself",
  );
}
{
  const quota = branchAfter("this deploy cannot be verified: Cloudflare answered the health endpoint");
  assert.match(quota, /::error::/, "L1587: a 1027 quota page must be an error");
  assert.match(quota, /exit 1/, "L1587: the request never reached our Worker, so the run cannot show its upload landed");
  assert.doesNotMatch(quota, /exit 0/, "L1587: it must not exit 0");
}
{
  const afterRollback = branchAfter("could not read the served commit from $base/api/health");
  assert.match(afterRollback, /::error::/, "L2483: not knowing where production is must be an error");
  assert.match(afterRollback, /exit 1/, "L2483: after a rollback, a run that cannot say where production is has not finished");
  assert.doesNotMatch(afterRollback, /exit 0/, "L2483: it must not exit 0");
}

// The three where the deploy happened and the measurement was degraded: green, but named.
for (const [label, marker, expected] of [
  ["L1985", "COVERAGE: contrast net fell back to the committed reference", /contrast net fell back/],
  ["L2167", "COVERAGE: no page was in scope for this commit", /no page was in scope/],
  ["L2279", "COVERAGE: the admin surface was not measured", /admin surface was not measured/],
]) {
  const at = workflow.indexOf(marker);
  assert.notEqual(at, -1, `${label}: the degraded measurement must record itself for the coverage line`);
  const lineEnd = workflow.indexOf("\n", at);
  const line = workflow.slice(workflow.lastIndexOf("\n", at) + 1, lineEnd);
  assert.match(line, expected, `${label}: the recorded line must say what was not measured`);
  assert.ok(line.includes(">> /tmp/measurement-coverage.txt"), `${label}: and it must reach the line a person reads`);
  assert.doesNotMatch(line, /exit 1/, `${label}: a degraded measurement must not fail the deploy`);
}

// And the line a person reads, printed once at the end of the deploy job.
{
  const collector = workflow.indexOf("- name: Measurement coverage");
  assert.notEqual(collector, -1, "a Measurement coverage step must exist");
  // The deploy job used to end where the baseline job began. That job moved to the schedule
  // (the sweep leaves the deploy), so the deploy job now ends at the conclusion job; the rule
  // is unchanged — the collector sits inside the deploy job, after the steps that write lines.
  const jobEnd = workflow.indexOf("\n  conclusion:", collector);
  assert.notEqual(jobEnd, -1, "and it must sit inside the deploy job, after the steps that write the lines");
  assert.ok(collector < jobEnd, "the collector must be in the deploy job");
  const block = workflow.slice(collector, jobEnd);
  assert.match(block, /Every measurement this run was meant to take, it took\./, "with nothing to report it must say so plainly, not print an empty list");
  assert.ok(block.includes("measurement-coverage.txt"), "and it must read the lines the steps collected");
}
