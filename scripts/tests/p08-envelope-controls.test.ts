/**
 * The controls that decide whether the P08 corrections are a fix or a hole.
 *
 * A screen that was fixed and a screen that was neutered look identical from the outside until
 * something bad gets through, so this file watches the screen reject things. Three facts are
 * asserted, and each one can fail on its own:
 *
 *   1. lettering outside the caption band still fails, even though the band is excluded;
 *   2. lettering inside the band passes, because that band is our own captions and not footage;
 *   3. a long-form film passes the long-form envelope, and anything past it still fails.
 *
 * The frames are drawn here rather than downloaded, so the control runs in the gate with no
 * network and cannot quietly start measuring a different file.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  MEDIA_MAX_DURATION_SECONDS,
  MEDIA_MAX_LONG_FORM_SECONDS,
  isVideoMediaFactsValid,
  mediaDurationLimitFor,
  type VideoMediaFacts,
} from "../../src/features/videos/services/video-frame-diversity";
import { detectBurnedInText, detectCaptionsInBand, type TextArtifactFrame } from "../../src/features/videos/services/video-text-artifact-detection";
import { captionBandFromContent, envelopeForRender, renderLengthClass } from "../../src/features/videos/services/legacy-render-envelope";
import { renderProvenance, textScreenFor } from "../../src/features/videos/services/render-provenance";

const WIDTH = 96;
const HEIGHT = 54;

/**
 * One 96x54 grey frame, drawn here rather than rendered by ffmpeg: the gate runner does not carry
 * ffmpeg on the path this step runs with, and a control that only runs on the author's machine is
 * not a control. Lettering is a row of small blocks with gaps, which is what makes edges and runs.
 */
function frame(options: { letteringY?: number; rows?: number; label: string }): TextArtifactFrame {
  const pixels = new Array<number>(WIDTH * HEIGHT).fill(24);
  if (options.letteringY !== undefined) {
    const top = Math.round(options.letteringY * HEIGHT);
    const rows = options.rows ?? 3;
    for (let row = 0; row < rows; row += 1) {
      const y = Math.min(HEIGHT - 1, top + row);
      for (let block = 0; block < 9; block += 1) {
        const x = 8 + block * 9;
        for (let dx = 0; dx < 6; dx += 1) pixels[y * WIDTH + x + dx] = 235;
      }
    }
  }
  return { timeSeconds: 0, width: WIDTH, height: HEIGHT, pixels };
}

/** The band our films record: the caption panel measured on the published episodes. */
const ourBand = captionBandFromContent({ captionBand: { topRatio: 0.79, bottomRatio: 0.9 } });
assert.ok(ourBand && ourBand.length === 1, "a caption band in the lower half is accepted");
assert.equal(captionBandFromContent({}), undefined, "a film with no recorded band is screened with no exclusion");
assert.equal(
  captionBandFromContent({ captionBand: { topRatio: 0.2, bottomRatio: 0.95 } }),
  undefined,
  "a band that reaches into the upper half is refused: it would hide third-party lettering",
);
assert.equal(captionBandFromContent({ captionBand: { topRatio: 0.9, bottomRatio: 0.8 } }), undefined);
assert.equal(captionBandFromContent({ captionBand: { topRatio: "0.8", bottomRatio: 0.9 } }), undefined);

// 1. Our own captions, screened the way the render was screened: this must pass.
const captionsInBand = detectBurnedInText([frame({ letteringY: 0.8, label: "in-band" })], {
  mode: "provider",
  excludedBands: ourBand,
});
assert.equal(captionsInBand.passed, true, "our own caption band is not footage and must not fail the film");

// 2. The same film with lettering in the middle of the frame: this must still fail.
const letteringOutside = detectBurnedInText([frame({ letteringY: 0.35, label: "out-of-band" })], {
  mode: "provider",
  excludedBands: ourBand,
});
assert.equal(letteringOutside.passed, false, "lettering outside the caption band must still be rejected");
assert.match(letteringOutside.reasons.join(" "), /lettering-shaped strokes/);

// 3. And with no band recorded at all, our own captions fail: the strict reading is the default.
const noBandRecorded = detectBurnedInText([frame({ letteringY: 0.8, label: "no-band" })], { mode: "provider" });
assert.equal(noBandRecorded.passed, false, "an unrecorded band means the full provider screen, not a free pass");

// The positive half, for our own footage: the captions must be there, inside the recorded band.
const captionsPresent = detectCaptionsInBand([frame({ letteringY: 0.8, label: "pos-yes" })], ourBand![0]);
assert.equal(captionsPresent.passed, true, "a film whose captions are in the band passes the positive check");
assert.equal(captionsPresent.framesWithCaptionsInBand, 1);

// The same film with the band wiped: this is the failure that matters for our own output.
const bandWiped = detectCaptionsInBand([frame({ label: "pos-no" })], ourBand![0]);
assert.equal(bandWiped.passed, false, "a band with no ink in it must fail, so a render that loses its captions is caught");
assert.match(bandWiped.reasons.join(" "), /must keep its captions in that band/);

// Captions drawn outside the recorded band are a drift, not a caption.
const captionsDrifted = detectCaptionsInBand([frame({ letteringY: 0.35, label: "pos-drift" })], ourBand![0]);
assert.equal(captionsDrifted.passed, false, "captions outside the recorded band must fail");

