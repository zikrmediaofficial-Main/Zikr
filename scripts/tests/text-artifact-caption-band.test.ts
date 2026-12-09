import assert from "node:assert/strict";

import {
  analyzeFrameForTextArtifacts,
  detectBurnedInText,
  type TextArtifactFrame,
} from "../../src/features/videos/services/video-text-artifact-detection";
import { resolveCaptionBandRatio } from "../../src/features/videos/services/video-composition";

/**
 * Layl draws its own captions into a band the composition computes. The burned-in text screen
 * may ignore exactly that band on those renders, and nothing else: a lettering artifact
 * anywhere outside the band must still fail.
 */

const WIDTH = 96;
const HEIGHT = 54;

/** A flat frame with a band of short, sharp, alternating strokes between two rows. */
function frameWithStrokes(topRow: number, rowCount: number, timeSeconds = 1): TextArtifactFrame {
  const pixels = new Array<number>(WIDTH * HEIGHT).fill(120);
  for (let row = topRow; row < topRow + rowCount; row += 1) {
    for (let column = 0; column < WIDTH; column += 1) {
      pixels[row * WIDTH + column] = column % 3 === 0 ? 20 : 235;
    }
  }
  return { timeSeconds, width: WIDTH, height: HEIGHT, pixels };
}

// Real composition numbers: a 1080x1920 render, captions centred at 46% with three lines of
// ~58px type. The band must stay narrow enough that most of the frame is still screened.
const captionBand = resolveCaptionBandRatio({
  bodyAnchorY: Math.round(1920 * 0.46),
  bodyFontSize: 58,
  linesPerPage: 3,
  height: 1920,
});
assert.ok(captionBand.topRatio < captionBand.bottomRatio, "the caption band has height");
assert.ok(captionBand.bottomRatio - captionBand.topRatio < 0.3, "the caption band is a small part of the frame");
assert.ok(captionBand.topRatio > 0.3 && captionBand.bottomRatio < 0.7, "the caption band sits around the caption anchor");

// Strokes inside the caption band are our own captions: ignored when the band is excluded.
const inBand = frameWithStrokes(Math.round(HEIGHT * ((captionBand.topRatio + captionBand.bottomRatio) / 2)), 3);
assert.notEqual(analyzeFrameForTextArtifacts(inBand), null, "the strokes are detected without an exclusion");
assert.equal(
  analyzeFrameForTextArtifacts(inBand, { excludedBands: [captionBand] }),
  null,
  "the caption band is ignored when it is excluded",
);

// Strokes well outside the band are still a finding.
const outsideBand = frameWithStrokes(2, 3);
const outsideFinding = analyzeFrameForTextArtifacts(outsideBand, { excludedBands: [captionBand] });
assert.notEqual(outsideFinding, null, "lettering outside the excluded band is still detected");

// A band that only partly overlaps the excluded region is still screened.
const straddling = frameWithStrokes(Math.round(HEIGHT * captionBand.topRatio) - 2, 3);
assert.notEqual(
  analyzeFrameForTextArtifacts(straddling, { excludedBands: [captionBand] }),
  null,
  "a band that straddles the excluded region is not exempt",
);

// End to end: provider mode still fails a render whose lettering sits outside the band.
const framesOutside = [2, 4, 6, 8, 10, 12].map((top, index) => frameWithStrokes(top, 3, index + 1));
const outsideReport = detectBurnedInText(framesOutside, { mode: "provider", excludedBands: [captionBand] });
assert.equal(outsideReport.passed, false, "lettering outside the band still fails a provider render");
assert.equal(outsideReport.framesWithText, framesOutside.length);

// End to end: the same render with its lettering inside the band passes.
const firstInsideRow = Math.round(HEIGHT * captionBand.topRatio) + 1;
const lastInsideRow = Math.floor(HEIGHT * captionBand.bottomRatio) - 3;
const framesInside = Array.from({ length: lastInsideRow - firstInsideRow + 1 }, (_, index) =>
  frameWithStrokes(firstInsideRow + index, 3, index + 1),
);
assert.ok(framesInside.length >= 4, "the caption band holds several sampled frames");
const insideReport = detectBurnedInText(framesInside, { mode: "provider", excludedBands: [captionBand] });
assert.equal(insideReport.passed, true, "captions inside the excluded band do not fail the render");
assert.equal(insideReport.framesWithText, 0);

// Without the exclusion the same captions fail, which is what Layl hit in production.
const noExclusion = detectBurnedInText(framesInside, { mode: "provider" });
assert.equal(noExclusion.passed, false, "the caption band is only ignored when the caller excludes it");

console.log("Caption-band exclusion contract passed: only the caption band is exempt, lettering elsewhere still fails.");
