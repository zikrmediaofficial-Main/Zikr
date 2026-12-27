import assert from "node:assert/strict";
import { buildVideoContentPublicationRecord, VIDEO_CONTENT_PUBLICATION_ACTOR, VIDEO_CONTENT_PUBLICATION_POLICY_VERSION } from "../../src/features/social/services/video-content-publication-policy";

const item = {
  id: "queue-1",
  content_type: "other_video",
  content_id: "request-1",
  video_url: "https://media.example.test/master.mp4",
  metadata: { target_platforms: ["facebook_reels"] },
};
const request = {
  status: "completed",
  category: "other",
  video_url: "https://media.example.test/old-master.mp4",
  source_hash: "source-hash",
  content_hash: "content-hash",
  template_version: "template-v1",
  content: {
    audience: "general",
    qualityReview: {
      mode: "automated",
      reviewerId: "system:zikr-video-factory",
      reviewedAt: "2026-12-20T11:39:11.560Z",
      sourceVerified: false,
      audioReviewed: true,
      visualsReviewed: false,
      captionsReviewed: true,
      rightsReviewed: false,
    },
    automatedVideoQa: {
      status: "blocked",
      engine: "zikr_video_factory",
      engineVersion: "2026-11-07-auto-qa-v1",
      reviewedAt: "2026-12-20T11:39:11.560Z",
      missingChecks: ["sourceVerified", "visualsReviewed", "rightsReviewed"],
      checks: {
        sourceVerified: false,
        audioReviewed: true,
        visualsReviewed: false,
        captionsReviewed: true,
        rightsReviewed: false,
      },
    },
    mediaStorage: { bytes: 47_350_272, sha256: "a".repeat(64) },
  },
};

const record = buildVideoContentPublicationRecord({
  item,
  request,
  decidedAt: "2026-12-27T10:16:00.000Z",
  observedMasterSha256: "b".repeat(64),
  observedMasterBytes: 47_350_272,
});

assert.equal(record.policyVersion, VIDEO_CONTENT_PUBLICATION_POLICY_VERSION);
assert.equal(record.decision, "publish_without_content_gate");
assert.equal(record.decidedBy, VIDEO_CONTENT_PUBLICATION_ACTOR);
assert.equal(record.decidedAt, "2026-12-27T10:16:00.000Z");
assert.equal(record.requestUrlMatchesQueue, false);
assert.equal(record.recordedMasterSha256, "a".repeat(64));
assert.equal(record.observedMasterSha256, "b".repeat(64));
assert.equal(record.observedMasterBytes, 47_350_272);
assert.deepEqual(record.warnings, [
  { gate: "master_identity", result: "queue_request_url_mismatch" },
  {
    gate: "automated_video_qa",
    result: "blocked",
    missingChecks: ["sourceVerified", "visualsReviewed", "rightsReviewed"],
    visualFailures: [],
  },
  { gate: "sourceVerified", result: "attested_fail" },
  { gate: "visualsReviewed", result: "attested_fail" },
  { gate: "rightsReviewed", result: "attested_fail" },
  { gate: "master_sha256", result: "render_record_mismatch" },
]);
const checks = (record.qa as { checks: Array<{ check: string; result: string }> }).checks;
assert.equal(checks.find((check) => check.check === "audioReviewed")?.result, "attested_pass");
assert.equal(checks.find((check) => check.check === "captionsReviewed")?.result, "attested_pass");
assert.equal((record.qualityReview as { reviewerId: string }).reviewerId, "system:zikr-video-factory");

console.log("video-content-publication-policy: content QA is recorded as warnings without changing the publication decision");