// Provenance decides the screen, in one place, and third-party footage keeps the negative one.
assert.equal(renderProvenance({ content: { clipLibraryRights: { clipId: "x" } } }), "third_party");
assert.equal(renderProvenance({ content: { aiProvider: "clip_library" } }), "third_party");
assert.equal(renderProvenance({ content: { aiProvider: "hf_ltx_fast" } }), "own", "our own generated art is ours, whatever provider made it");
assert.equal(renderProvenance({ content: {} }), "own");
assert.equal(textScreenFor("third_party"), "provider-negative");
assert.equal(textScreenFor("own"), "own-caption-positive");

// Duration envelope: the long-form limit widens exactly once, for exactly the long-form films.
const facts = (durationSeconds: number): VideoMediaFacts => ({
  videoCodec: "h264",
  audioCodec: "aac",
  width: 1080,
  height: 1920,
  frameRate: 24,
  durationSeconds,
  sizeBytes: 16_086_187,
  audioMeanVolumeDb: -18.2,
  audioPeakVolumeDb: -0.8,
  containerFormat: "mov,mp4,m4a,3gp,3g2,mj2",
});
assert.equal(isVideoMediaFactsValid(facts(120)), true);
assert.equal(isVideoMediaFactsValid(facts(231)), false, "a long-form film still fails the ordinary envelope");
assert.equal(isVideoMediaFactsValid(facts(231), MEDIA_MAX_LONG_FORM_SECONDS), true);
assert.equal(isVideoMediaFactsValid(facts(MEDIA_MAX_LONG_FORM_SECONDS + 1), MEDIA_MAX_LONG_FORM_SECONDS), false, "past the long-form limit still fails");

assert.equal(mediaDurationLimitFor({ maxDurationSeconds: MEDIA_MAX_LONG_FORM_SECONDS }), MEDIA_MAX_LONG_FORM_SECONDS);
assert.equal(mediaDurationLimitFor({ maxDurationSeconds: 100_000 }), MEDIA_MAX_DURATION_SECONDS, "no snapshot can ask for an arbitrary envelope");
assert.equal(mediaDurationLimitFor(undefined), MEDIA_MAX_DURATION_SECONDS);

assert.equal(envelopeForRender({ template_version: "claymation-manual-v1" }).maxDurationSeconds, MEDIA_MAX_LONG_FORM_SECONDS);
assert.equal(envelopeForRender({ template_version: "claymation-manual-v2" }).maxDurationSeconds, MEDIA_MAX_LONG_FORM_SECONDS);
assert.equal(envelopeForRender({ template_version: "template-v12", content: { longForm: true } }).maxDurationSeconds, MEDIA_MAX_LONG_FORM_SECONDS);
assert.equal(
  envelopeForRender({ template_version: "template-v12" }).maxDurationSeconds,
  MEDIA_MAX_DURATION_SECONDS,
  "an ordinary template render keeps the 135-second envelope",
);
assert.equal(envelopeForRender({}).maxDurationSeconds, MEDIA_MAX_DURATION_SECONDS);

// Absent is a third answer, not "short": it is measured against the stricter envelope AND recorded
// as undeclared, so a reader can tell a film declared short from one that never said.
assert.equal(renderLengthClass({ template_version: "template-v12" }), "unknown", "no flag and no long-form version is unknown");
assert.equal(renderLengthClass({ template_version: "clay-lane-v2" }), "unknown", "a producer name is not a declaration");
assert.equal(renderLengthClass({ content: { longForm: false } }), "short", "a declared short is short");
assert.equal(renderLengthClass({ content: { longForm: "yes" } }), "unknown", "a non-boolean flag is not a declaration");
assert.equal(envelopeForRender({ template_version: "clay-lane-v2" }).lengthClass, "unknown");
assert.equal(
  envelopeForRender({ template_version: "clay-lane-v2" }).maxDurationSeconds,
  MEDIA_MAX_DURATION_SECONDS,
  "an undeclared class does not inherit the long-form allowance",
);

console.log("p08-envelope-controls: our captions pass, foreign lettering still fails, and only long-form films get the long-form limit");

// The approval path must measure a film against the envelope it was rendered for. It used to call the
// validator with the ordinary 135-second cap regardless, so a 285-second film - granted 300 by its own
// envelope, and rendered legally - came back with invalid media facts, which failed the technical check,
// which failed the visual check, which blocked the publish with «visualsReviewed: false». Six per-class
// ceilings were found in one day; this was the one that made a gate report a visual failure.
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.ok(
  worker.includes("isVideoMediaFactsValid(technicalQa.media, mediaDurationLimitFor(technicalQa.envelope))"),
  "the approval must validate media facts against the snapshot's own envelope",
);
assert.ok(
  worker.includes("mediaDurationLimitFor,"),
  "and it must import the resolver rather than reading the envelope by hand",
);
assert.equal(mediaDurationLimitFor({ maxDurationSeconds: 300 }), MEDIA_MAX_LONG_FORM_SECONDS);
assert.equal(mediaDurationLimitFor({ maxDurationSeconds: 9999 }), MEDIA_MAX_DURATION_SECONDS, "an arbitrary widening is not allowed");
console.log("P08 envelope: the approval measures a film against the envelope it was rendered for.");
