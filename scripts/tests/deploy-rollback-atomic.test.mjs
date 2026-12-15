// The rollback used to restore only the public Worker. On 2026-12-11 that turned a failed
// deploy into a panel nobody could open: the admin Worker kept the new build, its HTML asked
// for chunk hashes that only the new public asset set serves, and /admin answered the global
// error boundary with "ChunkLoadError". A rollback that leaves a pair inconsistent is worse
// than the failure it was reacting to.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

const start = workflow.indexOf("- name: Roll back when the deploy fails");
assert.ok(start > 0, "the deploy workflow must keep a rollback step");
const step = workflow.slice(start, workflow.indexOf("- name: Post-deploy load check", start));
assert.ok(step.length > 0, "the rollback step must be followed by the load check");

assert.match(step, /wrangler rollback --name zikr /, "the rollback must restore the public Worker");
assert.match(step, /wrangler rollback --name zikr-admin /, "the rollback must restore the admin Worker too");

const publicAt = step.indexOf("--name zikr ");
const adminAt = step.indexOf("--name zikr-admin ");
assert.ok(publicAt < adminAt, "the public Worker rolls back first, then the admin Worker, so the pair ends on one build");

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
