import assert from "node:assert/strict";
import {
  REQUIRED_TREE_GATE,
  NON_TREE_CHECK_REASONS,
  classifyMainChecks,
  checkProducer,
  describeMainRedReasons,
  workflowNamesByRunId,
} from "../jobs/repo-health-report";

/**
 * Rule 3 says main is green. On 2026-12-23 the report said main was red for three reasons, and all
 * three were one database outage counted three ways: the held-article expander dying at the database,
 * the Supabase Preview branch, and the site-health probe. Not one of them was a build, a test, a type
 * or a lint check.
 *
 * The worse half was the same night, on c6354cf8: the "ZIKR / Quality Gate" run had been cancelled, so
 * no check run for it existed at all, and the report named the two monitors while saying nothing about
 * main's own gate never having run. A monitor that shouts about the weather and stays quiet about the
 * fire.
 *
 * These two fixtures are that night, in both directions.
 */

const run = (name: string, conclusion: string | null, status = "completed", workflow: string | null = null) => ({
  name,
  status,
  conclusion,
  workflow,
});

// 1. The only non-success checks are a quota failure and a cancelled gate. The report must be red on
//    the gate, by name, and must not name the quota as a reason main is red.
const tonight = classifyMainChecks([
  run("expand", "failure", "completed", "Expand held articles"),
  run("Supabase Preview", "failure"),
  run("ZIKR / Quality Gate", "cancelled", "completed", "ZIKR"),
  run("CI mirror: source-verify", "success", "completed", "CI mirror"),
  run("Cloudflare Pages", "success"),
]);
assert.equal(tonight.red, true, "a cancelled gate is red even when the only other failures are monitors");
assert.equal(tonight.gateCancelled, true);
assert.equal(tonight.gateMissing, false);
assert.equal(tonight.treeFailures.length, 0, "neither the expander nor the preview is a tree check");
assert.deepEqual(
  tonight.environmentFailures.map((entry) => entry.name).sort(),
  ["Supabase Preview", "expand"],
  "the monitors are still named, so the outage is visible",
);
const reasons = describeMainRedReasons(tonight);
assert.equal(reasons.length, 1, "one reason, the gate");
assert.match(reasons[0], /ZIKR \/ Quality Gate/, "the reason names the gate");
assert.match(reasons[0], /cancelled/);
assert.equal(tonight.gateFailed, true);
assert.ok(!reasons.join(" ").includes("expand"), "a monitor failure must never be a reason main is red");
assert.ok(!reasons.join(" ").includes("Supabase Preview"), "a monitor failure must never be a reason main is red");

// 2. The tree is green, the gate passed, and a quota job is red. Main is healthy, and the quota is named.
const healthy = classifyMainChecks([
  run("ZIKR / Quality Gate", "success", "completed", "ZIKR"),
  run("ZIKR / Static pages match the build", "success", "completed", "ZIKR"),
  run("CI mirror: source-verify", "success", "completed", "CI mirror"),
  run("expand", "failure", "completed", "Expand held articles"),
]);
assert.equal(healthy.red, false, "a monitor failure on a green tree is not a red main");
assert.deepEqual(describeMainRedReasons(healthy), [], "and it produces no red reasons");
assert.deepEqual(healthy.environmentFailures.map((entry) => entry.name), ["expand"]);

// 3. The direction that was missing: no gate check run at all is red, and it is red by name.
const gateNeverRan = classifyMainChecks([
  run("CI mirror: source-verify", "success", "completed", "CI mirror"),
  run("Cloudflare Pages", "success"),
]);
assert.equal(gateNeverRan.red, true, "absence of the gate is worse than a red in a monitor");
assert.equal(gateNeverRan.gateMissing, true);
assert.match(describeMainRedReasons(gateNeverRan)[0], /no ZIKR \/ Quality Gate check run exists/);

// 4. A gate still running is pending, not red: the tree has not been judged yet, and a report that
//    reddens on a gate that has not finished would cry wolf on every merge.
const gateRunning = classifyMainChecks([run(REQUIRED_TREE_GATE, null, "in_progress", "ZIKR")]);
assert.equal(gateRunning.red, false);
assert.equal(gateRunning.pending.length, 1);

// 5. A tree check failing is red, and the reason names the workflow that produced it, so a monitor
//    failure and a code failure can never read the same.
const treeRed = classifyMainChecks([
  run("ZIKR / Quality Gate", "failure", "completed", "ZIKR"),
  run("health", "failure", "completed", "Site health"),
]);
assert.equal(treeRed.red, true);
assert.equal(treeRed.gateFailed, true);
assert.equal(treeRed.treeFailures.length, 0, "the gate is judged on its own, not as a tree check");
assert.deepEqual(describeMainRedReasons(treeRed), ["ZIKR / Quality Gate concluded failure, so the tree was never judged"]);
assert.equal(treeRed.environmentFailures.length, 1, "the site-health probe is named beside it, not counted");

// 5b. A tree check that failed is named WITH its workflow, because "link failed" and "the deploy
//     link-check failed" are different sentences to whoever has to fix it.
const treeCheckRed = classifyMainChecks([
  run("ZIKR / Quality Gate", "success", "completed", "ZIKR"),
  run("link", "failure", "completed", "Link integrity"),
]);
assert.equal(treeCheckRed.red, true);
assert.deepEqual(describeMainRedReasons(treeCheckRed), ["Link integrity / link failed"]);

// 6. The producer of a check is the workflow that ran it, and a check from a non-Actions app falls back
//    to the app slug rather than to an empty string.
assert.equal(checkProducer(run("publish", "success", "completed", "ZIKR Automated Social Publisher")), "ZIKR Automated Social Publisher");
assert.equal(checkProducer({ name: "Supabase Preview", status: "completed", conclusion: "failure", app: { slug: "supabase" } }), "supabase");
assert.equal(checkProducer({ name: "Mystery", status: "completed", conclusion: "failure" }), "an unnamed producer");

// 7. Every exclusion carries a reason a reviewer can argue with. A bare list of names would be a filter
//    nobody can review, which is how a real failure gets excluded by accident.
for (const [name, reason] of Object.entries(NON_TREE_CHECK_REASONS)) {
  assert.ok(reason.trim().length > 40, name + " must say why it is excluded, not only that it is");
}

// 8. The workflow name behind a check comes from the /actions/runs payload, which is an object with
//    workflow_runs, not an array. Reading it as an array threw "actionsRuns.map is not a function" on
//    every run from 2026-12-22 and the report said nothing about main at all, so the shape is pinned
//    in both directions: the documented one resolves, the array shape that broke it is refused with a
//    sentence rather than a stack trace.
const actionsPayload = {
  total_count: 2,
  workflow_runs: [
    { id: 52448784179, name: "ZIKR Served Commit Check" },
    { id: 52448780742, name: "ZIKR Supabase Production Health" },
  ],
};
const byRunId = workflowNamesByRunId(actionsPayload);
assert.equal(byRunId.get("52448784179"), "ZIKR Served Commit Check");
assert.equal(byRunId.get("52448780742"), "ZIKR Supabase Production Health");
assert.throws(
  () => workflowNamesByRunId([{ id: 1, name: "a bare array" }]),
  /not with the documented/,
  "an array is the shape that broke the report, and it must be named as wrong",
);
assert.throws(() => workflowNamesByRunId({ total_count: 0 }), /workflow_runs/);

console.log("repo health: the gate is the red, the monitors are named, and neither hides the other");
