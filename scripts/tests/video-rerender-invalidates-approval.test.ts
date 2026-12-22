import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  inspectVideoQueueItemApproval,
  invalidateApprovalForReplacedMaster,
} from "../../src/features/videos/services/video-publish-approval";

// The shape of the 2026-12-14 miss: render, review, approve, then re-render with a different file. Before this
// guard the row stayed "reviewed" while the file under it changed, so the publish gate refused a file nobody
// had reviewed and the row looked approved to anyone reading the record.

const FILE_A = "https://cdn.example/auto-abc-ad2b4f8c5fc9d449.mp4";
const FILE_B = "https://cdn.example/auto-abc-2c8423ada73f27ae.mp4";
const ALL_CHECKS = {
  mode: "automated",
  engine: "zikr_video_factory",
  reviewedAt: "2026-12-13T11:25:13.026Z",
  sourceVerified: true,
  audioReviewed: true,
  visualsReviewed: true,
  captionsReviewed: true,
  rightsReviewed: true,
};

const reviewed = {
  status: "completed",
  category: "quran",
  video_url: FILE_A,
  source_hash: "source-1",
  content_hash: "content-1",
  template_version: "v1",
  content: { approvalStatus: "approved", audience: "general", qualityReview: ALL_CHECKS },
};

// Before: the queue row and the request name the same file, and the review covers it.
const before = inspectVideoQueueItemApproval({
  contentType: "quran_video",
  contentId: "0abf9e54",
  queuedVideoUrl: FILE_A,
  request: reviewed as never,
});
assert.equal(before.missingChecks.length, 0, "a reviewed file that is still the queued file has no missing checks");

// The re-render swaps the master. The approval record must not survive it.
const invalidated = invalidateApprovalForReplacedMaster({
  content: reviewed.content,
  previousVideoUrl: FILE_A,
  nextVideoUrl: FILE_B,
  invalidatedAt: "2026-12-14T00:09:04.159Z",
});
assert.equal(invalidated?.qualityReview, null, "the review of the old file does not carry over");
assert.equal(invalidated?.approvalStatus, "invalidated");
assert.equal(invalidated?.approvalInvalidatedMasterUrl, FILE_B, "the record names the file that replaced it");
assert.match(String(invalidated?.approvalInvalidatedReason), /استُبدل/);

// After: a queue row pointing at the new file has nothing to approve, and neither does one still pointing at
// the old one - the first is unreviewed and the second no longer matches the master.
const afterNew = inspectVideoQueueItemApproval({
  contentType: "quran_video",
  contentId: "0abf9e54",
  queuedVideoUrl: FILE_B,
  request: { ...reviewed, video_url: FILE_B, content: invalidated } as never,
});
assert.equal(afterNew.approved, false, "the new file is not approved until somebody reviews it");
assert.equal(afterNew.missingChecks.length, 5, "and every check is missing again, because the review is gone");

const afterOld = inspectVideoQueueItemApproval({
  contentType: "quran_video",
  contentId: "0abf9e54",
  queuedVideoUrl: FILE_A,
  request: { ...reviewed, video_url: FILE_B, content: invalidated } as never,
});
assert.equal(afterOld.approved, false, "the old file is not approved either");

// The same file twice is not a replacement: a retry that produces the identical URL keeps its review.
const same = invalidateApprovalForReplacedMaster({
  content: reviewed.content,
  previousVideoUrl: FILE_A,
  nextVideoUrl: FILE_A,
  invalidatedAt: "2026-12-14T00:09:04.159Z",
});
assert.equal(same?.qualityReview, ALL_CHECKS, "an unchanged master keeps its review");

// A first render has no previous master and nothing to invalidate.
const first = invalidateApprovalForReplacedMaster({
  content: reviewed.content,
  previousVideoUrl: null,
  nextVideoUrl: FILE_B,
  invalidatedAt: "2026-12-14T00:09:04.159Z",
});
assert.equal(first?.qualityReview, ALL_CHECKS, "a first render inherits nothing and loses nothing");

// The admin-retry shape: the reviewed file is withdrawn before any replacement exists. The row comes out
// unreviewed and keeps the previous master and previous review as evidence of what was thrown away.
const adminRetry = invalidateApprovalForReplacedMaster({
  content: reviewed.content,
  previousVideoUrl: FILE_A,
  nextVideoUrl: null,
  invalidatedAt: "2026-12-14T05:30:00.000Z",
});
assert.equal(adminRetry?.qualityReview, null, "an admin retry withdraws the review of the file on the row");
assert.equal(adminRetry?.approvalStatus, "invalidated");
assert.equal(adminRetry?.approvalInvalidatedPreviousMasterUrl, FILE_A, "the file whose review was withdrawn is recorded");
assert.equal(adminRetry?.approvalInvalidatedMasterUrl, null, "and there is no replacement to name yet");
assert.deepEqual(
  adminRetry?.approvalInvalidatedPreviousReview,
  ALL_CHECKS,
  "the review itself is kept as evidence rather than overwritten",
);

// The retry route keeps the status string the admin list and the delete route filter on.
const retryPath = stripComments(readFileSync("src/features/videos/services/video-automation.ts", "utf8"));
assert.match(
  retryPath,
  /invalidateApprovalForReplacedMaster\(\{[\s\S]{0,400}approvalStatus: 'awaiting_human_review'/,
  "the retry path records the invalidation and still lands on awaiting_human_review",
);

console.log("video re-render: a replaced master invalidates the review, and the row is no longer eligible.");
