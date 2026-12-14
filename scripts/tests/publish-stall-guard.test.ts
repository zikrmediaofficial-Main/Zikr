import assert from "node:assert/strict";
import { evaluateStall } from "../jobs/publish-stall-guard";

const now = Date.parse("2026-12-10T20:00:00Z");
const base = { now, graceMinutes: 90, silenceHours: 14, lastPublishedAt: Date.parse("2026-12-10T19:30:00Z") };

// A row that has been due for two hours is a stall even though publishing is recent.
assert.equal(
  evaluateStall({ ...base, queued: [{ id: "a", scheduled_at: "2026-12-10T18:00:00Z" }] }).stalled,
  true,
);

// A row that is due in an hour is not a stall: the publisher has time.
assert.equal(
  evaluateStall({ ...base, queued: [{ id: "b", scheduled_at: "2026-12-10T21:00:00Z" }] }).stalled,
  false,
);

// A row that just came due is inside the grace period.
assert.equal(
  evaluateStall({ ...base, queued: [{ id: "c", scheduled_at: "2026-12-10T19:45:00Z" }] }).stalled,
  false,
);

// Nothing published for 15 hours with a row waiting is a stall, even if the row
// is not yet overdue.
assert.equal(
  evaluateStall({
    ...base,
    lastPublishedAt: Date.parse("2026-12-10T05:00:00Z"),
    queued: [{ id: "d", scheduled_at: "2026-12-10T21:00:00Z" }],
  }).stalled,
  true,
);

// An empty queue is never a stall, however long the silence.
assert.equal(evaluateStall({ ...base, lastPublishedAt: 0, queued: [] }).stalled, false);

// A queue that has never published is a stall once a row is waiting.
assert.equal(
  evaluateStall({ ...base, lastPublishedAt: 0, queued: [{ id: "e", scheduled_at: "2026-12-10T21:00:00Z" }] }).stalled,
  true,
);

console.log("publish-stall-guard: ok");
