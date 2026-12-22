// A deploy that finishes "failure" can still have shipped the public Worker and left the admin and
// cron Workers on their old versions. On 2026-12-22 that is exactly what happened: the purge-secret
// step failed, the two later deploy steps were skipped, and the guard beside it was green because
// the secret it asserted existed. The guard now reads what the run says it shipped.
//
// The negative case is the real run: public Deploy succeeded, then a failure, then admin and cron
// skipped. The positive case is the same three steps succeeding, so the fix cannot be "always say
// half a deploy".

import assert from "node:assert/strict";
import { readDeployShipment, DEPLOY_WORKER_STEPS } from "../../src/features/social/services/deploy-shipment";

// The three workers the guard holds a deploy to, in the order they deploy.
assert.deepEqual(
  DEPLOY_WORKER_STEPS.map((entry) => entry.worker),
  ["public", "admin", "cron"],
);

// The 2026-12-22 run 810, as its steps recorded it.
const halfDeploy = readDeployShipment({
  run: { id: 51045380703, status: "completed", conclusion: "failure", created_at: "2026-12-22T11:25:39Z" },
  steps: [
    { name: "Set up job", conclusion: "success" },
    { name: "Deploy", conclusion: "success" },
    { name: "Provision the cache purge secret", conclusion: "failure" },
    { name: "Purge the cache with the secret this deploy just wrote", conclusion: "skipped" },
    { name: "Restore the admin build for its deploy", conclusion: "skipped" },
    { name: "Deploy the admin worker", conclusion: "skipped" },
    { name: "Deploy the cron-trigger worker", conclusion: "skipped" },
    { name: "Deploy the queue gateway", conclusion: "success" },
  ],
});
assert.ok(halfDeploy, "a completed run is a shipment to judge");
assert.equal(halfDeploy.shipped, false, "a run that skipped two deploy steps did not ship them");
assert.deepEqual(halfDeploy.missing, ["admin", "cron"], "and it names which Workers did not go");
assert.equal(halfDeploy.workers[0].shipped, true, "the public Worker did ship in that run");
assert.match(halfDeploy.reason, /51045380703/, "the reason names the run");
assert.match(halfDeploy.reason, /admin and cron/, "and the Workers it left behind");

// The positive case: the same three steps, all successful.
const fullDeploy = readDeployShipment({
  run: { id: 51050000000, status: "completed", conclusion: "success", created_at: "2026-12-22T13:00:00Z" },
  steps: [
    { name: "Deploy", conclusion: "success" },
    { name: "Deploy the admin worker", conclusion: "success" },
    { name: "Deploy the cron-trigger worker", conclusion: "success" },
  ],
});
assert.equal(fullDeploy?.shipped, true, "three successful deploy steps are a full shipment");
assert.deepEqual(fullDeploy?.missing, []);

// A step that is absent is not a success. A workflow that stops naming a Worker must not read as one
// that deployed it.
const missingStep = readDeployShipment({
  run: { id: 1, status: "completed", conclusion: "success" },
  steps: [{ name: "Deploy", conclusion: "success" }, { name: "Deploy the admin worker", conclusion: "success" }],
});
assert.equal(missingStep?.shipped, false, "a Worker with no step in the run did not deploy");
assert.deepEqual(missingStep?.missing, ["cron"]);
assert.equal(missingStep?.workers[2].conclusion, null);

// A green run that skipped the cron deploy is still a half deploy: the conclusion is the run's
// opinion, the steps are its record.
const greenWithSkip = readDeployShipment({
  run: { id: 2, status: "completed", conclusion: "success" },
  steps: [
    { name: "Deploy", conclusion: "success" },
    { name: "Deploy the admin worker", conclusion: "success" },
    { name: "Deploy the cron-trigger worker", conclusion: "skipped" },
  ],
});
assert.equal(greenWithSkip?.shipped, false);
assert.deepEqual(greenWithSkip?.missing, ["cron"]);

// No run, or a run still in progress, is nothing to judge - and null is not a pass, so the guard says
// nothing rather than closing an issue on a failed read.
assert.equal(readDeployShipment({ run: null, steps: [] }), null);
assert.equal(readDeployShipment({ run: { id: 3, status: "in_progress" }, steps: [] }), null);
assert.equal(readDeployShipment({ run: { id: 4, status: "completed", conclusion: "success" }, steps: null })?.shipped, false);

// When the deploy writes its own account of itself, that wins over the step names: it is the deploy
// saying what it shipped, which is the thing the guard is supposed to read.
const marked = readDeployShipment({
  run: { id: 5, status: "completed", conclusion: "failure" },
  steps: [
    { name: "Deploy", conclusion: "success" },
    { name: "Deploy the admin worker", conclusion: "success" },
    { name: "Deploy the cron-trigger worker", conclusion: "success" },
  ],
  markerText: "HALF A DEPLOY: the cron Worker did not go",
});
assert.equal(marked?.shipped, false, "the deploy's own HALF A DEPLOY wins over three green steps");
const markedShipped = readDeployShipment({
  run: { id: 6, status: "completed", conclusion: "success" },
  steps: [{ name: "Deploy", conclusion: "success" }],
  markerText: "SHIPPED: public, admin and cron",
});
assert.equal(markedShipped?.shipped, true, "and its SHIPPED line is taken at its word");

// The API masks parts of step names, and a literal comparison reported the cron Worker as missing on
// run 811 - which DID deploy it. The comparison is on letters and digits, so masking cannot hide a
// deployed Worker.
const masked = readDeployShipment({
  run: { id: 51057227040, status: "completed", conclusion: "cancelled" },
  steps: [
    { name: "Deploy", conclusion: "success" },
    { name: "Deploy the admin worker", conclusion: "success" },
    { name: "Deploy the cron***trigger worker", conclusion: "success" },
  ],
});
assert.equal(masked?.shipped, true, "a masked step name still names the Worker that deployed");
assert.deepEqual(masked?.missing, []);

// Run 811 is also the case where the run's own conclusion is no help: it was cancelled after the
// deploys, so the conclusion says nothing about what shipped. The steps do.
assert.equal(masked?.conclusion, "cancelled", "the run concluded cancelled...");
assert.equal(masked?.shipped, true, "...and still shipped every Worker");

console.log("deploy shipment: a skipped deploy step is not a shipped Worker");
