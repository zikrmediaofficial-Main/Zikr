/**
 * The row classifier and the publish gate must reach the same verdict about the same film.
 *
 * On 2026-12-22 row `346b9e99` was passed over as `video_not_approved` and then written down as
 * "blocked, not held: its review is not_recorded". The publish gate was reading the generation
 * request, where `approvalStatus` was `qa_failed`; the row classifier was reading the queue row's
 * own metadata copy, which carried no approvalStatus at all. Both were right about their own input
 * and the row was stuck: no ceiling fix could reach it, because the re-judgement needs a verdict and
 * the classifier could not see one.
 *
 * The fix is one source, not two copies: the drain already knows the row's `content_id`, so it reads
 * the request the gate reads. These fixtures hold the two predicates to that - the same film, judged
 * by both, and the answers must match. The last case is the old behaviour kept deliberately: with no
 * request to read, the row's own copy answers, and the record says so.
 */
import assert from "node:assert/strict";

import {
  classifyVideoApprovalOnRow,
  socialClaimRejectionState,
  buildSocialClaimRejectionRecord,
} from "../../src/features/social/services/social-claim-rejection-record";
import { isVideoQueueItemApprovedForPublishing } from "../../src/features/videos/services/video-publish-approval";
import { renderEnvelopeSeconds } from "../../src/features/videos/services/duration-ceilings";

const VIDEO_URL = "https://res.cloudinary.com/zikr/video/upload/v1/films/346b9e99.mp4";

/** The generation request behind the row: the record the publish gate reads. */
function requestWith(content: Record<string, unknown>) {
  return {
    status: "completed",
    video_url: VIDEO_URL,
    category: "other",
    source_hash: "source-hash",
    content_hash: "content-hash",
    template_version: "template-v1",
    content: { audience: "general", ...content },
  };
}

function gateSaysApproved(request: ReturnType<typeof requestWith>): boolean {
  return isVideoQueueItemApprovedForPublishing({
    contentType: "video",
    contentId: "346b9e99",
    queuedVideoUrl: VIDEO_URL,
    request: request as never,
  });
}

/** The row classifier, told what the gate is told. */
function rowSays(requestContent: unknown, metadata: unknown = {}) {
  const approval = classifyVideoApprovalOnRow(metadata, requestContent);
  return {
    state: approval.state,
    rejection: socialClaimRejectionState("video_not_approved", metadata, requestContent),
  };
}

/** The rule these fixtures hold both predicates to: the gate publishes exactly when the row is not blocked. */
function agrees(gateApproved: boolean, rejection: string | null): boolean {
  return gateApproved === (rejection !== "blocked");
}

// --- 1. tonight's row: refused for length, under a ceiling that has since moved ---------------
// The film is 90.51s; the verdict recorded a 60s ceiling; the layl ceiling is 180 now.

const laylContent = {
  approvalStatus: "qa_failed",
  workflow: "layl-program",
  programId: "dakitayn-ma3-layl",
  render: { durationSeconds: 90.51 },
  automatedVideoQa: {
    visualFailures: ["durationWithinReviewedCeiling"],
    reviewedCeilingSeconds: 60,
  },
  qualityReview: {
    sourceVerified: true,
    audioReviewed: true,
    visualsReviewed: false,
    captionsReviewed: true,
    rightsReviewed: true,
    reviewedAt: "2026-12-22T18:00:00.000Z",
  },
};
const laylRequest = requestWith(laylContent);

assert.equal(gateSaysApproved(laylRequest), true, "the gate re-judges the duration and approves the film");
const laylRow = rowSays(laylContent);
assert.equal(laylRow.state, "refused", "the row sees the verdict it was missing");
assert.equal(laylRow.rejection, "clearable", "and calls it clearable rather than blocked");
assert.ok(
  agrees(gateSaysApproved(laylRequest), laylRow.rejection),
  "the row and the gate agree that this film can publish",
);

// --- 2. a verdict that failed something else: both refuse -----------------------------------

