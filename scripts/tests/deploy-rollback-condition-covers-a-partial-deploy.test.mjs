// The rollback condition is the one part of a workflow no other test can execute, so it is held
// here by its shape.
//
// Two failures produced it. On 2026-12-17 deploy #6 failed its admin contrast sweep with 69
// elements below the floor and production kept serving that build: the admin sweep step had no id,
// so the rollback could not see it, and the condition read `failure() && (guard || contrast)`,
// which ties the rollback to a job-level failure rather than to the checks that cause it.
//
// On 2026-12-19 the opposite happened. Run 769 was cancelled at 19:19 after the deploy had been
// verified by hand; the cancel stopped the running sweep (step 58 read `cancelled`), and this step
// - gated on `always()` - ran anyway and rolled both Workers back to the previous build. The
// contrast sweep it acted on had not found a regression: it had been killed at its 480 s cap
// eight seconds past the limit, after measuring 21 pages that were all clean, and a killed sweep
// was reported downstream as "no measurements at all". So a step outcome could not tell "a page is
// worse than production" from "the instrument did not finish", and the second one reverted a good
// deploy.
//
// Hence: never after a cancel, and only on a measured failure.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

const sweep = workflow.indexOf("- name: Contrast sweep on the admin surface");
assert.ok(sweep > 0, "the deploy workflow must keep the admin contrast sweep");
const sweepStep = workflow.slice(sweep, workflow.indexOf("- name: Keep the admin contrast measurement", sweep));
assert.match(sweepStep, /^ {8}id: admin_contrast$/m, "the admin sweep must carry id: admin_contrast, or a rollback can never read its verdict");

const rollback = workflow.indexOf("- name: Roll back when the deploy fails");
assert.ok(rollback > 0, "the deploy workflow must keep a rollback step");
const rollbackStep = workflow.slice(rollback, workflow.indexOf("- name: No image goes through the optimiser", rollback));
const condition = rollbackStep.match(/^ {8}if: (.+)$/m)?.[1] ?? "";

