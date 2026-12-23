// A manual dispatch of postdeploy-load-check used to end green having loaded no route: the
// deploy-versions artifact only exists for a workflow_run, so `record` and `pin` were skipped,
// the burst step's `if` was false, and the job's conclusion said "success". That is a check
// reporting a result it never took. The property asserted here is not the wording of a step but
// the shape of the workflow: a dispatch cannot reach a green conclusion.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const file = new URL("../../.github/workflows/postdeploy-load-check.yml", import.meta.url).pathname;
const text = readFileSync(file, "utf8");

const stepBlocks = text.split(/\n(?=      - )/).filter((block) => block.startsWith("      - "));
// A step-level condition sits eight spaces in; the job's own `if:` sits four, and matching that
// one is how this test first passed on the header instead of on a step.
const isDispatchStep = (block) => /\n        if: github\.event_name == 'workflow_dispatch'\n/.test(block);
const find = (predicate) => stepBlocks.find(predicate);

test("a dispatched run cannot pass without measuring anything", () => {
  const guard = find(isDispatchStep);
  assert.ok(guard, "no step fails a run that was dispatched by hand");
  assert.match(guard, /UNMEASURED/, "the guard must say the run measured nothing");
  assert.match(guard, /exit 1/, "the guard must fail the job rather than note it");
});

test("the guard runs before the burst, so it cannot be skipped by a later condition", () => {
  const guardIndex = stepBlocks.findIndex(isDispatchStep);
  const burstIndex = stepBlocks.findIndex((block) => /name: Burst check/.test(block));
  assert.ok(guardIndex >= 0 && burstIndex >= 0, "the burst step must still be in the workflow");
  assert.ok(guardIndex < burstIndex, "the dispatch guard must come before the burst step");
});

test("the burst still only runs when a deploy is pinned", () => {
  const burst = find((block) => /name: Burst check/.test(block));
  assert.match(burst, /if: steps\.pin\.outputs\.state == 'pinned'/, "the burst must stay pinned to a deploy");
});