const otherFailure = {
  ...laylContent,
  automatedVideoQa: { visualFailures: ["visualThemeReviewed"], reviewedCeilingSeconds: 180 },
};
const otherRequest = requestWith(otherFailure);
assert.equal(gateSaysApproved(otherRequest), false, "the gate refuses a verdict that failed something else");
assert.equal(rowSays(otherFailure).rejection, "blocked", "and the row calls it blocked");
assert.ok(agrees(gateSaysApproved(otherRequest), rowSays(otherFailure).rejection), "and the two agree");

// --- 3. a film longer than the ceiling in force: both refuse ---------------------------------

// One second past the ceiling in force, whatever that is: the fixture used to name 200 against a
// 180-second ceiling, and the ceiling moved, so the case stopped being a case.
const pastTheCeiling = renderEnvelopeSeconds("layl") + 1;
const tooLong = {
  ...laylContent,
  render: { durationSeconds: pastTheCeiling },
  automatedVideoQa: { visualFailures: ["durationWithinReviewedCeiling"], reviewedCeilingSeconds: 60 },
};
const tooLongRequest = requestWith(tooLong);
assert.equal(
  gateSaysApproved(tooLongRequest),
  false,
  `${pastTheCeiling}s is still past the ${renderEnvelopeSeconds("layl")}s layl ceiling`,
);
assert.equal(rowSays(tooLong).rejection, "blocked", "and the row agrees");
assert.ok(agrees(gateSaysApproved(tooLongRequest), rowSays(tooLong).rejection), "and the two agree");

// --- 4. a film waiting on a person: the row is quiet, the gate refuses ------------------------

const waiting = { ...laylContent, approvalStatus: "awaiting_human_review" };
const waitingRequest = requestWith(waiting);
assert.equal(gateSaysApproved(waitingRequest), false, "an unapproved film does not publish");
assert.equal(rowSays(waiting).rejection, "held", "and the row says it is waiting, not blocked");

// --- 5. the fallback: no request to read, so the row's own copy answers, and says so ---------

const rowCopy = {
  approvalStatus: "qa_failed",
  workflow: "layl-program",
  programId: "dakitayn-ma3-layl",
  render: { durationSeconds: 90.51 },
  automatedVideoQa: { visualFailures: ["durationWithinReviewedCeiling"], reviewedCeilingSeconds: 60 },
  status: "queued",
  updated_at: "2026-12-22T18:00:00.000Z",
};
assert.equal(rowSays(undefined, rowCopy).rejection, "clearable", "a row that carries the facts is still read correctly");

const withoutRequest = buildSocialClaimRejectionRecord({
  id: "346b9e99",
  reason: "video_not_approved",
  status: "queued",
  updatedAt: "2026-12-22T18:00:00.000Z",
  metadata: rowCopy,
  at: "2026-12-22T21:30:00.000Z",
});
assert.equal(
  (withoutRequest?.body.metadata as Record<string, unknown>).claimRejectedFactsSource,
  "row",
  "a verdict read from the row's copy says so on the row",
);

const withRequest = buildSocialClaimRejectionRecord({
  id: "346b9e99",
  reason: "video_not_approved",
  status: "queued",
  updatedAt: "2026-12-22T18:00:00.000Z",
  metadata: {},
  requestContent: laylContent,
  at: "2026-12-22T21:30:00.000Z",
});
assert.equal(
  (withRequest?.body.metadata as Record<string, unknown>).claimRejectedFactsSource,
  "request",
  "and a verdict read from the request says that instead",
);

// The disagreement this file exists to stop: the same row, read only from its own empty metadata,
// is "not_recorded" - which is what made it look unfixable on the night.
assert.equal(classifyVideoApprovalOnRow({}).state, "not_recorded");
assert.equal(
  classifyVideoApprovalOnRow({}, laylContent).state,
  "refused",
  "and the same row, read from the request, is the refused verdict the gate was acting on",
);

console.log("social row and publish gate: one film, one source, the same verdict");
