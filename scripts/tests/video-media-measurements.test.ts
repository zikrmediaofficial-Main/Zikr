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
    videoTechnicalQa: { media: { durationSeconds: 28 }, measurements: measured },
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
    videoTechnicalQa: { media: { durationSeconds: 28 }, report: { frameCount: 6 } },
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

// The film's length is the duration the file reports about itself, not the wall clock the render took.
// Row 57c0230e is the shape this came from: 113.8s of render time for a film whose QA reports 35.3s.
const slowRender = factsFromRenderContent({
  title: "قبل أن تنشر",
  description: "قبل أن تنشر عبارة منسوبة إلى حديث أو آية، اسأل عن مصدرها.",
  content: {
    sourceLabel: "محتوى تحريري أصلي من منصة ذِكر",
    reciterSource: "aqib-azeez-cc0",
    audioUrl: "bundled-quran://surah/103",
    autoApprovalVerseCheck: { state: "match", detail: "no verse is claimed" },
    videoTechnicalQa: {
      media: { durationSeconds: 35.3 },
      measurements: { firstFrameLuma: 24.4, motionShare: 1 },
    },
  },
  renderDurationMs: 113_793,
});
assert.equal(slowRender.media.seconds, 35.3, "the QA duration is the film's length");
// The QA duration is the film's length, and since the owner's ruling of 2027-01-01 that length is not a
// refusal: the film publishes at 35.3s, and what the record keeps is the measurement, not the render clock.
const slowDecision = decideFromRender(slowRender);
assert.equal(slowDecision.approved, true, "a 35.3-second film publishes at its own length");
const slowGate = slowDecision.record.gates.find((gate) => gate.id === "media");
assert.match(slowGate?.measured ?? "", /^35\.3s/, "and the record says the film is 35.3 seconds");
assert.doesNotMatch(slowGate?.measured ?? "", /113\.8/, "the render's wall clock is not the film's length");

// And the same film inside the band passes, however long its render took.
const inBand = factsFromRenderContent({
  title: "قبل أن تنشر",
  description: "قبل أن تنشر عبارة منسوبة إلى حديث أو آية، اسأل عن مصدرها.",
  content: {
    sourceLabel: "محتوى تحريري أصلي من منصة ذِكر",
    reciterSource: "aqib-azeez-cc0",
    audioUrl: "bundled-quran://surah/103",
    autoApprovalVerseCheck: { state: "match", detail: "no verse is claimed" },
    videoTechnicalQa: {
      media: { durationSeconds: 28 },
      measurements: { firstFrameLuma: 41, motionShare: 0.85 },
    },
  },
  renderDurationMs: 113_793,
});
assert.equal(decideFromRender(inBand).approved, true);

// A row that reports no duration is refused as unmeasured. It does not fall back to the render clock:
// "we did not measure the film" and "the film is 28.0s" are different facts, and only one of them is true.
const noDuration = factsFromRenderContent({
  title: "قبل أن تنشر",
  description: "قبل أن تنشر عبارة منسوبة إلى حديث أو آية، اسأل عن مصدرها.",
  content: {
    sourceLabel: "محتوى تحريري أصلي من منصة ذِكر",
    reciterSource: "aqib-azeez-cc0",
    audioUrl: "bundled-quran://surah/103",
    autoApprovalVerseCheck: { state: "match", detail: "no verse is claimed" },
    videoTechnicalQa: { measurements: { firstFrameLuma: 41, motionShare: 0.85 } },
  },
  renderDurationMs: 28_000,
});
assert.equal(noDuration.media.seconds, null, "no reported duration is null, not the render clock");
const noDurationRefusal = decideFromRender(noDuration);
assert.equal(!noDurationRefusal.approved && noDurationRefusal.gate, "media");
assert.match(!noDurationRefusal.approved ? noDurationRefusal.reason : "", /duration not measured/);
assert.doesNotMatch(!noDurationRefusal.approved ? noDurationRefusal.reason : "", /28\.0s long/);

console.log(
  "video-media-measurements: the frame at 0s and the share that moves are recorded, a gap stays a gap, and the gate reads them"
);