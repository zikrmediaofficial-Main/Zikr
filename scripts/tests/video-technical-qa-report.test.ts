import assert from "node:assert/strict";
import {
  formatTechnicalQaRejection,
  parseTechnicalQaRejection,
  TECHNICAL_QA_REPORT_MARKER,
} from "../../src/features/videos/services/video-technical-qa-report";

// A rejected render must leave a report a reviewer can read, not only a sentence.
const message = "P08 visual diversity QA rejected the render: too many near-duplicate frames " +
  formatTechnicalQaRejection({
    stage: "frame-diversity",
    at: "2026-12-04T00:00:00.000Z",
    reasons: ["too many near-duplicate frames"],
    facts: {
      report: { meanAdjacentDifference: 0.4, nearDuplicateFrames: 9 },
      media: { width: 1080, height: 1920, audioMeanVolumeDb: -21.5 },
    },
  });

assert.ok(message.includes(TECHNICAL_QA_REPORT_MARKER));
const parsed = parseTechnicalQaRejection(message);
assert.ok(parsed, "a formatted rejection must parse back");
assert.equal(parsed.stage, "frame-diversity");
assert.equal(parsed.at, "2026-12-04T00:00:00.000Z");
assert.deepEqual(parsed.reasons, ["too many near-duplicate frames"]);
assert.equal((parsed.facts.report as Record<string, unknown>).nearDuplicateFrames, 9);
assert.equal((parsed.facts.media as Record<string, unknown>).audioMeanVolumeDb, -21.5);

// The worker stores error_details with a 2000-character slice; the report must survive it.
assert.ok(parseTechnicalQaRejection(message.slice(0, 2000)), "the report must survive the error_details slice");

// Rows with no P08 evidence keep the plain "no report" reading.
assert.equal(parseTechnicalQaRejection("Template generation failed"), null);
assert.equal(parseTechnicalQaRejection(null), null);
assert.equal(parseTechnicalQaRejection(undefined), null);
assert.equal(parseTechnicalQaRejection(TECHNICAL_QA_REPORT_MARKER + "{not json"), null);

// Oversized facts are dropped whole rather than truncated into unparseable JSON.
const oversized = formatTechnicalQaRejection({
  stage: "media-facts",
  at: "2026-12-04T00:00:00.000Z",
  reasons: ["media facts outside the accepted envelope"],
  facts: { blob: "y".repeat(4000) },
});
const oversizedParsed = parseTechnicalQaRejection(oversized);
assert.ok(oversizedParsed, "an oversized report must still parse");
assert.deepEqual(oversizedParsed.reasons, ["media facts outside the accepted envelope"]);
assert.ok(!oversized.includes("y".repeat(50)), "oversized facts are dropped, never truncated into invalid JSON");
assert.ok(oversized.length < 1000, "the persisted report stays small");

console.log("P08 rejection report contract passed.");
