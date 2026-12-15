// The site-health monitor's alert path was dead for a day: the run died on `gh api` with no
// token, the alert step was guarded by `if` instead of `always()`, and a real outage would have
// produced a red run and no issue. The decision lives in a script now because these cases cannot
// be tested inside a workflow step, and every one of them is a way to be wrong silently.
import assert from "node:assert/strict";
import { decideSiteHealth, previousProbeFromSteps } from "../site-health-decision.mjs";

// Case 1: a prior auth/tool error, then the first genuine failed probe. That is ONE failed
// probe, not two outages - the monitor's own failure must never be counted as evidence about
// the site.
assert.equal(previousProbeFromSteps([{ name: "Probe the site", conclusion: "failure" }]), "monitor_error");
assert.deepEqual(decideSiteHealth({ verdict: "worker_unhealthy", previousProbe: "monitor_error" }), {
  action: "quiet_failure",
  shouldFail: true,
  shouldAlert: false,
  reason:
    "the previous run failed inside the monitor, not at the probe, so this is the first genuine failure - one, not two.",
});

// Case 2: two actual failed probes reach the alert branch.
assert.equal(
  previousProbeFromSteps([
    { name: "Probe the site", conclusion: "success" },
    { name: "Fail the run when the site is not healthy", conclusion: "failure" },
  ]),
  "failed_probe",
);
assert.equal(decideSiteHealth({ verdict: "plan_limit", previousProbe: "failed_probe" }).shouldAlert, true);
assert.equal(decideSiteHealth({ verdict: "plan_limit", previousProbe: "failed_probe" }).action, "alert");

// Case 3: an unavailable streak lookup is a monitor failure - it fails the run and never
// certifies an outage. "I could not tell" is not "the site is down".
assert.deepEqual(decideSiteHealth({ verdict: "worker_unhealthy", previousProbe: "none", streakAvailable: false }), {
  action: "monitor_failure",
  shouldFail: true,
  shouldAlert: false,
  reason:
    "the previous run's steps could not be read, so this run cannot tell a first failure from a second. " +
    "That is a monitor failure, not evidence about the site, and it never opens a SITE DOWN issue.",
});
// ...including when the probe was healthy: an unreadable streak still fails as a monitor failure
// rather than passing silently.
assert.equal(decideSiteHealth({ verdict: "ok", previousProbe: "none", streakAvailable: false }).action, "monitor_failure");

// A healthy probe is a pass and closes the issue; a filtered runner is neither a pass nor a fail.
assert.equal(decideSiteHealth({ verdict: "ok", previousProbe: "failed_probe" }).shouldFail, false);
assert.equal(decideSiteHealth({ verdict: "ok", previousProbe: "failed_probe" }).shouldAlert, false);
assert.deepEqual(decideSiteHealth({ verdict: "edge_challenge", previousProbe: "failed_probe" }), {
  action: "filtered",
  shouldFail: false,
  shouldAlert: false,
  reason: "the runner was filtered by the edge. That is evidence about the runner, not about the site.",
});

// A first failure, and the first run we have ever seen, are quiet but still red.
for (const previousProbe of ["ok", "none"]) {
  const decision = decideSiteHealth({ verdict: "worker_unhealthy", previousProbe });
  assert.equal(decision.action, "quiet_failure");
  assert.equal(decision.shouldFail, true);
  assert.equal(decision.shouldAlert, false);
}

// A healthy previous run is read from its steps as ok, and a run with no recognisable steps as
// none - both mean the same thing to the decision: this is the first failure.
assert.equal(
  previousProbeFromSteps([{ name: "Fail the run when the site is not healthy", conclusion: "skipped" }]),
  "ok",
);
assert.equal(previousProbeFromSteps([]), "none");
assert.equal(previousProbeFromSteps(undefined), "none");

// No verdict may ever alert on a monitor failure, whatever the verdict says.
for (const verdict of ["ok", "edge_challenge", "plan_limit", "worker_unhealthy", "edge_unhealthy", "other"]) {
  assert.equal(decideSiteHealth({ verdict, previousProbe: "none", streakAvailable: false }).shouldAlert, false, verdict);
}

// The workflow itself, because the defect was in the wiring and not only in the decision: the
// streak step had no token and the alert step was guarded by `if`. Both are asserted here so a
// later edit cannot quietly take the alert path out again.
import { readFileSync } from "node:fs";
const workflow = readFileSync(new URL("../../.github/workflows/site-health.yml", import.meta.url), "utf8");
const stepBlock = (name) => {
  const start = workflow.indexOf("- name: " + name);
  assert.ok(start > 0, `step "${name}" must exist`);
  const next = workflow.indexOf("- name: ", start + 10);
  return workflow.slice(start, next === -1 ? undefined : next);
};
assert.match(stepBlock("Read the previous run's probe"), /GH_TOKEN: \$\{\{ github\.token \}\}/, "the streak step needs a token or gh exits 4 and the run is red for nothing");
assert.match(stepBlock("Open or comment on the health issue"), /if: always\(\)/, "the alert step must run on the failing job it exists to catch");
assert.match(stepBlock("Open or comment on the health issue"), /should_alert == 'true'/, "the alert step follows the decision");
assert.match(stepBlock("Fail the run when this run's decision says so"), /monitor_failure/, "a monitor failure must name itself rather than pass as an outage");
assert.match(stepBlock("Decide what this run should do"), /node scripts\/site-health-decision\.mjs/, "the decision must run the tested script");
// The dry run must be dispatch-only and default off, and unreachable from a scheduled run.
assert.match(workflow, /dry_run:[\s\S]{0,300}default: "false"/, "the dry run defaults to off");
assert.match(workflow, /DRY_RUN: \$\{\{ github\.event_name == 'workflow_dispatch' && github\.event\.inputs\.dry_run \|\| 'false' \}\}/, "a scheduled run can never set the dry run");
assert.match(stepBlock("Open or comment on the health issue"), /DRY_RUN:-false\}" = "true"/, "the dry run must print the issue instead of filing it");

console.log("site-health-decision: ok - three cases, the quiet first failure, and the monitor failure");
