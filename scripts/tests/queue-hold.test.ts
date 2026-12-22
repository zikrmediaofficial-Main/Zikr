import assert from "node:assert/strict";

import { QUEUE_HOLD_SENTINEL_ISO, planQueueHold, planQueueHoldReanchor, planQueueRelease } from "../../src/features/social/services/queue-hold";

// The convention was written on 2026-12-16 (c6d4bcef, #611) and every hold in production drifted
// to 2027-01-01T00:00:00Z instead. This asserts the documented year, so a hold written with a year
// somebody typed fails here rather than eleven days before it comes due.
assert.equal(QUEUE_HOLD_SENTINEL_ISO, "2099-01-01T00:00:00.000Z", "the sentinel is the documented year, not a guess");

const now = new Date("2026-12-21T07:00:00Z");
const queued = {
  id: "c95e72ac",
  status: "queued",
  scheduled_at: "2026-12-22T16:00:00+00:00",
  metadata: { automationKey: "57c0230e:social-video", attempts: 0 },
};

// A hold needs a reason, a release condition and a name. Without them a parked row cannot be told
// from a stall, which is exactly how the six rows at the sentinel were read as a broken lane.
assert.equal(planQueueHold({ row: queued, heldBy: "agent", reason: "   ", release: "when it renders", now }).ok, false, "a hold with no reason is refused");
assert.equal(planQueueHold({ row: queued, heldBy: "agent", reason: "harakat do not attach", release: "", now }).ok, false, "a hold with no release condition is refused");
assert.equal(planQueueHold({ row: queued, heldBy: " ", reason: "harakat do not attach", release: "when it renders", now }).ok, false, "a hold that names nobody is refused");

// A terminal row is finished, not held.
assert.equal(planQueueHold({ row: { ...queued, status: "published" }, heldBy: "agent", reason: "x", release: "y", now }).ok, false, "a published row is not held");

// The happy path records the original time, so a release restores a fact rather than a guess.
const held = planQueueHold({ row: queued, heldBy: "agent", reason: "harakat do not attach", release: "after a GPOS re-render", now });
assert.equal(held.ok, true, "a complete hold is accepted");
if (!held.ok) throw new Error("unreachable");
assert.equal(held.scheduledAt, QUEUE_HOLD_SENTINEL_ISO, "the hold moves the row to the sentinel");
const record = (held.metadata.hold ?? {}) as Record<string, unknown>;
assert.equal(record.heldFromScheduledAt, queued.scheduled_at, "the original time is kept");
assert.equal(record.heldAt, now.toISOString(), "the moment is recorded");
assert.equal(record.heldBy, "agent", "the author is recorded");
assert.equal(record.holdReason, "harakat do not attach", "the reason is recorded");
assert.equal(record.release, "after a GPOS re-render", "the release condition is recorded");
assert.equal((held.metadata as Record<string, unknown>).automationKey, "57c0230e:social-video", "the row's other metadata survives the hold");

// Holding twice loses the original time, so the second is refused rather than merged.
assert.equal(planQueueHold({ row: { ...queued, scheduled_at: held.scheduledAt, metadata: held.metadata }, heldBy: "agent", reason: "again", release: "again", now }).ok, false, "a row that is already held is not held again");

// A row parked at the sentinel with no record is the orphan case: refuse to paper over it.
assert.equal(planQueueHold({ row: { ...queued, scheduled_at: QUEUE_HOLD_SENTINEL_ISO, metadata: {} }, heldBy: "agent", reason: "x", release: "y", now }).ok, false, "the sentinel without a record is refused, not adopted");

// Release restores into a real slot and keeps the record of why it was held.
const released = planQueueRelease({ row: { ...queued, scheduled_at: held.scheduledAt, metadata: held.metadata }, scheduledAt: "2026-12-23T06:00:00+00:00", now });
assert.equal(released.ok, true, "a held row releases into a named slot");
if (!released.ok) throw new Error("unreachable");
assert.equal(released.scheduledAt, "2026-12-23T06:00:00.000Z", "the release time is the slot it was given");
assert.equal((released.metadata as Record<string, unknown>).hold, undefined, "the hold key is removed on release");
assert.equal((released.metadata as Record<string, unknown>).releasedFromHoldReason, "harakat do not attach", "the reason survives the release, for the record");

// Release refuses a row somebody parked by hand: a sentinel this module did not write is not its to overwrite.
assert.equal(planQueueRelease({ row: { ...queued, scheduled_at: "2027-01-01T00:00:00+00:00", metadata: held.metadata }, scheduledAt: "2026-12-23T06:00:00+00:00", now }).ok, false, "a row parked at a date this module did not write is not released by it");

// And it refuses a past release time, because a released row is claimable the moment it is written.
assert.equal(planQueueRelease({ row: { ...queued, scheduled_at: held.scheduledAt, metadata: held.metadata }, scheduledAt: "2026-12-20T00:00:00Z", now }).ok, false, "a release into the past is refused");

// A row with no hold record has nothing to release.
assert.equal(planQueueRelease({ row: queued, scheduledAt: "2026-12-23T06:00:00Z", now }).ok, false, "a row that was never held is not released");



// A hold written by hand before this module existed: a real reason, a real release condition, and a
// scheduled_at someone typed. planQueueHold refuses it (already held) and planQueueRelease refuses it
// (not on the sentinel), so without a re-anchor it sits on a date that comes due.
const drifted = {
  id: "b5848683-0000-4000-8000-000000000001",
  status: "queued",
  scheduled_at: "2027-01-01T00:00:00+00:00",
  metadata: { hold: { heldAt: "2026-12-13T10:56:00Z", heldBy: "agent", reason: "notdef glyphs in the rendered Arabic", release: "re-render with a font that carries the glyphs" } },
};

assert.equal(planQueueHoldReanchor({ row: { ...drifted, metadata: {} }, now }).ok, false, "a row with no hold record is not re-anchored");
assert.equal(planQueueHoldReanchor({ row: { ...drifted, status: "published" }, now }).ok, false, "a published row is not re-anchored");
assert.equal(planQueueHoldReanchor({ row: { ...drifted, scheduled_at: QUEUE_HOLD_SENTINEL_ISO }, now }).ok, false, "a row already on the sentinel is not re-anchored");

const reanchored = planQueueHoldReanchor({ row: drifted, now });
assert.equal(reanchored.ok, true, "a hand-written hold is re-anchored");
if (reanchored.ok) {
  assert.equal(reanchored.scheduledAt, QUEUE_HOLD_SENTINEL_ISO, "it lands on the sentinel");
  const hold = (reanchored.metadata.hold ?? {}) as Record<string, unknown>;
  assert.equal(hold.reason, "notdef glyphs in the rendered Arabic", "the reason survives untouched");
  assert.equal(hold.release, "re-render with a font that carries the glyphs", "the release condition survives untouched");
  assert.equal(hold.heldBy, "agent", "who held it survives untouched");
  assert.equal(hold.reanchoredFrom, "2027-01-01T00:00:00+00:00", "the date it came from is kept beside them");
}

console.log("queue-hold: ok");
