import assert from "node:assert/strict";
import { countDeferredQueuedRows, earliestQueuedScheduledAt, evaluateStall, retiredQueuedRows } from "../jobs/publish-stall-guard";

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

// The kind names which stall it is, because the two have different owners.
assert.equal(
  evaluateStall({ ...base, queued: [{ id: "k1", scheduled_at: "2026-12-10T18:00:00Z" }] }).kind,
  "publisher_stuck",
);
// A row due inside the grace window is waiting; a row three hours out is the scheduler's business,
// so the never-published queue is only nothing_due once something is actually waiting.
assert.equal(
  evaluateStall({ ...base, lastPublishedAt: 0, queued: [{ id: "k2", scheduled_at: "2026-12-10T19:45:00Z" }] }).kind,
  "nothing_due",
);
assert.equal(
  evaluateStall({ ...base, lastPublishedAt: 0, queued: [{ id: "k3", scheduled_at: "2026-12-10T23:00:00Z" }] }).kind,
  "healthy",
);
assert.equal(evaluateStall({ ...base, queued: [] }).kind, "healthy");

// An empty lateRows is not health. The publisher declines a slot by pushing scheduled_at six hours
// forward and keeping the row queued (markSlotDeferred), so a deferring row never becomes overdue.
const deferredRow = (id: string, scheduledAt: string) => ({
  id,
  title: id,
  scheduled_at: scheduledAt,
  metadata: { attempts: 0, deferredSlots: [{ at: "2026-12-17T00:47:14.279Z", kind: "audio_needs_refetch", reason: "test" }] },
});
// Scheduled inside the grace window around base.now, which is what a row that keeps sliding looks
// like from the guard: it came due, it slid, and it is still due now.
const deferringQueue = [
  deferredRow("q1", "2026-12-10T19:47:14.279Z"),
  deferredRow("q2", "2026-12-10T19:47:19.771Z"),
  deferredRow("q3", "2026-12-10T19:47:22.476Z"),
];
assert.equal(evaluateStall({ ...base, lastPublishedAt: 0, queued: deferringQueue }).lateRows.length, 0);
// A queue that is being declined names the decline. This used to read nothing_due, which points the
// reader upstream at the producer; the rows exist and the publisher is refusing them, so the specific
// kind is the one that sends somebody to the right place.
assert.equal(evaluateStall({ ...base, lastPublishedAt: 0, queued: deferringQueue }).kind, "publisher_declining");
assert.equal(countDeferredQueuedRows(deferringQueue), 3);
assert.equal(earliestQueuedScheduledAt(deferringQueue), "2026-12-10T19:47:14.279Z");

// A plain row is not counted as deferred, an empty deferral history is not either, and a null
// scheduled time never wins the earliest.
assert.equal(
  countDeferredQueuedRows([
    { id: "plain", scheduled_at: "2026-12-17T05:00:00.000Z", metadata: { attempts: 0 } },
    { id: "empty", scheduled_at: null, metadata: { deferredSlots: [] } },
    deferredRow("deferred", "2026-12-17T06:00:00.000Z"),
  ]),
  1,
);
assert.equal(
  earliestQueuedScheduledAt([
    { id: "none", scheduled_at: null, metadata: null },
    { id: "later", scheduled_at: "2026-12-17T09:00:00.000Z" },
    { id: "earlier", scheduled_at: "2026-12-17T05:00:00.000Z" },
  ]),
  "2026-12-17T05:00:00.000Z",
);
assert.equal(earliestQueuedScheduledAt([]), null);

// A null-scheduled row is invisible to lateRows, the same trap from the other side.
assert.equal(
  evaluateStall({ ...base, lastPublishedAt: 0, queued: [{ id: "n", scheduled_at: null }] }).lateRows.length,
  0,
);

// A retired row is queued but points at nothing: no video_url, or the media census marked it
// sourceMediaMissing. The publisher's approval gate skips it silently, so it is never claimed,
// never deferred and never overdue - it only inflates the queue count. On 2026-12-17 three such
// rows read as a publisher stall for nine hours.
assert.deepEqual(
  retiredQueuedRows([
    { id: "gone", scheduled_at: "2026-12-17T06:47:14.000Z", video_url: null, metadata: { attempts: 0 } },
    { id: "blank", scheduled_at: "2026-12-17T06:47:19.000Z", video_url: "   ", metadata: null },
    { id: "census", scheduled_at: "2026-12-17T06:47:22.000Z", video_url: "https://x/y.mp4", metadata: { sourceMediaMissing: true } },
    { id: "live", scheduled_at: "2026-12-18T04:30:00.000Z", video_url: "https://x/z.mp4", metadata: { attempts: 0 } },
  ]).map((row) => row.id),
  ["gone", "blank", "census"],
);
assert.equal(retiredQueuedRows([]).length, 0);

// A retired row must never make the guard red on its own: visible, but not an alarm.
const retiredOnly = [{ id: "gone", scheduled_at: "2026-12-17T06:47:14.000Z", video_url: null }];
assert.equal(evaluateStall({ ...base, queued: retiredOnly }).stalled, false);
assert.equal(evaluateStall({ ...base, queued: retiredOnly }).kind, "healthy");

console.log("publish-stall-guard retired: ok");

console.log("publish-stall-guard deferral: ok");

console.log("publish-stall-guard: ok");
