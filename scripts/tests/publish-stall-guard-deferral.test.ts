import assert from "node:assert/strict";
import { DEFERRAL_SILENCE_HOURS, evaluateStall } from "../jobs/publish-stall-guard";

// A queue that is being declined is not a healthy queue. The rule used to read only scheduled_at, and
// a declined row has had its time pushed six hours forward, so it looked scheduled ahead and the guard
// said healthy while nothing published. Measured on 2026-12-17: 13 hours between two publishes, three
// queued rows deferred five times each, and a green guard run every hour.

const now = Date.parse("2026-12-17T20:00:00Z");
const hour = 3_600_000;

const deferred = (id: string, hoursAhead: number) => ({
  id,
  scheduled_at: new Date(now + hoursAhead * hour).toISOString(),
  metadata: { deferredSlots: [{ at: "2026-12-17T14:45:25.000Z", kind: "audio_needs_refetch", reason: "test" }] },
});
const plain = (id: string, hoursAhead: number) => ({
  id,
  scheduled_at: new Date(now + hoursAhead * hour).toISOString(),
  metadata: {},
});

const base = { now, graceMinutes: 90, silenceHours: 14 };

// Seven hours since the last publish, one row declined, nothing past due: that is a declining queue,
// not a quiet one.
const declining = evaluateStall({ ...base, queued: [deferred("a", 2)], lastPublishedAt: now - 7 * hour });
assert.equal(declining.stalled, true, "a deferral plus a full deferral cycle of silence is a stall");
assert.equal(declining.kind, "publisher_declining");
assert.equal(declining.deferredRows.length, 1);

// Inside one deferral cycle it is still just a quiet queue, so the guard does not cry wolf.
const recent = evaluateStall({ ...base, queued: [deferred("a", 2)], lastPublishedAt: now - 1 * hour });
assert.equal(recent.stalled, false);
assert.equal(recent.kind, "healthy");

// The same silence with no deferral in the queue is the old rule's business, and stays quiet until
// the fourteen-hour window.
const quietButClean = evaluateStall({ ...base, queued: [plain("a", 2)], lastPublishedAt: now - 7 * hour });
assert.equal(quietButClean.stalled, false);

// A quota-deferred row can keep its original scheduled_at after the publisher has moved it.
// If the channel published after that slot, this is not a stuck publisher and must not be alarmed.
const quotaDeferredLate = evaluateStall({
  ...base,
  queued: [{
    id: "youtube-quota",
    scheduled_at: new Date(now - 3 * hour).toISOString(),
    metadata: {
      deferredAt: new Date(now - 2 * hour).toISOString(),
      deferredReason: "deferred by youtube-quota-cap: 5 uploads per quota day; deferred to the next day deliberately",
      deferredPlatforms: ["youtube"],
    },
  }],
  lastPublishedAt: now - 59 * 60_000,
  lastSlotAt: now - 61 * 60_000,
});
assert.equal(quotaDeferredLate.lateRows.length, 0);
assert.equal(quotaDeferredLate.kind, "healthy", "a covered slot plus a recent publish must not read as publisher_stuck");

// The same explicit deferral remains visible when an actual slot passes after the last publish.
const deferredAcrossSlot = evaluateStall({
  ...base,
  queued: [{
    id: "youtube-quota",
    scheduled_at: new Date(now - 3 * hour).toISOString(),
    metadata: {
      deferredAt: new Date(now - 2 * hour).toISOString(),
      deferredReason: "deferred by youtube-quota-cap",
      deferredPlatforms: ["youtube"],
    },
  }],
  lastPublishedAt: now - 2 * hour,
  lastSlotAt: now - 61 * 60_000,
});
assert.equal(deferredAcrossSlot.lateRows.length, 0);
assert.equal(deferredAcrossSlot.stalled, true);
assert.equal(deferredAcrossSlot.kind, "publisher_declining", "a deferral that misses a real slot stays alarming");

// A genuinely overdue, non-deferred row is still a publisher hang.
const stuck = evaluateStall({
  ...base,
  queued: [plain("a", -2)],
  lastPublishedAt: now - 7 * hour,
});
assert.equal(stuck.lateRows.length, 1);
assert.equal(stuck.kind, "publisher_stuck");

// The window is the deferral slide's own length, not a number chosen for the guard.
assert.equal(DEFERRAL_SILENCE_HOURS, 6);

console.log("publish stall guard deferral: all assertions passed");
