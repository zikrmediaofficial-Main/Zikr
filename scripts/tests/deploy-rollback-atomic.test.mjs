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
  /if ! npx wrangler rollback --name zikr-admin[^\n]*\n(?:.*\n){0,3}?\s*echo "::error::The public Worker rolled back but the admin Worker did not/,
  "a failed admin rollback must fail the step by name: the pair is inconsistent and a human has to redeploy both",
);

console.log("deploy-rollback-atomic: both Workers roll back together, and a half rollback is an error");
