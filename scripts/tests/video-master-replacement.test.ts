import assert from "node:assert/strict";
import { buildMasterReplacementPatch } from "../../src/features/videos/services/video-publish-approval";

// The admin's asset replacement, which is the second path allowed to withdraw a review. A person saying
// "this file is not the one that was reviewed" must leave the row unreviewed, keep what it replaces as
// evidence, and record why - a replacement nobody can explain later looks exactly like a mistake.

const FILE_A = "https://res.cloudinary.com/dcuveyab9/video/upload/v1/auto-abc-a.mp4";
const FILE_B = "https://res.cloudinary.com/dcuveyab9/video/upload/v2/auto-abc-b.mp4";
const REVIEW = {
  sourceVerified: true,
  audioReviewed: true,
  visualsReviewed: true,
  captionsReviewed: true,
  rightsReviewed: true,
  reviewedAt: "2026-12-13T11:25:13.026Z",
  mode: "automated",
};
const approved = { approvalStatus: "approved", qualityReview: REVIEW };

const replaced = buildMasterReplacementPatch({
  content: approved,
  previousVideoUrl: FILE_A,
  nextVideoUrl: FILE_B,
  reason: "النسخة السابقة فيها علامات تشكيل منفصلة عن حروفها",
  replacedAt: "2026-12-14T08:40:00.000Z",
});
assert.ok(replaced, "a real replacement produces a patch");
assert.equal(replaced?.videoUrl, FILE_B, "the row points at the asset the admin chose");
assert.equal(replaced?.content.approvalStatus, "invalidated", "the approval does not survive the swap");
assert.equal(replaced?.content.qualityReview, null, "and neither does the review of the old file");
assert.equal(replaced?.content.approvalInvalidatedPreviousMasterUrl, FILE_A, "the file that was replaced is recorded");
assert.equal(replaced?.content.approvalInvalidatedMasterUrl, FILE_B);
assert.deepEqual(replaced?.content.approvalInvalidatedPreviousReview, REVIEW, "the old review is kept as evidence");
assert.equal(replaced?.content.approvalReplacedByAdminReason, "النسخة السابقة فيها علامات تشكيل منفصلة عن حروفها");
assert.equal(replaced?.content.approvalReplacedByAdminAt, "2026-12-14T08:40:00.000Z");

// Refusals: no asset, no reason, the same asset, a bad timestamp. Each returns null so the route answers 422
// rather than writing a row that looks like a considered decision.
assert.equal(buildMasterReplacementPatch({ content: approved, previousVideoUrl: FILE_A, nextVideoUrl: FILE_A, reason: "سبب", replacedAt: "2026-12-14T08:40:00.000Z" }), null, "the same file is not a replacement");
assert.equal(buildMasterReplacementPatch({ content: approved, previousVideoUrl: FILE_A, nextVideoUrl: "", reason: "سبب", replacedAt: "2026-12-14T08:40:00.000Z" }), null, "an empty asset is refused");
assert.equal(buildMasterReplacementPatch({ content: approved, previousVideoUrl: FILE_A, nextVideoUrl: FILE_B, reason: "  ", replacedAt: "2026-12-14T08:40:00.000Z" }), null, "a replacement with no reason is refused");
assert.equal(buildMasterReplacementPatch({ content: approved, previousVideoUrl: FILE_A, nextVideoUrl: FILE_B, reason: "سبب", replacedAt: "not-a-date" }), null, "an invalid timestamp is refused");

// A row with no master yet: still invalidated, and the previous side is simply empty.
const firstMaster = buildMasterReplacementPatch({ content: approved, previousVideoUrl: null, nextVideoUrl: FILE_B, reason: "لا يوجد ملف سابق", replacedAt: "2026-12-14T08:40:00.000Z" });
assert.equal(firstMaster?.content.approvalStatus, "invalidated", "a row with no previous master still comes out unreviewed");

console.log("video master replacement: the review is withdrawn, recorded, and explained");
