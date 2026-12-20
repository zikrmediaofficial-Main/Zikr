import assert from "node:assert/strict";
import { resolveNextVideoPublishAt, type VideoPublishScheduleRow, type VideoPublishSlot } from "../../src/features/social/services/video-publishing-schedule";

// Rule: an off-grid row does not spend one of a day's places.
//
// On 2026-12-20 four films were created between 03:32 and 03:57Z. Today's YouTube places were
// already spent before they arrived: one row sat on the 08:00 Cairo slot and three sat on no slot
// minute at all, and each of those three was counted as a place. Four places, four spent, day full -
// so the 18:00 and 20:00 slots were never offered and three films were deferred to the next day
// while two slots stood empty. The films were made, the queue was healthy, and the day published
// nothing.
//
// The allocator's own rule, from 2026-12-17, is that a day's places are its SLOTS. This pins the
// other half of it: a row that sits on no slot is not a slot.

// Four slots a Cairo day: 08:00, 10:00, 18:00, 20:00.
const SLOTS: VideoPublishSlot[] = [
  { hour: 8, minute: 0 },
  { hour: 10, minute: 0 },
  { hour: 18, minute: 0 },
  { hour: 20, minute: 0 },
];

const row = (over: Partial<VideoPublishScheduleRow>): VideoPublishScheduleRow => ({
  status: "queued",
  target_platforms: ["youtube"],
  scheduled_at: null,
  published_at: null,
  created_at: null,
  ...over,
});

// 06:30 Cairo on 20 December 2026, a Sunday.
const NOW = new Date("2026-12-20T04:30:00Z");

// THE DEFECT, in the shape it happened. Four rows on the day: one on the 08:00 Cairo slot and three
// at times no slot matches. The old count was one slot plus three off-grid rows - four of four - so
// the day read full, the still-free 10:00, 18:00 and 20:00 slots were never offered, and the next
// film went to tomorrow.
const offGrid = [
  // One row on the 08:00 Cairo slot, and three at times no slot matches.
  row({ scheduled_at: "2026-12-20T06:00:00Z" }), // 08:00 Cairo, a slot
  row({ scheduled_at: "2026-12-20T11:00:00Z" }), // 13:00 Cairo, five hours from any slot minute
  row({ scheduled_at: "2026-12-20T11:30:00Z" }), // 13:30 Cairo
  row({ scheduled_at: "2026-12-20T12:00:00Z" }), // 14:00 Cairo
];
const allocated = resolveNextVideoPublishAt({
  now: NOW,
  rows: offGrid,
  targetPlatforms: ["youtube"],
  slots: SLOTS,
  minimumLeadMinutes: 15,
});
assert.ok(allocated, "a day with two off-grid rows and two free slots must still allocate");
assert.equal(
  allocated.slice(0, 10),
  "2026-12-20",
  `two off-grid rows must not fill the day; got ${allocated}, which is a different Cairo day`,
);

// An off-grid row still blocks the slot it sits on: a candidate within the match tolerance of it is
// not handed out, so two films do not publish into the same window.
const onGridWindow = resolveNextVideoPublishAt({
  now: NOW,
  rows: [row({ scheduled_at: "2026-12-20T06:10:00Z" })], // 08:10 Cairo, inside the 08:00 slot's tolerance
  targetPlatforms: ["youtube"],
  slots: SLOTS,
  minimumLeadMinutes: 15,
});
assert.ok(onGridWindow);
const windowHour = new Date(onGridWindow).toLocaleString("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit" });
assert.notEqual(windowHour, "08:00", "a slot already occupied inside its tolerance must not be handed out again");
assert.equal(windowHour, "10:00", `the next free slot is 10:00, got ${windowHour}`);

// The grid itself still caps the day: four rows on the four slots fill it and the next film goes to
// the next day, because capacity is the schedule's own size.
const fullDay = SLOTS.map((slot, index) =>
  row({ scheduled_at: new Date(Date.UTC(2026, 11, 20, slot.hour - 2, slot.minute + index)).toISOString() }));
const nextDay = resolveNextVideoPublishAt({
  now: NOW,
  rows: fullDay,
  targetPlatforms: ["youtube"],
  slots: SLOTS,
  minimumLeadMinutes: 15,
});
assert.ok(nextDay, "a full day must still offer the next day");
assert.notEqual(nextDay.slice(0, 10), "2026-12-20", "four rows on four slots fill the day; the fifth goes to the next");

console.log("video-publish-slot-offgrid: ok (off-grid rows do not spend a place, occupied windows stay blocked, the grid still caps the day)");
