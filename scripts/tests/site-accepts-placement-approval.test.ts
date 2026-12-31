import assert from "node:assert/strict";

import {
  hasPlacementApproval,
  hasCompleteVideoApprovalRecord,
  invalidateApprovalForReplacedMaster,
} from "../../src/features/videos/services/video-publish-approval";

// The owner's decision, 2026-12-31: «الاتنين نفس الموافقه» - a channel approval and a site approval are the
// same approval. Four films are live on YouTube and Facebook and have no site page because the site gate
// wanted a six-part qualityReview that a manual placement never performs. The fix is a second route to the
// same predicate, and these cases pin what that route may and may not claim.

const placedFilm = {
  workflow: "prophets",
  filmSha256: "9f2c1d7e4b6a8c0d3e5f70819a2b4c6d8e0f1a3b5c7d9e1f3a5b7c9d1e3f5a7b",
  templateVersion: "manual-episode-v1",
  longForm: true,
  approvedBy: "محمد عبد القادر",
  approvedAt: "2026-12-31T09:12:00.000Z",
  textAr: "نص",
};

// 1. A placed film with a named approval satisfies the predicate.
assert.equal(hasPlacementApproval(placedFilm), true);
assert.equal(hasCompleteVideoApprovalRecord(placedFilm), true, "a placement approval is an approval the site gate recognises");

// 2. A film with no approval of either kind still fails - the gate did not get weaker.
assert.equal(hasCompleteVideoApprovalRecord({ workflow: "prophets", filmSha256: placedFilm.filmSha256, textAr: "نص" }), false);
assert.equal(hasCompleteVideoApprovalRecord({}), false);
assert.equal(hasCompleteVideoApprovalRecord(null), false);

// 3. What does NOT count as a placement approval.
assert.equal(hasPlacementApproval({ ...placedFilm, approvedBy: "" }), false, "no approver, no approval");
assert.equal(hasPlacementApproval({ ...placedFilm, approvedBy: "   " }), false);
assert.equal(hasPlacementApproval({ ...placedFilm, approvedBy: "system:zikr-video-factory" }), false, "a system reviewer is not a person");
assert.equal(hasPlacementApproval({ ...placedFilm, approvedBy: "auto" }), false);
assert.equal(hasPlacementApproval({ ...placedFilm, approvedAt: "not a date" }), false, "an approval with no time is not an approval");
assert.equal(hasPlacementApproval({ ...placedFilm, approvedAt: undefined }), false);
assert.equal(
  hasPlacementApproval({ ...placedFilm, filmSha256: undefined }),
  false,
  "an approval that does not name the file it approved approves nothing",
);

// 4. Replacing the master takes the placement approval with it. Before this, invalidateApprovalForReplacedMaster
//    returned early for a placement row - it looked for qualityReview or approvalStatus and a placement has
//    neither - so a replaced film would have kept a named approval of a file nobody can watch.
const invalidated = invalidateApprovalForReplacedMaster({
  content: placedFilm,
  previousVideoUrl: "https://example.com/old.mp4",
  nextVideoUrl: "https://example.com/new.mp4",
  invalidatedAt: "2026-12-31T22:00:00.000Z",
}) as Record<string, unknown>;
assert.equal(invalidated.approvalStatus, "invalidated");
assert.equal(invalidated.approvedBy, null, "the named approval goes with the file it described");
assert.equal(invalidated.approvedAt, null);
assert.equal(invalidated.approvalInvalidatedPreviousMasterUrl, "https://example.com/old.mp4");
assert.equal(hasCompleteVideoApprovalRecord(invalidated), false, "an invalidated placement approval does not publish");

// 5. An unchanged master invalidates nothing.
const untouched = invalidateApprovalForReplacedMaster({
  content: placedFilm,
  previousVideoUrl: "https://example.com/same.mp4",
  nextVideoUrl: "https://example.com/same.mp4",
  invalidatedAt: "2026-12-31T22:00:00.000Z",
}) as Record<string, unknown>;
assert.equal(untouched.approvedBy, placedFilm.approvedBy, "the same file is the same approval");

console.log("site gate: a placement's named approval is an approval, and it goes with the file it approved");
