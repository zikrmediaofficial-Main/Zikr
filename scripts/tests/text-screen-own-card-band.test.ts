import assert from "node:assert/strict";
import { clampCaptionBand, MAX_EXCLUDED_BAND_SPAN } from "../../src/features/videos/services/video-composition";
import { detectBurnedInText, type TextArtifactFrame } from "../../src/features/videos/services/video-text-artifact-detection";

/**
 * The burned-in text screen must keep its teeth where our own card is not.
 *
 * On 2026-12-17 the negative screen refused a published, correct dhikr render because the card's
 * own lettering was screened as someone else's burned-in caption: 2 of 6 sampled frames, and the
 * same render passed whenever the lettering was down on the sampled frames. The fix hands the
 * screen the card's own band as well. These tests are the other half of that fix - the half that
 * says the screen still refuses foreign lettering outside the band, and that no composition can
 * widen the exclusion until the screen stops working.
 */

const WIDTH = 96;
const HEIGHT = 54;

/** A frame of flat grey with one horizontal strip of sharp, short strokes - what lettering looks like at frame scale. */
function frameWithStrokes(topRow: number, strokeRows = 4): TextArtifactFrame {
  const pixels = new Array<number>(WIDTH * HEIGHT).fill(128);
  for (let row = topRow; row < Math.min(HEIGHT, topRow + strokeRows); row += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      pixels[row * WIDTH + x] = Math.floor(x / 3) % 2 === 0 ? 255 : 0;
    }
  }
  return { timeSeconds: 1, width: WIDTH, height: HEIGHT, pixels };
}

const CARD_BAND = { topRatio: 0.35, bottomRatio: 0.55 };

async function main() {
  // 1. Our own card, inside its band: excluded, so the render passes.
  const card = [frameWithStrokes(20), frameWithStrokes(21)];
  const cardReport = detectBurnedInText(card, { mode: "provider", excludedBands: [CARD_BAND] });
  assert.equal(cardReport.passed, true, "our own card inside its band must not be refused");
  assert.equal(cardReport.framesWithText, 0, "the excluded band contributes no findings");

  // The same frames with no exclusion are refused, which is the defect this fix closes.
  const unfixed = detectBurnedInText(card, { mode: "provider" });
  assert.equal(unfixed.passed, false, "without the band the screen refuses our own card");

  // 2. Foreign lettering outside the band is still refused: a subtitle strip in the lower third.
  const subtitle = [frameWithStrokes(44), frameWithStrokes(45)];
  const subtitleReport = detectBurnedInText(subtitle, { mode: "provider", excludedBands: [CARD_BAND] });
  assert.equal(subtitleReport.passed, false, "a subtitle strip outside the card band must still be refused");
  assert.ok(subtitleReport.framesWithText >= 1, "the strip is still found");

  // 3. A watermark at the very bottom is still refused when the card band is excluded.
  const watermark = [frameWithStrokes(48, 3)];
  assert.equal(
    detectBurnedInText(watermark, { mode: "provider", excludedBands: [CARD_BAND] }).passed,
    false,
    "a watermark at the bottom edge must still be refused",
  );

  // 4. The clamp: a composition asking for the whole frame gets half of it, centred.
  const whole = clampCaptionBand({ topRatio: 0, bottomRatio: 1 });
  assert.ok(whole.bottomRatio - whole.topRatio <= MAX_EXCLUDED_BAND_SPAN + 1e-9, "the exclusion is capped");
  assert.equal(whole.topRatio, 0.25);
  assert.equal(whole.bottomRatio, 0.75);

  // A band that covers the bottom of the picture cannot be widened past the cap either.
  const wide = clampCaptionBand({ topRatio: 0.4, bottomRatio: 1 });
  assert.ok(wide.bottomRatio - wide.topRatio <= MAX_EXCLUDED_BAND_SPAN + 1e-9, "a bottom-heavy band is capped");

  // With the clamped whole-frame band, a watermark at the bottom edge is still screened.
  const clampedReport = detectBurnedInText(watermark, { mode: "provider", excludedBands: [whole] });
  assert.equal(clampedReport.passed, false, "the clamped band must not switch the screen off");

  // A band inside the cap is passed through untouched.
  assert.deepEqual(clampCaptionBand({ topRatio: 0.3, bottomRatio: 0.6 }), { topRatio: 0.3, bottomRatio: 0.6 });

  // Nonsense input cannot produce a frame-wide exclusion.
  assert.deepEqual(clampCaptionBand({ topRatio: Number.NaN, bottomRatio: Number.NaN }), { topRatio: 0, bottomRatio: 0 });
  assert.deepEqual(clampCaptionBand({ topRatio: 0.8, bottomRatio: 0.2 }), { topRatio: 0.8, bottomRatio: 0.8 });

  console.log("Own-card band exclusion contract passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
