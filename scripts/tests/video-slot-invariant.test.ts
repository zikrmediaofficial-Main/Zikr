import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// Two rules the worker has to hold, both learned from the same morning.
//
// 1. A row is not a film. The Quran inventory counted every request that named a surah, whatever its
//    status, so a failed render burned that surah for good and nothing said so.
// 2. A time the schedule does not hold is not a time the publisher may use. On 2026-12-18 a Friday
//    programme row was due at 16:00 Cairo, one of the programme's four hours and none of the schedule's
//    four, so it would have published at an hour the control centre never showed.
//
// The worker is a script with no exported seam for either decision, so these are asserted against its
// source the way the repository already asserts worker invariants elsewhere.

const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));

// 1. The inventory reads the fields that make a row a film, and refuses a row that is not one.
assert.match(
  worker,
  /video_generation_requests\?category=eq\.quran&select=content,status,video_url/,
  "the quran inventory must read status and video_url, or it cannot tell a film from a failed attempt",
);
assert.match(
  worker,
  /const completed = String\(row\.status \?\? ""\) === "completed";/,
  "a surah counts as filmed only when its render completed",
);
assert.match(
  worker,
  /const hasFile = typeof row\.video_url === "string" && row\.video_url\.trim\(\)\.length > 0;/,
  "and only when the render produced a file",
);
assert.match(
  worker,
  /if \(!completed \|\| !hasFile\) continue;/,
  "a row that is not a completed render with a file is not evidence of a film",
);

// 2. The queue-time reservation refuses a named time the schedule does not contain, before it asks
//    whether the slot is free.
assert.match(
  worker,
  /const scheduleHoldsIt = publishSlots\.some\(\(slot\) => slot\.hour \* 60 \+ slot\.minute === namedMinute\);/,
  "the named publish time must be checked against the schedule's own minutes",
);
assert.match(
  worker,
  /if \(!scheduleHoldsIt\) \{/,
  "a time the schedule does not hold is refused rather than reserved",
);
assert.match(
  worker,
  /else if \(\s*canReserveVideoPublishAt\(\{/,
  "and canReserveVideoPublishAt is only reached for a time the schedule holds",
);
assert.doesNotMatch(
  worker,
  /if \(\s*\(promoSlot \|\| programSlot\) &&\s*Number\.isFinite\(\(promoSlot \|\| programSlot\)!\.getTime\(\)\) &&\s*canReserveVideoPublishAt/,
  "the old path that reserved any named time must not come back",
);

// The Cairo minute is read from the timezone database, not from an offset constant.
assert.match(worker, /timeZone: "Africa\/Cairo", hour: "2-digit", minute: "2-digit", hourCycle: "h23"/, "the Cairo minute comes from the timezone database");
assert.doesNotMatch(worker, /getUTCHours\(\) \* 60 \+ .* \+ 120/, "no flat two-hour offset may decide a Cairo minute");

console.log("video slot invariant: a film needs a file, and a publish time must be one the schedule holds");
