import assert from "node:assert/strict";
import { describeApprovalState } from "../../src/features/admin/video-detail/approval-state";

// The page said "nothing in this row prevents publishing" in green while reading only the source-review
// rule and never the approval. These are the five answers it has to be able to give instead, exercised with
// the shapes the database actually holds - including the one after an admin retry, which is the case that
// made the old card lie.

const MASTER = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797160756/auto-abc.mp4";

const ALL_FIVE = {
  sourceVerified: true,
  audioReviewed: true,
  visualsReviewed: true,
  captionsReviewed: true,
  rightsReviewed: true,
  reviewedAt: "2026-12-13T11:25:13.026Z",
  mode: "automated",
};

const completed = (content: Record<string, unknown>, videoUrl: string | null = MASTER) => ({
  status: "completed",
  video_url: videoUrl,
  content,
});

// 1. Reviewed and clear.
const reviewed = describeApprovalState({
  readError: null,
  request: completed({ approvalStatus: "approved", qualityReview: ALL_FIVE }),
});
assert.equal(reviewed.state, "reviewed", "a completed file with all five checks is reviewed");
assert.equal(reviewed.state === "reviewed" ? reviewed.reviewerKind : null, "automated");
assert.equal(reviewed.state === "reviewed" ? reviewed.reviewedAt : null, ALL_FIVE.reviewedAt);

// A human review is named as one.
const human = describeApprovalState({
  readError: null,
  request: completed({ approvalStatus: "approved", qualityReview: { ...ALL_FIVE, mode: "human" } }),
});
assert.equal(human.state === "reviewed" ? human.reviewerKind : null, "human");

// 2. The status says approved and the checklist does not. The checklist is the evidence.
const statusOnly = describeApprovalState({
  readError: null,
  request: completed({
    approvalStatus: "approved",
    qualityReview: { ...ALL_FIVE, rightsReviewed: false, visualsReviewed: false },
  }),
});
assert.equal(statusOnly.state, "refused", "an approved status with a short checklist is refused, not clear");
assert.equal(statusOnly.state === "refused" ? statusOnly.missingChecksAr.length : 0, 2);
assert.ok(
  statusOnly.state === "refused" && statusOnly.missingChecksAr.some((label) => label.includes("الحقوق")),
  "the missing checks are named so the reader knows what to do",
);

// 3. Waiting for a review - the admin-retry shape, and the one the old page called clear.
const afterRetry = describeApprovalState({
  readError: null,
  request: completed({ approvalStatus: "awaiting_human_review", qualityReview: null }, null),
});
assert.equal(afterRetry.state, "waiting", "a retried row is waiting for a review, never clear");

const stillRendering = describeApprovalState({
  readError: null,
  request: { status: "processing", video_url: null, content: { approvalStatus: "qa_failed" } },
});
assert.equal(stillRendering.state, "waiting", "a row mid-render has no reviewed file yet");

const invalidated = describeApprovalState({
  readError: null,
  request: completed({
    approvalStatus: "invalidated",
    qualityReview: null,
    approvalInvalidatedReason: "استُبدل ملف الفيديو بعد المراجعة، فالمراجعة السابقة تصف ملفًا آخر.",
  }),
});
assert.equal(invalidated.state, "waiting");
assert.match(
  invalidated.state === "waiting" ? invalidated.reasonAr : "",
  /استُبدل/,
  "the row's own recorded reason is what the page shows",
);

// 4. Refused by the review.
const refused = describeApprovalState({
  readError: null,
  request: completed({ approvalStatus: "qa_failed", qualityReview: { ...ALL_FIVE, visualsReviewed: false } }),
});
assert.equal(refused.state, "refused");
assert.equal(refused.state === "refused" ? refused.missingChecksAr.length : 0, 1);

// 5. Nothing recorded, and a read that failed - two different answers.
const noRequest = describeApprovalState({ readError: null, request: null });
assert.equal(noRequest.state, "not_recorded", "a video with no request has no review, and says so");

const noReview = describeApprovalState({ readError: null, request: completed({}) });
assert.equal(noReview.state, "not_recorded", "an empty content is not an approval");

const readFailed = describeApprovalState({ readError: "statement timeout", request: null });
assert.equal(readFailed.state, "unknown", "a failed read is unknown, not clear and not unreviewed");

// The one thing that must never happen: a row nobody reviewed reading as reviewed.
for (const state of [afterRetry, stillRendering, invalidated, noRequest, noReview, readFailed]) {
  assert.notEqual(state.state, "reviewed", "no unreviewed shape may read as reviewed");
}

console.log("video detail: the page tells reviewed, waiting, refused, not recorded and unknown apart.");
