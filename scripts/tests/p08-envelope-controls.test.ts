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
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  MEDIA_MAX_DURATION_SECONDS,
  MEDIA_MAX_LONG_FORM_SECONDS,
  isVideoMediaFactsValid,
  mediaDurationLimitFor,
  type VideoMediaFacts,
} from "../../src/features/videos/services/video-frame-diversity";
import { detectBurnedInText, detectCaptionsInBand, type TextArtifactFrame } from "../../src/features/videos/services/video-text-artifact-detection";
import { renderProvenance, textScreenFor } from "../../src/features/videos/services/render-provenance";
import { captionBandFromContent, isLongFormRender } from "../../src/features/videos/services/legacy-render-envelope";

const temp = mkdtempSync(path.join(tmpdir(), "p08-controls-"));

/** One 96x54 grey frame, the same size the P08 text screen samples at. */
function frame(options: { letteringY?: number; fontSize?: number; label: string }): TextArtifactFrame {
  const out = path.join(temp, options.label + ".gray");
  const filters = ["format=gray"];
  if (options.letteringY !== undefined) {
    filters.push(
      "drawtext=text='ILM NUR HADI':fontcolor=white:fontsize=" + String(options.fontSize ?? 7) + ":x=(w-text_w)/2:y=" +
        String(Math.round(options.letteringY * 54)) + ":fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    );
  }
  execFileSync("ffmpeg", [
    "-v", "error", "-y",
    "-f", "lavfi", "-i", "color=c=0x1b1b22:s=96x54",
    "-frames:v", "1",
    "-vf", filters.join(","),
    "-pix_fmt", "gray", "-f", "rawvideo", out,
  ]);
  const raw = readFileSync(out);
  rmSync(out, { force: true });
  assert.equal(raw.byteLength, 96 * 54, "the control frame must be exactly the screen's sample size");
  return { timeSeconds: 0, width: 96, height: 54, pixels: Array.from(raw) };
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
const captionsInBand = detectBurnedInText([frame({ letteringY: 0.8, fontSize: 5, label: "in-band" })], {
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
const noBandRecorded = detectBurnedInText([frame({ letteringY: 0.8, fontSize: 5, label: "no-band" })], { mode: "provider" });
assert.equal(noBandRecorded.passed, false, "an unrecorded band means the full provider screen, not a free pass");

// The positive half, for our own footage: the captions must be there, inside the recorded band.
const captionsPresent = detectCaptionsInBand([frame({ letteringY: 0.8, fontSize: 5, label: "pos-yes" })], ourBand![0]);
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

assert.equal(isLongFormRender({ template_version: "claymation-manual-v1" }), true);
assert.equal(isLongFormRender({ template_version: "claymation-manual-v2" }), true);
assert.equal(isLongFormRender({ template_version: "template-v12", content: { longForm: true } }), true);
assert.equal(isLongFormRender({ template_version: "template-v12" }), false, "an ordinary template render keeps the 135-second envelope");
assert.equal(isLongFormRender({}), false);

rmSync(temp, { recursive: true, force: true });
console.log("p08-envelope-controls: our captions pass, foreign lettering still fails, and only long-form films get the long-form limit");
