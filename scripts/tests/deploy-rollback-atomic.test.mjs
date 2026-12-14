// The rollback used to restore only the public Worker. On 2026-12-11 that turned a failed
// deploy into a panel nobody could open: the admin Worker kept the new build, its HTML asked
// for chunk hashes that only the new public asset set serves, and /admin answered the global
// error boundary with "ChunkLoadError". A rollback that leaves a pair inconsistent is worse
// than the failure it was reacting to.
//
// On 2026-12-14 a second defect arrived in the same step: it restored both Workers and reported
// success while the failed build stayed live, because `wrangler rollback` picks "the previous
// version" and the commit stamp had created a second version of the same build after the upload.
//
// This test holds the properties, not the commands: both Workers move together, the target is the
// deployment the last green run recorded, and a rollback that did not change the live version is
// a failure. The behaviour of the script itself is in last-good-deployment.test.mjs.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");
const script = readFileSync("scripts/last-good-deployment.mjs", "utf8");

const start = workflow.indexOf("- name: Roll back when the deploy fails");
assert.ok(start > 0, "the deploy workflow must keep a rollback step");
const step = workflow.slice(start, workflow.indexOf("- name: Post-deploy load check", start));
assert.ok(step.length > 0, "the rollback step must be followed by the load check");

// The target is named, not inferred from what happens to be deployed before it.
assert.match(
  step,
  /node scripts\/last-good-deployment\.mjs rollback/,
  "the rollback must go through scripts/last-good-deployment.mjs, which deploys a recorded version id",
);
assert.match(
  step,
  /--record \/tmp\/last-good\/last-good-deployment\.json/,
  "the rollback must read the recorded last-good deployment rather than asking for the previous version",
);
assert.ok(
  !workflow.includes("npx wrangler rollback"),
  "wrangler rollback picks the previous version, which is regularly the same build; it must not come back",
);

// The record the rollback reads has to be the record a green run writes.
const uploader = workflow.slice(workflow.indexOf("- name: Keep the last good deployment"));
assert.match(
  uploader.slice(0, 400),
  /name: last-good-deployment/,
  "a green run must upload the artifact the rollback looks for",
);
assert.match(
  step,
  /actions\/artifacts\?name=last-good-deployment/,
  "the rollback must read the same artifact name the green run uploads",
);
assert.match(
  step,
  /actions\/artifacts\/\$id\/zip/,
  "the rollback must download that artifact's zip, the way the contrast baseline step does",
);

// The record is written only when everything passed. A record taken before the contrast net ran
// would name the deployment that net is about to reject.
const recordIndex = workflow.indexOf("- name: Record the last good deployment");
assert.ok(recordIndex > 0, "the deploy job must record the last good deployment");
assert.ok(
  recordIndex > workflow.indexOf("- name: Contrast sweep on the deployed commit"),
  "the record must be taken after the contrast net, not before it",
);
assert.match(
  workflow.slice(recordIndex - 40, recordIndex + 200),
  /if: success\(\)/,
  "the record must be written only by a run that passed its gates",
);
assert.match(
  workflow.slice(workflow.indexOf("- name: Keep the last good deployment") - 40, workflow.indexOf("- name: Keep the last good deployment") + 200),
  /if: success\(\)/,
  "the artifact must be uploaded only by a run that passed its gates",
);

assert.match(
  workflow.slice(recordIndex - 40, recordIndex + 700),
  /--after "\$\{\{ steps\.runstart\.outputs\.at \}\}"/,
  "the record must be anchored to this run's start, so a deployment that predates it cannot become the last good one",
);

// A rollback that did not change the live version has to fail the step, not report success.
assert.match(
  step,
  /if ! node scripts\/last-good-deployment\.mjs rollback[\s\S]{0,400}echo "::error::The rollback did not land on a different build/,
  "a rollback that lands on the same build must fail the step by name",
);

// The pair stays together: public first, then admin, and a half rollback is named as a split.
assert.match(
  script,
  /export const SCRIPTS = \["zikr", "zikr-admin"\]/,
  "the public Worker rolls back first, then the admin Worker, so the pair ends on one build",
);
assert.match(
  script,
  /The public Worker may have rolled back while the admin Worker did not/,
  "a half rollback must say what it means for /admin, not only that a call failed",
);
assert.match(
  step,
  /postdeploy-guard\.mjs https:\/\/zikrmediaofficial\.dpdns\.org --warm-only/,
  "the rollback must warm the site it just restored",
);

console.log(
  "deploy-rollback-atomic: both Workers roll back together, to the recorded last good deployment, and a no-op rollback fails",
);
