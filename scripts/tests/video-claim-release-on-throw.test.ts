import assert from "node:assert/strict";
import { buildProcessingVideoRequestLeaseFilter } from "../../src/features/videos/services/video-queue-claim";
import {
  buildReleaseFilter,
  releaseClaimedRowAfterThrow,
} from "../../src/features/videos/services/video-claim-release";

// A claim that is followed by a throw must not leave the row in processing until the stale pass.
// These assertions pin the invariants of the release rather than its wording: it writes through the
// same compare-and-set the lease uses, it always climbs the attempt counter, and a lost lease is
// reported instead of being overwritten.

const CLOUDINARY = "https://res.cloudinary.com/zikr/video/upload/v1/clip.mp4";

// 1. With a row version, the release filter is exactly the lease filter, so it cannot write a row
//    another worker has since taken.
const fenced = buildReleaseFilter({
  requestId: "req-1",
  leaseUpdatedAt: "2026-12-16T04:00:00.000Z",
  leaseVideoUrl: CLOUDINARY,
});
assert.equal(
  fenced.filter,
  buildProcessingVideoRequestLeaseFilter("req-1", "2026-12-16T04:00:00.000Z", CLOUDINARY),
);
assert.equal(fenced.blind, false);
assert.match(fenced.filter, /status=eq\.processing/);
assert.match(fenced.filter, /updated_at=eq\./);
assert.match(fenced.filter, /video_url=eq\./);

// 2. A claim that came back without a row version still gets a release, and it is marked blind so
//    the log can tell the two apart.
const blind = buildReleaseFilter({
  requestId: "req-2",
  leaseUpdatedAt: null,
  leaseVideoUrl: null,
});
assert.equal(blind.blind, true);
assert.match(blind.filter, /^id=eq\.req-2&status=eq\.processing$/);

// 3. A release counts as an attempt. A row that went back to the queue without climbing would be a
//    free retry, which is the claim loop this exists to prevent.
const bodies: Array<{ filter: string; body: Record<string, unknown> }> = [];
const released = await releaseClaimedRowAfterThrow({
  requestId: "req-3",
  leaseUpdatedAt: "2026-12-16T04:00:00.000Z",
  leaseVideoUrl: CLOUDINARY,
  attempts: 2,
  terminal: false,
  nextRetryAt: "2026-12-16T04:10:00.000Z",
  message: "boom",
  patch: async (filter, body) => {
    bodies.push({ filter, body });
    return [{ id: "req-3" }];
  },
  now: new Date("2026-12-16T04:01:00.000Z"),
});
assert.deepEqual(released, {
  released: true,
  status: "retry_wait",
  filter: buildProcessingVideoRequestLeaseFilter("req-3", "2026-12-16T04:00:00.000Z", CLOUDINARY),
  blind: false,
});
assert.equal(bodies.length, 1);
assert.equal(bodies[0].body.generation_attempts, 2);
assert.equal(bodies[0].body.status, "retry_wait");
assert.equal(bodies[0].body.next_retry_at, "2026-12-16T04:10:00.000Z");
assert.equal(bodies[0].body.updated_at, "2026-12-16T04:01:00.000Z");

// 4. At the attempt limit the release stops the row instead of requeueing it, so a throw cannot
//    turn into an endless retry ladder either.
const terminalBodies: Array<Record<string, unknown>> = [];
const stopped = await releaseClaimedRowAfterThrow({
  requestId: "req-4",
  leaseUpdatedAt: "2026-12-16T04:00:00.000Z",
  leaseVideoUrl: null,
  attempts: 3,
  terminal: true,
  nextRetryAt: "2026-12-16T04:10:00.000Z",
  message: "boom",
  patch: async (_filter, body) => {
    terminalBodies.push(body);
    return [{ id: "req-4" }];
  },
});
assert.equal(stopped.released, true);
assert.equal(terminalBodies[0].status, "failed");
assert.equal(terminalBodies[0].next_retry_at, null);
assert.equal(terminalBodies[0].generation_attempts, 3);

// 5. A release that matches nothing means another worker owns the row now. It is reported, never
//    retried and never forced, because forcing it would overwrite that worker's lease.
let attempted = 0;
const lost = await releaseClaimedRowAfterThrow({
  requestId: "req-5",
  leaseUpdatedAt: "2026-12-16T04:00:00.000Z",
  leaseVideoUrl: CLOUDINARY,
  attempts: 1,
  terminal: false,
  nextRetryAt: null,
  message: "boom",
  patch: async () => {
    attempted += 1;
    return [];
  },
});
assert.equal(attempted, 1);
assert.deepEqual(lost, { released: false, why: "lease_lost" });

console.log("video-claim-release-on-throw: ok");
