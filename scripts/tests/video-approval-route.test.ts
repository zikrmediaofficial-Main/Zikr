import assert from "node:assert/strict";

import { inspectVideoQueueItemApproval } from "../../src/features/videos/services/video-publish-approval";

// The owner's decision of 2026-12-31 («الاتنين نفس الموافقه»): a channel approval and a site approval
// are the same approval. A film placed by hand never went through the render worker, so demanding a
// render-QA record from it is a check that describes the case its author had in mind rather than the
// case in front of it - and it is why بدر, a handmade film whose master resolves, could not publish.
//
// What this fixes is not the predicate (that was already right) but the silence: the gate now says
// which route it accepted, so nobody has to infer whether a page went out on a review or on a
// placement. What it must never do is accept either route where neither exists.

const MASTER = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797704137/zikr/episodes/badr-episode-v3-peak.mp4";
const FILM_SHA = "cc45aa2bbce8b77dba21676387fb0c9da59807dc81d8e9cd36caf32e55e2308e";

function request(content: Record<string, unknown>) {
  return {
    status: "completed",
    category: "other",
    video_url: MASTER,
    source_hash: "a".repeat(64),
    content_hash: "b".repeat(64),
    template_version: "manual-episode-v1",
    content,
  };
}

const handPlaced = {
  placement: "manual",
  audience: "general",
  filmSha256: FILM_SHA,
  approvedBy: "owner",
  approvedAt: "2026-12-30T10:00:00.000Z",
  templateVersion: "manual-episode-v1",
};

// 1. A hand-placed film with a placement approval and its identity values passes, and the gate names
//    the placement route rather than leaving a reader to guess which one it used.
const placed = inspectVideoQueueItemApproval({
  contentType: "video",
  contentId: "7d877d47-c03f-47f3-9d84-6d6f075c3ef8",
  queuedVideoUrl: MASTER,
  request: request(handPlaced),
});
assert.equal(placed.approved, true, "a placed film with a named approval and its identity must publish");
assert.equal(placed.approvalRoute, "placement", "and the gate must say it accepted the placement route");
assert.equal(placed.approvalStatus, null, "without inventing an approvalStatus nobody wrote");
assert.deepEqual(placed.missingChecks, [], "and without claiming a review checklist was filled in");

// 2. A rendered film with no QA record still fails: the new rule is about hand-placed films, not a
//    general relaxation. This one carries no placement approval, so no route exists for it.
const renderedNoQa = inspectVideoQueueItemApproval({
  contentType: "video",
  contentId: "11111111-1111-4111-8111-111111111111",
  queuedVideoUrl: MASTER,
  request: request({ audience: "general", templateVersion: "renderer-2026-12" }),
});
assert.equal(renderedNoQa.approved, false, "a rendered film with no QA record is still refused");
assert.match(String(renderedNoQa.reason), /فحص الجودة الآلي/, "and the refusal still names the automated QA");
assert.equal(renderedNoQa.approvalRoute ?? null, null);

// 3. A hand-placed film with no placement approval still fails. Handmade is not an approval.
const handPlacedNoApproval = inspectVideoQueueItemApproval({
  contentType: "video",
  contentId: "22222222-2222-4222-8222-222222222222",
  queuedVideoUrl: MASTER,
  request: request({ placement: "manual", audience: "general", filmSha256: FILM_SHA, templateVersion: "manual-episode-v1" }),
});
assert.equal(handPlacedNoApproval.approved, false, "a handmade film nobody approved is still refused");
assert.equal(handPlacedNoApproval.approvalRoute ?? null, null);

// A review that did happen still says so, so the two routes are distinguishable in both directions.
const reviewed = inspectVideoQueueItemApproval({
  contentType: "video",
  contentId: "33333333-3333-4333-8333-333333333333",
  queuedVideoUrl: MASTER,
  request: request({
    audience: "general",
    templateVersion: "renderer-2026-12",
    approvalStatus: "approved",
    approvalReviewerId: "reviewer",
    approvalReviewedAt: "2026-12-30T10:00:00.000Z",
    qualityReview: {
      reviewedAt: "2026-12-30T10:00:00.000Z",
      sourceVerified: true,
      audioReviewed: true,
      visualsReviewed: true,
      captionsReviewed: true,
      rightsReviewed: true,
      kidsSafetyReviewed: true,
    },
  }),
});
assert.equal(reviewed.approved, true);
assert.equal(reviewed.approvalRoute, "review", "a reviewed film names the review route, not the placement one");

console.log("video-approval-route: ok (the gate names the route it accepted, and neither route exists where no approval does)");
