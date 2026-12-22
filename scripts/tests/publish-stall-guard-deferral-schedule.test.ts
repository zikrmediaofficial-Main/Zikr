import assert from "node:assert/strict";
import { evaluateStall } from "../jobs/publish-stall-guard";

// The deferral rule was a fixed six hours. On 2026-12-22 the publish schedule made that a lie: the
// four Cairo slots are 04:30, 06:00, 16:00 and 18:00Z, so between the 08:02Z publish and the 16:00Z
// slot there is no scheduled slot at all - a ten-hour gap in the calendar, not a publisher that
// stopped. At 15:01:53Z the guard reported "publisher declining - nothing has published for 7 hours",
// and the slotCoverage block in the same issue body printed latestSlotAt 06:00Z, latestSlotState
// "covered", uncoveredSlots []. It computed the schedule, printed that every slot was covered, and
// then overruled itself with a number.
//
// So the rule is schedule-relative now: rows carrying a deferral history AND a scheduled slot that has
// passed since the last publish. The states below are the real ones from that day.

const hour = 3_600_000;
const LAST_PUBLISH = Date.parse("2026-12-22T08:02:12.409Z");
const SLOT_06 = Date.parse("2026-12-22T06:00:00Z");
const SLOT_16 = Date.parse("2026-12-22T16:00:00Z");

const deferredRow = (scheduledAt: number) => ({
  id: "d254a373-c8a8-4200-a410-15d68b4e33fd",
  scheduled_at: new Date(scheduledAt).toISOString(),
  metadata: { deferredAt: "2026-12-22T06:01:53.000Z", deferredReason: "youtube quota cap" },
});
const plainRow = (scheduledAt: number) => ({
  id: "plain-row",
  scheduled_at: new Date(scheduledAt).toISOString(),
  metadata: {},
});

const base = { graceMinutes: 90, silenceHours: 14 };

// 15:08Z, the state that filed #1893. Last publish 08:02Z, last slot 06:00Z - the slot is older than
// the publish, so no slot has come and gone since anything went out. Healthy, with four deferred rows
// still sitting in the queue and 7 hours on the clock.
const beforeTheSlot = evaluateStall({
  ...base,
  now: Date.parse("2026-12-22T15:08:00Z"),
  queued: [deferredRow(SLOT_16)],
  lastPublishedAt: LAST_PUBLISH,
  lastSlotAt: SLOT_06,
});
assert.equal(beforeTheSlot.stalled, false, "a gap in the schedule is not a publisher declining");
assert.equal(beforeTheSlot.kind, "healthy");
assert.equal(beforeTheSlot.deferralRule, "schedule", "the schedule decided, not the clock");

// The same queue one minute after the 16:00Z slot, if that slot produces nothing. Now a scheduled slot
// has passed since the last publish, which is the fact the alarm exists to report.
const afterTheSlot = evaluateStall({
  ...base,
  now: Date.parse("2026-12-22T16:01:00Z"),
  queued: [deferredRow(SLOT_16)],
  lastPublishedAt: LAST_PUBLISH,
  lastSlotAt: SLOT_16,
});
assert.equal(afterTheSlot.stalled, true, "a slot that came and went with nothing published is a stall");
assert.equal(afterTheSlot.kind, "publisher_declining");
assert.equal(afterTheSlot.deferralRule, "schedule");

// A publish after the slot clears it, even with deferred rows still queued: the slot was served.
const slotServed = evaluateStall({
  ...base,
  now: Date.parse("2026-12-22T16:05:00Z"),
  queued: [deferredRow(SLOT_16)],
  lastPublishedAt: Date.parse("2026-12-22T16:00:30Z"),
  lastSlotAt: SLOT_16,
});
assert.equal(slotServed.stalled, false);
assert.equal(slotServed.kind, "healthy");

// Deferred rows with no slot passed are not a stall either: they are waiting for their own slot.
const waiting = evaluateStall({
  ...base,
  now: Date.parse("2026-12-22T15:08:00Z"),
  queued: [deferredRow(SLOT_16)],
  lastPublishedAt: Date.parse("2026-12-22T15:00:00Z"),
  lastSlotAt: SLOT_06,
});
assert.equal(waiting.stalled, false);

// No deferred rows at all: a passed slot is the slot-coverage alarm's business, not this rule's.
const nothingDeclined = evaluateStall({
  ...base,
  now: Date.parse("2026-12-22T16:01:00Z"),
  queued: [plainRow(SLOT_16)],
  lastPublishedAt: LAST_PUBLISH,
  lastSlotAt: SLOT_16,
});
assert.notEqual(nothingDeclined.kind, "publisher_declining");

// THE HONEST FALLBACK. The schedule could not be read, so the guard cannot say a slot passed and cannot
// say one did not: the old fixed threshold stands, and the verdict says which rule it used. A read that
// failed must never render as a schedule that was clear.
const unreadableSchedule = evaluateStall({
  ...base,
  now: Date.parse("2026-12-22T15:08:00Z"),
  queued: [deferredRow(SLOT_16)],
  lastPublishedAt: LAST_PUBLISH,
  lastSlotAt: null,
});
assert.equal(unreadableSchedule.stalled, true, "with no schedule the fixed threshold still applies");
assert.equal(unreadableSchedule.kind, "publisher_declining");
assert.equal(unreadableSchedule.deferralRule, "fixed_hours", "the body must be able to say the schedule was unreadable");

// And with the schedule absent entirely - an older caller, a test - the same fallback, not a silent pass.
const noScheduleAtAll = evaluateStall({ ...base, now: Date.parse("2026-12-22T15:08:00Z"), queued: [deferredRow(SLOT_16)], lastPublishedAt: LAST_PUBLISH });
assert.equal(noScheduleAtAll.deferralRule, "fixed_hours");

// A schedule read that is inside the silence window but older than a publish still reads healthy.
const justPublished = evaluateStall({
  ...base,
  now: Date.parse("2026-12-22T06:30:00Z"),
  queued: [deferredRow(SLOT_16)],
  lastPublishedAt: Date.parse("2026-12-22T06:10:00Z"),
  lastSlotAt: SLOT_06,
});
assert.equal(justPublished.stalled, false);

console.log("stall deferral: a slot that passed, not a number of hours");
