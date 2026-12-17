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
