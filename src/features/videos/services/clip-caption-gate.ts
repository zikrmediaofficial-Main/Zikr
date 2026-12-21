/**
 * The clip's caption gate, in two checks the renderer can answer about itself.
 *
 * It used to be one pixel detector that looked for glyph-shaped rows, and on 2026-12-21 it was swept
 * across four rendered frames - two plates, each with and without the caption - and no setting found
 * type on both captioned frames while returning null on both bare scrims. The reason is not a
 * threshold: the detector was trying to rediscover, by looking at a picture, a fact the renderer
 * already knows. It is the same mistake as measuring a button's background by sampling the card
 * behind it.
 *
 * So the gate asks the renderer's own questions instead:
 *
 * 1. PRESENCE. A caption event with non-empty text was written, and the frame that came out is not
 *    the frame that comes out without it. A caption that never reached the burn is then a failed
 *    assertion where it happens rather than something a viewer notices on a published clip.
 *
 * 2. LEGIBILITY. Ink against the picture directly behind it, at the pixels the caption changed - the
 *    contrast net's own measurement, with the floor chosen by the type's size. The first real probe
 *    through this path (a 54 px line on a 0.75 scrim over a photo) read 235 against 18, or 15.7:1, over
 *    4,134 ink pixels. The ratios recorded from the earlier crop measurement - 7.36:1 and 6.82:1 on the
 *    night plate, 4.40:1 and 4.81:1 on the shore plate - are what put the citation at 3.63:1 under the
 *    4.5:1 floor on the shore plate and sent it to #1733; they are kept in the test as a calibration of
 *    the ratio function, not as numbers this probe reproduces.
 */

/** The WCAG floors: normal text needs 4.5:1, large text (24 px, or 18.66 px bold) needs 3:1. */
export const CLIP_TEXT_FLOOR = 4.5;
export const CLIP_LARGE_TEXT_FLOOR = 3;

/** Relative luminance of an 8-bit channel value, per WCAG 2.1. */
function channelLuminance(value: number): number {
  const scaled = value / 255;
  return scaled <= 0.03928 ? scaled / 12.92 : Math.pow((scaled + 0.055) / 1.055, 2.4);
}

/** The contrast ratio between two 8-bit grey levels. */
export function contrastRatio(ink: number, background: number): number {
  const a = channelLuminance(ink);
  const b = channelLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Large text is 24 px, or 18.66 px and bold; everything else needs the full 4.5:1. */
export function floorForFontSize(fontSizePx: number, bold = false): number {
  return fontSizePx >= 24 || (fontSizePx >= 18.66 && bold) ? CLIP_LARGE_TEXT_FLOOR : CLIP_TEXT_FLOOR;
}

export type ClipCaptionVerdict = {
  ok: boolean;
  /** Null when the clip passed, otherwise a sentence naming what was wrong. */
  reason: string | null;
  /** The measured ratio, or null when there was nothing to measure. */
  ratio: number | null;
  floor: number;
};

/**
 * Whether a clip may ship: the caption exists, it reached the frame, and it reads against what is
 * behind it.
 */
export function evaluateClipCaption(input: {
  /** The caption text the renderer wrote into its event. */
  captionText: string;
  /** Pixels that differ between the frame with the caption and the frame without it. */
  differingPixels: number;
  /** The ink's own level in the caption band, 0-255, from the composite. */
  inkLevel: number;
  /** The level of the picture directly behind the ink, 0-255, from the same band. */
  backgroundLevel: number;
  fontSizePx: number;
  bold?: boolean;
  /** How many differing pixels count as "the caption reached the frame". */
  minDifferingPixels?: number;
}): ClipCaptionVerdict {
  const floor = floorForFontSize(input.fontSizePx, input.bold);
  const minDiffering = Math.max(1, Math.floor(input.minDifferingPixels ?? 40));

  if (!input.captionText || !input.captionText.trim()) {
    return { ok: false, reason: "the clip has no caption text; a clip with nothing to read is not a clip", ratio: null, floor };
  }
  if (input.differingPixels < minDiffering) {
    return {
      ok: false,
      reason: `the caption never reached the frame: ${input.differingPixels} pixels differ from the same frame without it, under the ${minDiffering} that mean it was drawn`,
      ratio: null,
      floor,
    };
  }
  const ratio = Number(contrastRatio(input.inkLevel, input.backgroundLevel).toFixed(2));
  if (ratio < floor) {
    return {
      ok: false,
      reason: `the caption reads ${ratio}:1 against the picture behind it, under the ${floor}:1 a ${input.fontSizePx}px line needs`,
      ratio,
      floor,
    };
  }
  return { ok: true, reason: null, ratio, floor };
}

export type GrayFrame = { width: number; height: number; gray: Uint8Array };

/** Percentile of a sorted numeric array, 0-100. */
function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))));
  return sorted[index];
}

