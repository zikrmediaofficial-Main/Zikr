// The build runs beside the gate, and nothing about that weakens the gate.
//
// Measured on run 51266084466 (2026-12-23): the gate took 14.3 minutes and the deploy job 18.1,
// and only 7.2 of those 18.1 minutes were the build. The rest - the uploads, the post-deploy
// assertions, the contrast net, the load check and the smoke - has to follow the gate's verdict
// and cannot be moved beside it. Running the build there instead turns 14.3 + 18.1 into
// max(14.3, 9.3) + 10.9 for the same work.
//
// This file is the contract that keeps that true, because each half of it can be broken in a way
// that still looks green:
//
//   1. A build job that carries a Cloudflare credential can deploy. The absence of the credential
//      is what makes a build unable to reach production even after someone adds a step to it, so
//      it is asserted at job level and across every step, not just where a token happens to be
//      used today.
//   2. A ship job whose condition forgets the build starts anyway, takes the artifact download,
//      and fails there - which reads as a broken download instead of as a build that failed.
//   3. Build steps copied rather than moved would compile twice and make the saving a fiction.
//   4. The production mutation lock belongs to the ship job alone. On the build it would
//      serialise two builds and hold a rollback behind a compile.
//   5. The budget job's queueing line subtracts the sum of the jobs from the wall clock. With two
//      jobs running beside each other that number is negative, and the first run of this shape
//      would have printed it.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";

const workflow = parseYaml(readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8"));
const jobs = workflow.jobs ?? {};
const stepNames = (job) => (job.steps ?? []).map((step) => step.name ?? step.uses ?? "");

// ---------------------------------------------------------------- 1. the build job
const build = jobs.build;
assert.ok(build, "the deploy workflow must carry a build job: the build is what runs beside the gate");
assert.equal(build.needs, "freshness", "the build must wait only for the freshness proof, never for the gate it runs beside");
assert.equal(build.concurrency, undefined, "the build must not take the production mutation lock: a compile would then hold a rollback behind it");
assert.equal(build.env, undefined, "the build must carry no job-level env: a credential there reaches every step in the job");

const buildText = JSON.stringify(build);
for (const credential of ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "secrets.CLOUDFLARE"]) {
  assert.equal(
    buildText.includes(credential),
    false,
    `the build job must hold no Cloudflare credential (${credential}): that absence is what makes a build unable to publish a Worker, even if a later change adds a step here`,
  );
}
assert.ok(
  buildText.includes("SUPABASE_SERVICE_ROLE_KEY"),
  "the build reads the database during prerender, exactly as it did inside the deploy job; the key is expected and is not a way to publish a Worker",
);

// ---------------------------------------------------------------- 2. the ship job's condition
const deploy = jobs.deploy;
assert.ok(deploy, "the ship job must still be called deploy: the run's conclusion and the load-check record both read that name");
assert.ok(
  JSON.stringify(deploy.needs).includes("build"),
  "the ship job must depend on the build, or it starts before the tree it ships exists",
);
const condition = String(deploy.if ?? "");
assert.match(condition, /always\(\)/, "the ship job still needs always(): a gate skipped on purpose must not skip the deploy with it");
assert.match(condition, /needs\.build\.result == 'success'/, "the ship job must refuse a failed, cancelled or skipped build up front rather than dying at the artifact download");
assert.match(condition, /needs\.gate\.result != 'failure'/, "the gate's refusal must survive: a failed gate must not ship");
assert.match(condition, /needs\.gate\.result != 'cancelled'/, "a cancelled gate must not ship");
assert.equal(
  /needs\.build\.result != 'failure'/.test(condition),
  false,
  "the build is refused by requiring success, not by excluding failure: a skipped build must not ship either",
);

// ---------------------------------------------------------------- 3. moved, not copied
const buildSteps = stepNames(build);
const shipSteps = stepNames(deploy);
for (const step of [
  "Prune the admin build to the admin surface",
  "OpenNext build",
  "Prebuild image variants",
  "Build the public worker without the admin surface",
  "Prerender cache: what the build produced",
]) {
  assert.ok(buildSteps.includes(step), `${step} must run in the build job`);
  assert.equal(shipSteps.includes(step), false, `${step} must not remain in the ship job: a copy would compile twice and make the saving a fiction`);
}

// The surface that has to follow the gate's verdict stays where it is.
for (const step of [
  "Deploy",
  "Contrast sweep on the deployed commit",
  "Roll back when the deploy fails its health check or its contrast net",
  "Post-deploy load check",
  "Post-deploy smoke (390px, signed out + signed in)",
]) {
  assert.ok(shipSteps.includes(step), `${step} must stay in the ship job: it acts on production and the gate's verdict decides whether it runs`);
}

// Both trees cross the job boundary, and the admin build lands where the deploy reads it.
const artifacts = (job, kind) =>
  (job.steps ?? []).filter((step) => String(step.uses ?? "").includes(kind)).map((step) => step.with?.name).sort();
assert.deepEqual(
  artifacts(build, "upload-artifact").filter((name) => String(name).startsWith("open-next-")),
  ["open-next-admin", "open-next-build"],
  "the build must publish both trees for the ship job (the conditional handler upload that was already there is not one of them)",
);
assert.deepEqual(artifacts(deploy, "download-artifact"), ["open-next-admin", "open-next-build"], "the ship job must take both trees");
const restore = (deploy.steps ?? []).find((step) => step.name === "Restore the admin build for its deploy");
assert.ok(restore, "the admin deploy still restores the preserved admin build");
assert.match(String(restore.run), /RUNNER_TEMP\/admin-open-next/, "the admin build must arrive at the path the restore reads");

// ---------------------------------------------------------------- 4. the lock
assert.equal(deploy.concurrency?.group, "zikr-production-mutation", "the production mutation lock stays on the ship job");

// ---------------------------------------------------------------- 5. the budget
assert.ok(
  String(deploy.outputs?.contrast_scope ?? "").includes("steps.contrast_scope.outputs.sweep"),
  "the deploy job must export the contrast scope, or the budget cannot key a ceiling on the path this run took",
);
const budget = (jobs.budget?.steps ?? [])[0];
assert.ok(budget, "the budget job must still exist");
assert.ok(budget.env?.CEILING_MINUTES, "the no-sweep ceiling must be set");
assert.ok(budget.env?.CEILING_SWEPT_MINUTES, "the swept ceiling must be set");
assert.ok(
  String(budget.env?.SWEPT ?? "").includes("needs.deploy.outputs.contrast_scope"),
  "the budget must read the deploy job's own scope decision rather than guess the path",
);
const budgetRun = String(budget.run ?? "");
assert.ok(budgetRun.includes("Math.max(compute - elapsed, 0)"), "overlap must be clamped at zero: two jobs beside each other make the sum exceed the wall clock");
assert.ok(budgetRun.includes("Math.max(elapsed - compute, 0)"), "the gap must be clamped at zero as well");
assert.equal(
  /const queueing = Math\.round\(\(elapsed - worked\)/.test(budgetRun),
  false,
  "the elapsed-minus-worked line is the one that would print a negative queue on a run with parallel jobs",
);

console.log("✅ The build runs beside the gate, the ship job refuses a build that did not succeed, and the budget can key on the path the run took");
