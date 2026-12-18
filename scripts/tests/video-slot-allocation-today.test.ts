import assert from "node:assert/strict";
import { resolveNextVideoPublishAt, type VideoPublishScheduleRow, type VideoPublishSlot } from "../../src/features/social/services/video-publishing-schedule";

// Where a new film is allocated. The case these pin is the one measured on 2026-12-17: five films
// were made at 03:24-03:29Z and every one of them was allocated to 18 or 19 December, while that
// same day still had its 18:00 and 20:00 slots empty and unprepared. The 18:00 and 20:00 slots then
// produced nothing, and no publisher repair could have published a row that was never made for them.
//
// 17 Dec 2026 is a Thursday, Cairo is UTC+02:00 in December.

const FOUR_SLOTS: VideoPublishSlot[] = [
  { hour: 6, minute: 30 },
  { hour: 8, minute: 0 },
  { hour: 18, minute: 0 },
  { hour: 20, minute: 0 },
];

const row = (
  id: string,
  scheduledAt: string | null,
  status = "published",
  targetPlatforms: string[] = ["youtube", "facebook_reels"],
): VideoPublishScheduleRow => ({
  id,
  status,
  scheduled_at: scheduledAt,
  published_at: status === "published" ? scheduledAt : null,
  created_at: scheduledAt ?? "2026-12-17T03:00:00Z",
  target_platforms: targetPlatforms,
});

const allocate = (rows: VideoPublishScheduleRow[], nowIso = "2026-12-17T03:26:00Z", slots = FOUR_SLOTS) =>
  resolveNextVideoPublishAt({
    now: new Date(nowIso),
    rows,
    targetPlatforms: ["youtube", "facebook_reels"],
    slots,
    minimumLeadMinutes: 15,
    searchDays: 60,
  });

// Today's four rows, as they were at 03:26Z: one published at the 06:30 slot and three that had
// been slid to 07:00/07:15/07:30Z, all of which sit inside the ninety-minute tolerance of 08:00.
const todayInUse = [
  row("dua", "2026-12-17T04:30:00Z"),
  row("fil", "2026-12-17T07:00:00Z"),
  row("asr", "2026-12-17T07:15:00Z"),
  row("quraysh", "2026-12-17T07:30:00Z"),
];

// The regression: four rows that occupy two slots must not fill the day. 18:00 Cairo today is free
// and ahead, so the film belongs there, not on 18 December.
assert.equal(
  allocate(todayInUse),
  "2026-12-17T16:00:00.000Z",
  "a free slot today is taken before any day that is not today",
);

// And the next film takes today's 20:00 rather than tomorrow's 06:30.
assert.equal(
  allocate([...todayInUse, row("first", "2026-12-17T16:00:00Z", "queued")]),
  "2026-12-17T18:00:00.000Z",
);

// A day whose slots are all taken is full, and only then does the allocator look at the next day.
const fullDay = [
  ...todayInUse,
  row("eve", "2026-12-17T16:00:00Z", "queued"),
  row("night", "2026-12-17T18:00:00Z", "queued"),
];
assert.equal(allocate(fullDay), "2026-12-18T04:30:00.000Z");

// The per-platform day count no longer vetoes a day that still has an empty slot. Ten rows published
// in the 06:30 window are ten rows, not four occupied slots.
const manyInOneSlot = Array.from({ length: 10 }, (_, index) => row("same" + index, "2026-12-17T04:31:00Z"));
assert.equal(allocate(manyInOneSlot), "2026-12-17T06:00:00.000Z", "ten rows in one slot leave the next slot free, and the next slot is used");

// A slot already holding a row for one of the targets is skipped for that platform, so a row for the
// same two platforms moves to the next free slot rather than double-booking.
assert.equal(
  allocate([row("taken", "2026-12-17T16:00:00Z", "queued")]),
  "2026-12-17T04:30:00.000Z",
  "the earliest free slot wins, not the first slot after the taken one",
);

// Friday-only slots are not offered on a Thursday, and are offered on the Friday.
const WITH_FRIDAY: VideoPublishSlot[] = [...FOUR_SLOTS, { hour: 11, minute: 30, daysOfWeek: [5] }];
assert.equal(allocate([], "2026-12-17T19:30:00Z", WITH_FRIDAY), "2026-12-18T04:30:00.000Z");
assert.equal(allocate([], "2026-12-18T03:00:00Z", WITH_FRIDAY), "2026-12-18T04:30:00.000Z");

console.log("video slot allocation: all assertions passed");
