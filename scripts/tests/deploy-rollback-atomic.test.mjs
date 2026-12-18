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
  /if \[ "\$admin_rollback_ok" -ne 1 \]; then\n(?:.*\n){0,3}?\s*echo "::error::The public Worker rolled back but the admin Worker did not/,
  "a failed admin rollback must fail the step by name: the pair is inconsistent and a human has to redeploy both",
);

// The rollback names the version it is going to, rather than letting wrangler pick the newest
// stable one - after a deploy, that is the version the deploy itself uploaded, which is how a
// failed post-deploy check on 2026-12-15 "rolled back" onto the new version and left it live.
assert.match(step, /wrangler rollback "\$previous" --name zikr /, "the public rollback targets the version recorded before the deploy");
assert.match(step, /wrangler rollback "\$previous_admin" --name zikr-admin /, "the admin rollback targets the version recorded before the deploy");
assert.match(step, /"wrangler", "deployments", "status"/, "the rollback reads the active version back, so a rollback that did nothing cannot report success");
assert.match(step, /is still serving the version this deploy uploaded/, "the read-back must fail when the uploaded version is still live");

// And the versions it targets are recorded before anything is uploaded, which is the only way the
// rollback can know what it is restoring.
const deployStart = workflow.indexOf("- name: Deploy\n");
assert.ok(deployStart > 0, "the deploy step must exist");
const deployStep = workflow.slice(deployStart, workflow.indexOf("- name: Deploy the admin worker", deployStart));
assert.match(deployStep, /record_previous_version zikr/, "the public Worker's current version is recorded before it is replaced");
assert.match(deployStep, /record_previous_version zikr-admin/, "the admin Worker's current version is recorded before it is replaced");

console.log("deploy-rollback-atomic: both Workers roll back together, and a half rollback is an error");
