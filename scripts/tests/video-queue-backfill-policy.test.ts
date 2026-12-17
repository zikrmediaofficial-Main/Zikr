import assert from "node:assert/strict";
import { backfillRefusalReason, duplicateQueueRefusal, isBackfillQueueable } from "../../src/features/social/services/video-queue-backfill-policy";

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

// Summer: Cairo is UTC+03:00, so the same 06:30 slot is 03:30Z. A flat +2h read every summer slot an
// hour late and refused it, which would have rejected every morning adhkar film from April to October.
assert.equal(slotTypeMismatch("adhkar", "2026-07-15T03:30:00Z"), null, "06:30 Cairo in summer is 03:30Z and is an adhkar slot");
assert.equal(slotTypeMismatch("quran", "2026-07-15T05:00:00Z"), null, "08:00 Cairo in summer is 05:00Z and is a quran slot");
assert.match(
  String(slotTypeMismatch("adhkar", "2026-07-15T04:30:00Z")),
  /and 07:30 is not one of them/,
  "in summer 04:30Z reads as 07:30 Cairo, which is not an adhkar slot",
);

// A film that already has a queue row must not get a second one, in any status.
assert.equal(duplicateQueueRefusal([]), null, "a request with no queue row is queueable");
for (const status of ["queued", "processing", "partial", "published", "failed"]) {
  const refusal = duplicateQueueRefusal([{ id: "row-1", status }]);
  assert.match(String(refusal), /already has a queue row/, `a ${status} row refuses a second one`);
  assert.match(String(refusal), new RegExp(status), "the refusal names the status it found");
}
assert.match(
  String(duplicateQueueRefusal([{ id: "row-1", status: "published" }, { id: "row-2", status: "queued" }])),
  /and 1 more/,
  "the refusal says how many other rows exist rather than implying there is only one",
);
assert.match(
  String(duplicateQueueRefusal([{ id: "row-1", status: null }])),
  /status unknown/,
  "a row with no status still refuses, and says so instead of printing null",
);

console.log("video queue backfill policy: the slot a film belongs in is enforced, and a film already queued is refused");
