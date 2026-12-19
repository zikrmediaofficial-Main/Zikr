/**
 * The media gate's two numbers, from the frames the QA already samples.
 *
 * The gate refuses a film whose first frame is too dark or that measures as a still. Until these
 * numbers were recorded, it refused every film for not having them: a measurement that is missing and a
 * measurement that failed are different facts, and the gate has to be able to tell them apart.
 */
import assert from "node:assert/strict";

import {
  mediaMeasurements,
  type FrameDiversityReport,
} from "../../src/features/videos/services/video-frame-diversity";
import {
  decideFromRender,
  factsFromRenderContent,
} from "../../src/features/videos/services/video-auto-approval-wiring";

const report: Pick<FrameDiversityReport, "frameCount" | "nearDuplicateFrames"> =
  {
    frameCount: 6,
    nearDuplicateFrames: 2,
  };

const measured = mediaMeasurements(report, 3.84);
assert.equal(measured.motionShare, 0.6, "three of five adjacent pairs move");
assert.equal(
  measured.firstFrameLuma,
  3.8,
  "the luma is rounded to one decimal"
);

const dark = mediaMeasurements({ frameCount: 6, nearDuplicateFrames: 0 }, 0);
assert.equal(
  dark.firstFrameLuma,
  0,
  "a black first frame is measured as 0, not dropped"
);

const unreadable = mediaMeasurements(report, null);
assert.equal(
  "firstFrameLuma" in unreadable,
  false,
  "a frame that could not be read is absent, not zero"
);
assert.equal(unreadable.motionShare, 0.6, "the motion is still measured");

const oneSample = mediaMeasurements(
  { frameCount: 1, nearDuplicateFrames: 0 },
  40
);
assert.equal(
  "motionShare" in oneSample,
  false,
  "one sample has no adjacent pair, so there is no motion to report"
);

const still = mediaMeasurements({ frameCount: 6, nearDuplicateFrames: 5 }, 40);
assert.equal(still.motionShare, 0);

// The gate reads what the render wrote, and nothing else.
const facts = factsFromRenderContent({
  title: "سورة العصر",
  description: "سورة العصر",
  content: {
    sourceLabel: "Tanzil",
    reciterSource: "aqib-azeez-cc0",
    audioUrl: "bundled-quran://surah/103",
    autoApprovalVerseCheck: { state: "match", detail: "3 of 3 ayahs matched" },
    videoTechnicalQa: { measurements: measured },
  },
  renderDurationMs: 28_000,
});
assert.equal(facts.media.firstFrameLuma, 3.8);
assert.equal(facts.media.motionShare, 0.6);

const refused = decideFromRender(facts);
assert.equal(refused.approved, false);
assert.equal(
  !refused.approved && refused.gate,
  "media",
  "3.8 luma is the dark poster the floor was set for"
);
assert.match(
  !refused.approved ? refused.reason : "",
  /first frame luminance 3\.8/
);

const withoutMeasurements = factsFromRenderContent({
  title: "سورة العصر",
  description: "سورة العصر",
  content: {
    sourceLabel: "Tanzil",
    reciterSource: "aqib-azeez-cc0",
    audioUrl: "bundled-quran://surah/103",
    autoApprovalVerseCheck: { state: "match", detail: "3 of 3 ayahs matched" },
    videoTechnicalQa: { report: { frameCount: 6 } },
  },
  renderDurationMs: 28_000,
});
const gap = decideFromRender(withoutMeasurements);
assert.equal(gap.approved, false);
assert.match(
  !gap.approved ? gap.reason : "",
  /not measured at render completion/,
  "a render with no measurement is refused as unmeasured, not as black"
);

console.log(
  "video-media-measurements: the frame at 0s and the share that moves are recorded, a gap stays a gap, and the gate reads them"
);
