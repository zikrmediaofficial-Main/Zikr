import assert from "node:assert/strict";
import { backfillRefusalReason, isBackfillQueueable } from "../../src/features/social/services/video-queue-backfill-policy";

const approved = {
  id: "11111111-1111-1111-1111-111111111111",
  status: "completed",
  video_url: "https://res.cloudinary.com/x/video/upload/v1/film.mp4",
  content: { approvalStatus: "approved" },
};

assert.equal(backfillRefusalReason(approved), null, "an approved completed request with a film is queueable");
assert.equal(isBackfillQueueable(approved), true);

assert.match(
  String(backfillRefusalReason({ ...approved, status: "queued" })),
  /only a completed request has a film/,
  "a request that is not completed is refused with the reason, not silently skipped",
);
assert.match(
  String(backfillRefusalReason({ ...approved, video_url: "   " })),
  /no video_url/,
  "a whitespace video_url is no video, and must not be queued as if it were",
);
assert.match(
  String(backfillRefusalReason({ ...approved, content: { approvalStatus: "awaiting_human_review" } })),
  /awaiting_human_review/,
  "the refusal names the approval state it found, so the report can say which gate held it",
);
assert.match(
  String(backfillRefusalReason({ ...approved, content: {} })),
  /missing/,
  "an absent approval is refused as missing rather than assumed approved",
);
assert.equal(isBackfillQueueable({ ...approved, content: { approvalStatus: "approved" } }), true);

console.log("video queue backfill policy: refusals name the gate that refused");

// The slot-to-type mapping: an adhkar film does not go in a quran slot.
import { slotTypeMismatch } from "../../src/features/social/services/video-queue-backfill-policy";

assert.equal(slotTypeMismatch("adhkar", "2026-12-18T04:30:00Z"), null, "06:30 Cairo is an adhkar slot");
assert.equal(slotTypeMismatch("adhkar", "2026-12-18T16:00:00Z"), null, "18:00 Cairo is an adhkar slot");
assert.equal(slotTypeMismatch("quran", "2026-12-18T06:00:00Z"), null, "08:00 Cairo is a quran slot");
assert.equal(slotTypeMismatch("quran", "2026-12-18T18:00:00Z"), null, "20:00 Cairo is a quran slot");
assert.match(
  String(slotTypeMismatch("adhkar", "2026-12-18T06:00:00Z")),
  /a adhkar film belongs in 06:30 or 18:00 Cairo, and 08:00 is not one of them/,
  "an adhkar film in the 08:00 slot is refused with both the rule and what it found",
);
assert.match(String(slotTypeMismatch("quran", "2026-12-18T04:30:00Z")), /belongs in 08:00 or 20:00/, "and the other way round");
assert.equal(slotTypeMismatch("story", "2026-12-18T06:00:00Z"), null, "a category with no rule is not constrained");

console.log("video queue backfill policy: the slot a film belongs in is enforced, not assumed");
