// Every checkout in the deploy workflow fetches the sha the run was dispatched for, not the ref
// that named the dispatch.
//
// On 2026-12-23 run 51283429211 was dispatched on refs/tags/deploy-candidate-4a41b143. The
// freshness job checked that tag out at 08:10:18 and succeeded. The dispatcher deleted the tag at
// 08:10:47, which is exactly what the workflow's own comment asks for - the tag exists to name the
// dispatch, not to be a durable ref - and the build job's checkout started 29 seconds later with
// nothing left to fetch:
//
//   couldn't find remote ref refs/tags/deploy-candidate-4a41b143
//
// The run failed at the first step of a job that had not started. Four jobs check out separately,
// so "the run has checked out" is not true until the last of them has, and no job can know which
// one that is. Pinning `ref: ${{ github.sha }}` removes the question: the run is dispatched for a
// sha, and every job fetches that sha.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";

const workflow = parseYaml(readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8"));
const PIN = "${{ github.sha }}";

const checkouts = [];
for (const [name, job] of Object.entries(workflow.jobs ?? {})) {
  for (const step of job.steps ?? []) {
    if (String(step.uses ?? "").startsWith("actions/checkout")) checkouts.push({ job: name, step });
  }
}

assert.ok(checkouts.length >= 4, `the deploy workflow checks out in four separate jobs; found ${checkouts.length}`);

for (const job of ["freshness", "gate", "build", "deploy"]) {
  assert.ok(
    checkouts.some((checkout) => checkout.job === job),
    `job "${job}" must still check the repository out: without a tree it cannot run the scripts it runs`,
  );
}

for (const { job, step } of checkouts) {
  assert.equal(
    step.with?.ref,
    PIN,
    `the checkout in "${job}" must set ref: ${PIN}. A checkout that names the dispatching ref fails the moment the dispatcher deletes the deploy-candidate tag, and on 2026-12-23 it did.`,
  );
}

// The one place a shallow fetch is needed still asks for it.
const deployCheckout = checkouts.find((checkout) => checkout.job === "deploy");
assert.equal(
  deployCheckout.step.with?.["fetch-depth"],
  2,
  "the ship job's checkout still needs the previous commit: the contrast scope is decided from the diff against it",
);

console.log("✅ Every checkout in the deploy workflow fetches the dispatched sha, not the ref that named it");
