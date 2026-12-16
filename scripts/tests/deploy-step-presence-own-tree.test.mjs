import assert from "node:assert/strict";

import { evaluate, stepsOf } from "../verify-deploy-step-presence.mjs";

// The invariant, not the wording: a step is only a defect when a sampled run's own commit declared
// it and that run did not execute it. A step no sampled commit declares has not shipped yet and must
// not be reported as a failure, because that is the state every newly merged deploy step is in until
// a deploy succeeds, and reporting it red made this check impossible to pass.
const declared = [
  { job: "deploy", name: "Deploy the worker", conditional: false },
  { job: "deploy", name: "Verify the live site", conditional: false },
  { job: "deploy", name: "Roll back on a failed check", conditional: true },
  { job: "deploy", name: "Brand new step", conditional: false },
];

const sample = [
  {
    label: "100@aaaaaaa1",
    executed: new Set(["Deploy the worker", "Verify the live site"]),
    declared: new Set(["Deploy the worker", "Verify the live site", "Roll back on a failed check"]),
  },
  {
    label: "101@bbbbbbb2",
    executed: new Set(["Deploy the worker", "Verify the live site"]),
    declared: new Set(["Deploy the worker", "Verify the live site", "Roll back on a failed check"]),
  },
];

const names = (rows) => rows.map((row) => row.name).sort();

// Every step executed: nothing to report either way.
{
  const verdict = evaluate({ declared: declared.slice(0, 2), baseNames: new Set(), sample });
  assert.deepEqual(names(verdict.missing), [], "a step that executed must never be reported");
  assert.deepEqual(names(verdict.notShipped), [], "a step that a sampled commit declares must not be called unshipped");
}

// A step no sampled commit declares is unshipped, not a failure. This is the 2026-12-16 case.
{
  const verdict = evaluate({ declared: [declared[3]], baseNames: new Set(["Brand new step"]), sample });
  assert.deepEqual(names(verdict.missing), [], "a step added after every sampled run must not fail the check");
  assert.deepEqual(names(verdict.notShipped), ["Brand new step"], "it must still be named, so a reader sees it has not run");
  assert.equal(verdict.notShipped[0].onBase, true, "the report must say whether the base branch already carries it");
}

// A step a sampled commit declares, unconditional, and never executed is the failure this exists for.
{
  const conditional = { job: "deploy", name: "Verify the live site", conditional: false };
  const sampleWithout = [
    { label: "100@aaaaaaa1", executed: new Set(["Deploy the worker"]), declared: new Set(["Deploy the worker", "Verify the live site"]) },
    { label: "101@bbbbbbb2", executed: new Set(["Deploy the worker"]), declared: new Set(["Deploy the worker", "Verify the live site"]) },
  ];
  const verdict = evaluate({ declared: [conditional], baseNames: new Set(["Verify the live site"]), sample: sampleWithout });
  assert.deepEqual(names(verdict.missing), ["Verify the live site"], "an unconditional step a run declared but did not execute must fail");
  assert.deepEqual(
    verdict.missing[0].containing.sort(),
    ["100@aaaaaaa1", "101@bbbbbbb2"],
    "the failure must name the runs whose own commits declared the step",
  );
}

// The same step, conditional, is a skip by design and not a failure.
{
  const verdict = evaluate({ declared: [declared[2]], baseNames: new Set(), sample });
  assert.deepEqual(names(verdict.missing), [], "a conditional step that did not run is not a defect");
  assert.deepEqual(names(verdict.conditionalMissing), ["Roll back on a failed check"], "it is still listed, so a rename stays visible");
}

// A step only some sampled commits declare is still enforced: the run that declared it owed an execution.
{
  const partial = [
    { label: "100@aaaaaaa1", executed: new Set(["Deploy the worker"]), declared: new Set(["Deploy the worker", "Verify the live site"]) },
    { label: "101@bbbbbbb2", executed: new Set(["Deploy the worker"]), declared: new Set(["Deploy the worker"]) },
  ];
  const verdict = evaluate({
    declared: [{ job: "deploy", name: "Verify the live site", conditional: false }],
    baseNames: new Set(),
    sample: partial,
  });
  assert.deepEqual(names(verdict.missing), ["Verify the live site"], "one declaring run that did not execute it is enough to fail");
}

// A job's own `if:` makes its steps conditional, even when a step has no `if:` of its own. The
// guard-proof job only runs for a non-main dispatch, so its step can never execute in a sample of
// main deploys; without this the check called that step unconditional and failed every pull
// request as soon as a successful deploy was in the sample (2026-12-16).
{
  const workflow = [
    "jobs:",
    "  guard-proof:",
    "    if: github.event_name == 'workflow_dispatch' && github.ref != 'refs/heads/main'",
    "    steps:",
    "      - name: Run the unchanged production contrast assertion on an all-unmeasured report",
    "  deploy:",
    "    steps:",
    "      - name: Deploy the cron-trigger worker",
    "",
  ].join("\n");
  const parsed = stepsOf(workflow);
  const guarded = parsed.find((step) => step.job === "guard-proof");
  const plain = parsed.find((step) => step.job === "deploy");
  assert.equal(guarded.conditional, true, "a step inside a job with its own if: is conditional");
  assert.equal(plain.conditional, false, "a step in an unconditional job stays unconditional");

  const verdict = evaluate({ declared: parsed, baseNames: new Set(), sample });
  assert.deepEqual(
    names(verdict.missing),
    [],
    "a step that can only run in a job the sample never enters must not fail the check",
  );
  assert.deepEqual(
    names(verdict.notShipped),
    ["Deploy the cron-trigger worker", "Run the unchanged production contrast assertion on an all-unmeasured report"],
    "it is still named, so a reader sees it has not run - but it is not a failure",
  );
}

console.log("Deploy step presence (own-tree) check passed.");

