import assert from "node:assert/strict";
import { unpreparedSlotsAheadToday } from "../../src/features/videos/services/unprepared-slots";
import type { VideoPublishSlot } from "../../src/features/social/services/video-publishing-schedule";

// What a run that created nothing should be able to say. On 2026-12-17 the 18:00 and 20:00 slots had
// no row at all, the runs reported created=0, and nothing anywhere named the two empty slots.
// 17 Dec 2026 is a Thursday, Cairo is UTC+02:00 in December.

const FOUR: VideoPublishSlot[] = [
  { hour: 6, minute: 30 },
  { hour: 8, minute: 0 },
  { hour: 18, minute: 0 },
  { hour: 20, minute: 0 },
];
const at = (iso: string) => ({ scheduled_at: iso });

// 17:00 Cairo: the two morning slots are behind us, and neither evening slot has a row.
assert.deepEqual(
  unpreparedSlotsAheadToday({ now: new Date("2026-12-17T15:00:00Z"), slots: FOUR, rows: [] }).map((slot) => [slot.hour, slot.minute]),
  [[18, 0], [20, 0]],
  "both evening slots are named when nothing is prepared for them",
);

// A row at 18:00 Cairo (16:00Z) prepares the 18:00 slot and leaves 20:00 empty.
assert.deepEqual(
  unpreparedSlotsAheadToday({ now: new Date("2026-12-17T15:00:00Z"), slots: FOUR, rows: [at("2026-12-17T16:00:00Z")] }).map((slot) => [slot.hour, slot.minute]),
  [[20, 0]],
);

// The tolerance is the publisher's own ninety minutes, so a row twenty minutes off still counts.
assert.deepEqual(
  unpreparedSlotsAheadToday({ now: new Date("2026-12-17T15:00:00Z"), slots: FOUR, rows: [at("2026-12-17T15:40:00Z")] }).map((slot) => [slot.hour, slot.minute]),
  [[20, 0]],
  "a row inside the slot tolerance prepares the slot",
);

// A slot that has already passed is not something a run can leave unprepared.
assert.deepEqual(
  unpreparedSlotsAheadToday({ now: new Date("2026-12-17T19:30:00Z"), slots: FOUR, rows: [] }).map((slot) => [slot.hour, slot.minute]),
  [],
  "after the last slot there is nothing ahead to report",
);

// A Friday-only slot is not the Thursday run's to report.
assert.deepEqual(
  unpreparedSlotsAheadToday({
    now: new Date("2026-12-17T15:00:00Z"),
    slots: [...FOUR, { hour: 16, minute: 0, daysOfWeek: [5] }],
    rows: [at("2026-12-17T16:00:00Z"), at("2026-12-17T18:00:00Z")],
  }).map((slot) => [slot.hour, slot.minute]),
  [],
  "the Friday hours are not the Thursday run's business",
);

// And on the Friday it is.
assert.deepEqual(
  unpreparedSlotsAheadToday({
    now: new Date("2026-12-18T09:00:00Z"),
    slots: [...FOUR, { hour: 16, minute: 0, daysOfWeek: [5] }],
    rows: [at("2026-12-18T04:30:00Z"), at("2026-12-18T06:00:00Z"), at("2026-12-18T16:00:00Z"), at("2026-12-18T18:00:00Z")],
  }).map((slot) => [slot.hour, slot.minute]),
  [[16, 0]],
  "on the Friday the 16:00 hour is reported when nothing is prepared for it",
);

console.log("unprepared slots: all assertions passed");
