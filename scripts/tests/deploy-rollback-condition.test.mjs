// Deploy #6 on 2026-12-17 failed its admin contrast sweep with 69 elements below the floor, and
// production kept serving that build: the admin sweep step had no id, so the rollback condition
// could not see it. The condition also read `failure() && (guard || contrast)`, which ties the
// rollback to a job-level failure rather than to the checks that are supposed to cause it.
//
// This test holds the shape, because a condition is the one part of a workflow no other test can
// execute. The last-good marker now moves on a green deploy (9609b9f6, 2026-12-17), which is the
// other half of what makes a rollback safe: it can only restore a build that passed.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const workflow = readFileSync(".github/workflows/deploy-cloudflare.yml", "utf8");

const sweep = workflow.indexOf("- name: Contrast sweep on the admin surface");
assert.ok(sweep > 0, "the deploy workflow must keep the admin contrast sweep");
const sweepStep = workflow.slice(sweep, workflow.indexOf("- name: Keep the admin contrast measurement", sweep));
assert.match(sweepStep, /^ {8}id: admin_contrast$/m, "the admin sweep must carry id: admin_contrast, or a rollback can never read its outcome");

const rollback = workflow.indexOf("- name: Roll back when the deploy fails");
assert.ok(rollback > 0, "the deploy workflow must keep a rollback step");
const rollbackStep = workflow.slice(rollback, workflow.indexOf("- name: No image goes through the optimiser", rollback));
const condition = rollbackStep.match(/^ {8}if: (.+)$/m)?.[1] ?? "";

assert.match(condition, /^always\(\)/, "the rollback must run on always(), not failure(): guard and contrast carry if: !cancelled() and run after a failed deploy");
assert.match(condition, /steps\.deploy_admin\.outcome == 'success'/, "the rollback must require the deploy to have succeeded, or it can roll back a build that was never deployed");
assert.match(condition, /steps\.admin_contrast\.outcome == 'failure'/, "an admin contrast failure must be able to trigger a rollback");
assert.match(condition, /steps\.guard\.outcome == 'failure'/, "a failed post-deploy guard must still trigger a rollback");
assert.match(condition, /steps\.contrast\.outcome == 'failure'/, "a failed public contrast sweep must still trigger a rollback");
assert.ok(!condition.includes("failure() &&"), "the condition must not conjoin failure(), which makes the rollback depend on steps it never names");