assert.match(
  condition,
  /^\$\{\{ !cancelled\(\) && /,
  "the rollback must refuse a cancelled run: on 2026-12-19 a cancel stopped the sweep and this step rolled back a verified deploy anyway",
);
assert.match(
  condition,
  /steps\.deploy\.outcome == 'success'/,
  "the rollback must require the public deploy to have succeeded, or it can roll back a build that was never deployed",
);
assert.match(
  condition,
  /steps\.deploy_admin\.outcome != 'success'/,
  "an admin deploy that failed or never ran must roll back: the pair is apart, and the panel then serves client chunks the public Worker does not have",
);
assert.match(
  condition,
  /steps\.guard\.outcome == 'failure'/,
  "a failed post-deploy guard must still trigger a rollback",
);
for (const step of ["contrast", "admin_contrast"]) {
  assert.match(
    condition,
    new RegExp(`steps\\.${step}\\.outputs\\.verdict == 'fail'`),
    `${step} must roll back only on a measured failure, not on the step's outcome: an unmeasured or killed sweep is not a colour result`,
  );
  assert.ok(
    !condition.includes(`steps.${step}.outcome == 'failure'`),
    `${step} must not roll back on its step outcome, which cannot tell a regression from a killed sweep`,
  );
}
assert.ok(!condition.includes("failure() &&"), "the condition must not conjoin failure(), which makes the rollback depend on steps it never names");

// The verdict the condition reads has to exist, on both sweeps.
const publicSweep = workflow.indexOf("- name: Contrast sweep on the deployed commit");
const publicStep = workflow.slice(publicSweep, workflow.indexOf("- name: Assert the contrast net measured the site", publicSweep));
assert.match(publicStep, /^ {8}id: contrast$/m, "the public sweep must carry id: contrast");
assert.match(publicStep, /echo "verdict=\$\{sweep_kind\}" >> "\$GITHUB_OUTPUT"/, "the public sweep must publish its own verdict for the rollback to read");
assert.match(sweepStep, /echo "verdict=\$\{admin_kind\}" >> "\$GITHUB_OUTPUT"/, "the admin sweep must publish its own verdict");
assert.match(sweepStep, /echo "verdict=unmeasured" >> "\$GITHUB_OUTPUT"/, "an unmeasured admin panel must say so, so it cannot read as a regression");

// A killed sweep is its own state, and the timeout is not swallowed.
assert.ok(!/timeout "?\$cap"? node scripts\/contrast-sweep\.mjs \|\| true/.test(publicStep), "the sweep's timeout must not be swallowed by || true: a kill is the sweep failing");
assert.match(publicStep, /echo "verdict=killed" >> "\$GITHUB_OUTPUT"/, "a killed sweep must publish verdict=killed rather than nothing");

// The cap scales with scope. A fixed 480 s was sized for the default eight pages and killed a
// 21-page sweep at 482 s.
assert.match(publicStep, /cap=\$\(\(120 \+ 30 \* scope_count\)\)/, "the sweep's cap must be derived from the number of pages in scope");
assert.match(publicStep, /\[ "\$cap" -lt 480 \] && cap=480/, "the derived cap must keep a floor, so a small scope still has room");

// The sweep must leave its reading behind when it is killed. This is held by shape because the
// behaviour needs a browser: a kill at 482 s leaves whatever was flushed per page, and the deploy
// reads a partial artifact with `complete: false` instead of no file at all.
const sweepSource = readFileSync("scripts/contrast-sweep.mjs", "utf8");
assert.match(sweepSource, /function flushPartialArtifact\(\)/, "the sweep must be able to write what it has measured so far");
const flushes = (sweepSource.match(/^\s+flushPartialArtifact\(\);$/gm) ?? []).length;
assert.ok(flushes >= 3, `the sweep must flush after every page it records, including the two early exits; found ${flushes} calls`);
assert.match(sweepSource, /complete: false/, "a partial artifact must say it is partial, so a kill cannot read as a finished sweep");
assert.match(sweepSource, /complete: true/, "a finished artifact must say so");

console.log("deploy rollback condition: ok (never cancelled, never unmeasured, cap scales with scope, kill leaves a partial artifact)");

// ---------------------------------------------------------------------------
// The same condition, rendered. The shape assertions above hold it by its text,
// which cannot say what it does with step outcomes; these render it against the
// states that matter, because the shape that broke on 2026-12-23 was the shape
// nobody had rendered.
//
// Two guards encoded opposite properties here and neither was wrong: the older
// one says a run that shipped nothing must leave production alone, and this one
// says a half-deploy is a deploy. The condition needs both clauses, not one of
// them - the precondition is what keeps the second property from overriding the
// first.
// ---------------------------------------------------------------------------

import { parse as parseYaml } from "yaml";

const parsed = parseYaml(readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8"));
const parsedRollback = parsed.jobs.deploy.steps.find((step) => step.id === "rollback");
assert.ok(parsedRollback, "the deploy job has no step with id rollback");

/** Render a GitHub Actions `if:` against a set of step outcomes and outputs. */
function render(condition, state) {
  const body = String(condition)
    .replace(/^\$\{\{\s*/, "")
    .replace(/\s*\}\}$/, "")
    .replace(/!cancelled\(\)/g, "true")
    .replace(/steps\.([A-Za-z0-9_-]+)\.outputs\.([A-Za-z0-9_-]+)/g, (_match, id, key) =>
      JSON.stringify(state[id]?.outputs?.[key] ?? ""),
    )
    .replace(/steps\.([A-Za-z0-9_-]+)\.outcome/g, (_match, id) =>
      JSON.stringify(state[id]?.outcome ?? "skipped"),
    );
  return Boolean(new Function(`return (${body});`)());
}

const ok = (extra = {}) => ({
  ordering: { outputs: { state: "admitted" } },
  worker_answers: { outcome: "success" },
  deploy: { outcome: "success" },
  deploy_admin: { outcome: "success" },
  guard: { outcome: "success" },
  contrast: { outputs: { verdict: "pass" }, outcome: "success" },
  admin_contrast: { outputs: { verdict: "pass" }, outcome: "success" },
  ...extra,
});

function caseOf(name, expected, state) {
  assert.equal(render(parsedRollback.if, state), expected, name);
  console.log(`ok - ${name}`);
}

caseOf("a green, matched, verified pair does not roll back", false, ok());
caseOf("the admin Worker failing to deploy rolls back, which is what 2026-12-23 needed", true, ok({ deploy_admin: { outcome: "failure" } }));
caseOf("an admin Worker that never ran rolls back too, because the pair is still apart", true, ok({ deploy_admin: { outcome: "skipped" } }));
caseOf("a public deploy that failed rolls nothing back: nothing shipped, so production is left alone", false, ok({ deploy: { outcome: "failure" } }));
caseOf("a public deploy that never ran rolls nothing back", false, ok({ deploy: { outcome: "skipped" } }));
caseOf("a Worker that does not answer rolls back", true, ok({ worker_answers: { outcome: "failure" } }));
caseOf("a failed post-deploy guard rolls back", true, ok({ guard: { outcome: "failure" } }));
caseOf("a measured public contrast regression rolls back", true, ok({ contrast: { outputs: { verdict: "fail" } } }));
caseOf("a measured admin contrast regression rolls back", true, ok({ admin_contrast: { outputs: { verdict: "fail" } } }));

// What it would wrongly reject: a deploy that deliberately does not redeploy the admin Worker.
// The workflow deploys both on every run today, so a public-only deploy is not a correct change
// yet. If that changes, this condition has to change with it, and this file is what will say so.
//
// What it would wrongly accept: a run where "Deploy the admin worker" reports success but the
// admin Worker still serves the previous version (routes not attached, a deploy reported but not
// promoted). A step outcome cannot see that; only the served version can. That half needs the
// deploy step to publish the version id it uploaded and the record step to compare it with the
// version the Worker serves, and it is deliberately not in this change.
console.log("deploy rollback condition: ok (never cancelled, never unmeasured, never after a run that shipped nothing, and a half-deploy rolls back)");
