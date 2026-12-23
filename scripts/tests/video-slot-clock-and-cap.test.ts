import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  canReserveVideoPublishAt,
  cairoWallClockToUtc,
  resolveNextVideoPublishAt,
  VIDEO_PUBLISH_SLOTS,
} from "../../src/features/social/services/video-publishing-schedule";

// Three defects that made the schedule tell the owner something untrue, each pinned by the behaviour
// that was wrong rather than by the line that changed.
//
// 1. The daily per-platform cap was VIDEO_PUBLISH_SLOTS.length, a constant, while the schedule is the
//    table the control centre edits. A fifth slot added there changed the times the page showed and
//    nothing else: every platform was already at four by the time the fifth was reached.
// 2. The worker scheduled programme rows by subtracting a flat two hours from Cairo wall clock. Egypt
//    observes daylight saving again, so from the last Friday of April to the last Thursday of October
//    that is an hour wrong, and the slot matcher accepted the result as the same slot.
// 3. The worker read the time of day from a quota ordinal that moves, so one earlier row in the Cairo
//    day could put the morning film in the evening branch.

const winterNow = new Date("2026-11-25T03:00:00.000Z"); // 05:00 Cairo, UTC+02:00
const occupied = (scheduled_at: string, platforms = ["youtube", "facebook_reels"]) => ({
  id: scheduled_at,
  status: "queued",
  target_platforms: platforms,
  scheduled_at,
  published_at: null,
  created_at: "2026-11-25T02:00:00.000Z",
});

// The four-slot schedule must behave exactly as before: the constant and the schedule agree at four.
assert.equal(
  resolveNextVideoPublishAt({ now: winterNow, rows: [], targetPlatforms: ["youtube", "facebook_reels"], slots: VIDEO_PUBLISH_SLOTS }),
  "2026-11-25T04:30:00.000Z",
  "the first daily slot is 06:30 Cairo",
);
assert.equal(
  resolveNextVideoPublishAt({
    now: winterNow,
    rows: ["2026-11-25T04:30:00.000Z", "2026-11-25T06:00:00.000Z", "2026-11-25T16:00:00.000Z", "2026-11-25T18:00:00.000Z"].map((at) => occupied(at)),
    targetPlatforms: ["youtube", "facebook_reels"],
    slots: VIDEO_PUBLISH_SLOTS,
  }),
  "2026-11-26T04:30:00.000Z",
  "four occupied slots on a four-slot schedule still roll over to tomorrow",
);

// A five-slot schedule: the fifth slot is reservable on the day, because the cap follows the schedule.
const fiveSlots = [...VIDEO_PUBLISH_SLOTS, { hour: 13, minute: 30 }].sort(
  (left, right) => left.hour * 60 + left.minute - (right.hour * 60 + right.minute),
);
const fourTaken = ["2026-11-25T04:30:00.000Z", "2026-11-25T06:00:00.000Z", "2026-11-25T11:30:00.000Z", "2026-11-25T16:00:00.000Z"].map((at) => occupied(at));
assert.equal(
  resolveNextVideoPublishAt({ now: winterNow, rows: fourTaken, targetPlatforms: ["youtube", "facebook_reels"], slots: fiveSlots }),
  "2026-11-25T18:00:00.000Z",
  "a fifth slot must be reservable on the day, not pushed to tomorrow",
);
assert.equal(
  canReserveVideoPublishAt({
    scheduledAt: "2026-11-25T18:00:00.000Z",
    now: winterNow,
    rows: fourTaken,
    targetPlatforms: ["youtube", "facebook_reels"],
    slots: fiveSlots,
  }),
  true,
  "canReserve must accept the fifth slot of a five-slot schedule",
);
// And an explicit cap is still honoured, so a caller that wants four keeps four.
assert.equal(
  canReserveVideoPublishAt({
    scheduledAt: "2026-11-25T18:00:00.000Z",
    now: winterNow,
    rows: fourTaken,
    targetPlatforms: ["youtube", "facebook_reels"],
    slots: fiveSlots,
    dailyPlatformLimit: 4,
  }),
  false,
  "an explicit cap of four still caps at four",
);

// Cairo wall clock: UTC+02:00 in winter, UTC+03:00 in summer.
assert.equal(
  cairoWallClockToUtc({ year: 2026, month: 11, day: 25, hour: 6, minute: 30 }).toISOString(),
  "2026-11-25T04:30:00.000Z",
  "06:30 Cairo in winter is 04:30Z",
);
assert.equal(
  cairoWallClockToUtc({ year: 2026, month: 7, day: 15, hour: 6, minute: 30 }).toISOString(),
  "2026-07-15T03:30:00.000Z",
  "06:30 Cairo in summer is 03:30Z: the flat two-hour subtraction was an hour wrong",
);

// The worker must use that conversion, not its own arithmetic, and must take the time of day from the
// publish time rather than from the quota ordinal.
const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
assert.doesNotMatch(worker, /Date\.UTC\(year, month - 1, day, hour - 2, minute\)/, "the flat -2h programme schedule must not come back");
assert.match(worker, /return cairoWallClockToUtc\(\{ year, month, day, hour, minute \}\)/, "programme rows are scheduled through the publisher's own conversion");
assert.doesNotMatch(worker, /adhkarType = seriesProgram \? \(slot === 1/, "the morning/evening choice must not read the quota ordinal");
assert.match(worker, /adhkarType = seriesProgram \? \(publishMinuteOfDay < 12 \* 60/, "the morning/evening choice is read from the publish minute");
assert.doesNotMatch(worker, /quranSlot = seriesProgram \? \(slot === 2/, "the Quran slot index must not read the quota ordinal");

// A slot with nothing to film must be recorded against the slot, because that record is what the
// control centre prints on the card. A log line is not visible to the owner.
assert.match(worker, /branch: "quran",\s*\n\s*automationKey: key,\s*\n\s*cause: "no-content",\s*\n\s*reasonAr:/, "the empty Quran slot is recorded as a branch skip");
assert.match(worker, /publishSlotId: slotStamp\.publish_slot_id \?\? null/, "the skip carries the slot it was for");

console.log("video-slot-clock-and-cap: ok");