/**
 * How many pixels the caption changed: the same frame rendered with and without the caption track.
 *
 * This is the presence check, and it is a differential rather than a search for lettering because the
 * renderer already knows it drew a caption - the question is only whether the drawing reached the frame.
 * A per-pixel difference of more than `delta` counts as changed, so encoder noise in the two renders does
 * not read as ink.
 */
export function differingPixels(withCaption: GrayFrame, withoutCaption: GrayFrame, delta = 8): number {
  if (withCaption.width !== withoutCaption.width || withCaption.height !== withoutCaption.height) {
    throw new Error(
      `the two frames are different sizes: ${withCaption.width}x${withCaption.height} against ${withoutCaption.width}x${withoutCaption.height}`,
    );
  }
  const total = Math.min(withCaption.gray.length, withoutCaption.gray.length);
  let differing = 0;
  for (let i = 0; i < total; i += 1) {
    if (Math.abs(withCaption.gray[i] - withoutCaption.gray[i]) > delta) differing += 1;
  }
  return differing;
}

/**
 * The two levels a contrast ratio needs, read where the caption actually is.
 *
 * The first version of this measured over the whole safe band and got the same numbers with the caption
 * and without it - because the caption's ink is about 1% of that band, and the 99th percentile of a band
 * that is mostly photograph is a photograph. Two levels that do not move when the caption is removed are
 * not measuring the caption.
 *
 * The second version read every pixel the caption changed, and got 33 against 16 on the night plate: the
 * caption is drawn with a 3 px outline and a shadow, so most of the pixels it changes are *darker* than
 * the picture, and a percentile over all of them describes the outline. A ratio of 1.18:1 for cream on a
 * black scrim is not a measurement of anything.
 *
 * So the two are read only where the caption made the frame brighter - the glyph body - and the
 * background is the picture at those same pixels. The outline still matters, but as the thing that
 * separates the glyph from the plate, not as the glyph's own level.
 */
export function captionLevels(
  withCaption: GrayFrame,
  withoutCaption: GrayFrame,
  delta = 8,
  inkDelta = 40,
): { inkLevel: number; backgroundLevel: number; inkPixels: number; topRow: number; bottomRow: number } {
  if (withCaption.width !== withoutCaption.width || withCaption.height !== withoutCaption.height) {
    throw new Error("the two frames are different sizes");
  }
  const ink: number[] = [];
  const behind: number[] = [];
  let topRow = Number.POSITIVE_INFINITY;
  let bottomRow = -1;
  const total = Math.min(withCaption.gray.length, withoutCaption.gray.length);
  for (let i = 0; i < total; i += 1) {
    // Only where the caption added a real step of light. The 8-level delta locates the caption at all, but
    // it also catches the handful of levels the ass filter's colour conversion shifts a dark plate by: on a
    // real probe that was 5,400 pixels sitting at one flat value well below the type. The glyph body is 40
    // levels and up, so the level is read there and the flat shift is not mistaken for ink.
    if (withCaption.gray[i] - withoutCaption.gray[i] <= Math.max(delta, inkDelta)) continue;
    const row = Math.floor(i / withCaption.width);
    if (row < topRow) topRow = row;
    if (row > bottomRow) bottomRow = row;
    ink.push(withCaption.gray[i]);
    behind.push(withoutCaption.gray[i]);
  }
  if (ink.length === 0) return { inkLevel: 0, backgroundLevel: 0, inkPixels: 0, topRow: -1, bottomRow: -1 };
  ink.sort((a, b) => a - b);
  behind.sort((a, b) => a - b);
  // The median of the glyph body: the edges are antialiased, and a percentile near the top would report the
  // brightest pixel rather than the level a viewer reads.
  return {
    inkLevel: percentile(ink, 50),
    backgroundLevel: percentile(behind, 50),
    inkPixels: ink.length,
    topRow,
    bottomRow,
  };
}
