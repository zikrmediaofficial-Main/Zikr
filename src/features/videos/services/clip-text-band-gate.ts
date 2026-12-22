import { clipSafeBand } from "./full-frame-look";

/**
 * The gate that stops a clip whose words are under the buttons.
 *
 * A clip is a window of a film, and the film's caption sits at 72-91% of the frame - which is fine on a
 * player that draws nothing there and wrong on Reels and Shorts, where the bottom third carries the
 * platform's own caption, the account line and the buttons. Clip mode moves the caption into the band the
 * platforms leave clear, and this is what proves it moved: a clip whose text is still in the covered zone
 * must not reach a queue.
 *
 * It is a measurement over pixels rather than over the layout, because the layout is not what publishes.
 * The renderer can be told 0.35 and still draw the block low - an explicit \an5\pos, a stale look on the
 * row, a composition override - and the row would carry a number that describes the film rather than the
 * frame. So the gate reads the frame it is about to ship.
 *
 * THREE THINGS IT IS CAREFUL ABOUT, each one a way to pass a bad frame:
 *
 * 1. THE OUTLINE IS PART OF THE TEXT. The verse is drawn with a 3 px outline and a shadow, so the drawn
 *    block is three pixels taller at each end than the glyph body. A gate that measures only the glyph
 *    body passes a frame whose outline is under the platform's caption bar. The measured range is widened
 *    by the outline width before it is compared with the band.
 *
 * 2. A BRIGHT PLATE IS NOT TEXT. The scrim darkens the band, so inside it the glyphs stand far above their
 *    row's own background. Outside it - on a beach, on a dawn sky - a plain brightness threshold finds the
 *    picture and reports text at the top of the frame. Each row is therefore compared with its own median,
 *    and a pixel only counts as ink when it is bright in absolute terms AND bright against its row.
 *
 * 3. AN EMPTY FRAME IS NOT A PASS. No text at all means the gate measured nothing, and a gate that reports
 *    "inside the band" for a frame with no caption in it is the same blind instrument the poster gate warns
 *    about. No ink is a refusal, with its own reason.
 */

/** The outline the verse is drawn with, in pixels at 1080x1920: `captionOutline` 3 in the ASS style. */
export const CLIP_TEXT_OUTLINE_PX = 3;

/** A glyph is this bright in absolute terms. The verse is cream on a darkened plate, far above the scrim. */
export const CLIP_TEXT_THRESHOLD = 200;

/** ...and this much brighter than its own row's median, which is what separates ink from a bright plate. */
export const CLIP_TEXT_ROW_DELTA = 60;

/** Rows with fewer ink pixels than this are noise, not a line of verse. */
export const CLIP_TEXT_MIN_ROW_PIXELS = 8;

/** The longest run of ink a stroke can make. Anything longer is a lit surface, not a letter. */
export const MAX_TEXT_RUN_PX = 60;

/** A line of type cuts a row into several strokes; one run is a shape, not a word. */
export const MIN_TEXT_RUNS = 2;

/**
 * How tall a block of ink rows has to be to count as text.
 *
 * A plate is a photograph, and a photograph has highlights: a lit stone, a strip of sky over a horizon, the top
 * of a dune. Those read as a few dozen bright pixels in one or two rows, which passes a per-row pixel count and
 * puts "text" at row 1750 on a clean frame. A line of 54 px Arabic is forty-odd consecutive rows of ink, so the
 * measurement keeps blocks and drops streaks - the smallest change that separates a word from a highlight.
 */
export const CLIP_TEXT_MIN_BLOCK_ROWS = 6;

/**
 * How much ink a block has to hold in total to count as text.
 *
 * A line of 54 px Arabic carries thousands of lit pixels; the brightest patch of stone on the well plate carries
 * a hundred, spread over a dozen rows that each pass the per-row count. The total is what separates them, and it
 * is a third test rather than a stricter version of the first two: raising the per-row count far enough to drop
 * the stone would also drop the thin rows at the top and bottom of a real line of type, which is exactly where
 * the band is measured.
 */
export const CLIP_TEXT_MIN_BLOCK_PIXELS = 300;

export type ClipTextFrame = { width: number; height: number; gray: Uint8Array };

export type ClipTextBand = { top: number; bottom: number };

export type ClipTextRows = {
  /** Topmost row carrying text, outline included, or null when the frame carries none. */
  minRow: number | null;
  /** Bottommost row carrying text, outline included, or null when the frame carries none. */
  maxRow: number | null;
  /** Ink pixels found, so a caller can tell "no text" from "a little text". */
  pixels: number;
};

export type ClipTextBandVerdict = {
  ok: boolean;
  /** Null when the clip passed, otherwise a sentence naming the rows it found and the band it broke. */
  reason: string | null;
  minRow: number | null;
  maxRow: number | null;
  band: ClipTextBand;
};

/** The median of one row's samples, which is the row's background when the text is thin against it. */
function rowMedians(frame: ClipTextFrame): Float64Array {
  const { width, height, gray } = frame;
  const medians = new Float64Array(height);
  const step = Math.max(1, Math.floor(width / 270));
  const samples: number[] = [];
  for (let row = 0; row < height; row += 1) {
    samples.length = 0;
    const offset = row * width;
    for (let column = 0; column < width; column += step) samples.push(gray[offset + column]);
    samples.sort((left, right) => left - right);
    medians[row] = samples.length ? samples[Math.floor(samples.length / 2)] : 0;
  }
  return medians;
}

/**
 * The topmost and bottommost rows that carry text, with the outline counted.
 *
 * Pure: same frame in, same rows out, no ffmpeg and no clock. That is what makes it testable against a
 * synthetic frame - a band of known height, a plate of known brightness - instead of against a video.
 */
export function measureClipTextRows(
  frame: ClipTextFrame,
  options: {
    threshold?: number;
    rowDelta?: number;
    minRowPixels?: number;
    minBlockRows?: number;
    minBlockPixels?: number;
    outlinePx?: number;
  } = {},
): ClipTextRows {
  const { width, height, gray } = frame;
  if (gray.length < width * height) {
    throw new Error("frame is short: " + gray.length + " bytes for " + width + "x" + height + ".");
  }
  const threshold = options.threshold ?? CLIP_TEXT_THRESHOLD;
  const rowDelta = options.rowDelta ?? CLIP_TEXT_ROW_DELTA;
  const minRowPixels = options.minRowPixels ?? CLIP_TEXT_MIN_ROW_PIXELS;
  const minBlockRows = Math.max(1, Math.floor(options.minBlockRows ?? CLIP_TEXT_MIN_BLOCK_ROWS));
  const minBlockPixels = Math.max(0, Math.floor(options.minBlockPixels ?? CLIP_TEXT_MIN_BLOCK_PIXELS));
  const medians = rowMedians(frame);
  const inkRows: number[] = [];
  const inkPerRow = new Map<number, number>();
  let pixels = 0;
  for (let row = 0; row < height; row += 1) {
    const offset = row * width;
    const floor = medians[row] + rowDelta;
    // Ink is measured in RUNS, not in pixels. A line of type cuts a row into many short runs - one per stroke of
    // one letter - while a lit stone or a strip of sky is one long run. A highlight therefore cannot be read as
    // text however bright it is, which is the difference between a gate that measures the caption and a gate that
    // measures the photograph.
    let count = 0;
    let runs = 0;
    let runLength = 0;
    let runStart = -1;
    // A stroke of type is enclosed: dark on both sides of the bright core, because the renderer draws an
    // outline and the glyph is what makes it. A scrim ramp or a lit plate is not - its brightness varies
    // across the frame, not around a letter. Measured on 2026-12-21: without this test the detector
    // returned identical rows on a scrimmed frame with the caption burned in and with only the scrim,
    // which is the proof it was reading the ramp rather than the type.
    const closeRun = (endColumn: number) => {
      if (runLength >= 1 && runLength <= MAX_TEXT_RUN_PX) {
        const before = runStart > 0 ? gray[offset + runStart - 1] : null;
        const after = endColumn < width ? gray[offset + endColumn] : null;
        if (before !== null && after !== null && before < floor && after < floor) {
          count += runLength;
          runs += 1;
        }
      }
      runLength = 0;
      runStart = -1;
    };
    for (let column = 0; column < width; column += 1) {
      const value = gray[offset + column];
      if (value >= threshold && value >= floor) {
        if (runLength === 0) runStart = column;
        runLength += 1;
      } else {
        closeRun(column);
      }
    }
    closeRun(width);
    pixels += count;
    if (count >= minRowPixels && runs >= MIN_TEXT_RUNS) {
      inkRows.push(row);
      inkPerRow.set(row, count);
    }
  }
  // Consecutive ink rows are one block; a block shorter than a line of type is a highlight, not a word.
  let firstInkRow: number | null = null;
  let lastInkRow: number | null = null;
  for (let index = 0; index < inkRows.length; ) {
    let end = index;
    while (end + 1 < inkRows.length && inkRows[end + 1] === inkRows[end] + 1) end += 1;
    const blockHeight = end - index + 1;
    let blockPixels = 0;
    for (let cursor = index; cursor <= end; cursor += 1) blockPixels += inkPerRow.get(inkRows[cursor]) ?? 0;
    if (blockHeight >= minBlockRows && blockPixels >= minBlockPixels) {
      if (firstInkRow === null) firstInkRow = inkRows[index];
      lastInkRow = inkRows[end];
    }
    index = end + 1;
  }
  if (firstInkRow === null || lastInkRow === null) return { minRow: null, maxRow: null, pixels };
  // The outline is drawn on every side of every glyph, so the block the viewer sees is wider than the ink
  // by its width at each end. Widening here is what keeps a frame whose outline touches the caption bar
  // from passing on the strength of its glyph body.
  const outline = Math.max(0, Math.floor(options.outlinePx ?? CLIP_TEXT_OUTLINE_PX));
  return { minRow: Math.max(0, firstInkRow - outline), maxRow: Math.min(height - 1, lastInkRow + outline), pixels };
}

/**
 * Whether a frame's text sits inside the band, and where it broke it when it did not.
 *
 * The band defaults to the clip safe area for the frame's own height, so a 1080x1920 clip is measured
 * against 269 and 1248 without the caller repeating the numbers.
 */
export function evaluateClipTextBand(input: {
  frame: ClipTextFrame;
  band?: ClipTextBand;
  outlinePx?: number;
  threshold?: number;
  rowDelta?: number;
  minRowPixels?: number;
  minBlockRows?: number;
  tolerancePx?: number;
}): ClipTextBandVerdict {
  const band = input.band ?? clipSafeBand(input.frame.height);
  const tolerance = Math.max(0, Math.floor(input.tolerancePx ?? 0));
  const rows = measureClipTextRows(input.frame, {
    outlinePx: input.outlinePx,
    threshold: input.threshold,
    rowDelta: input.rowDelta,
    minRowPixels: input.minRowPixels,
    minBlockRows: input.minBlockRows,
  });
  if (rows.minRow === null || rows.maxRow === null) {
    return {
      ok: false,
      reason: "no caption text found in the frame: a clip with nothing drawn cannot be shown to sit inside the band",
      minRow: null,
      maxRow: null,
      band,
    };
  }
  if (rows.minRow < band.top - tolerance) {
    return {
      ok: false,
      reason: "caption starts at row " + rows.minRow + ", above the band top " + band.top + " (outline included)",
      minRow: rows.minRow,
      maxRow: rows.maxRow,
      band,
    };
  }
  if (rows.maxRow > band.bottom + tolerance) {
    return {
      ok: false,
      reason: "caption ends at row " + rows.maxRow + ", below the band bottom " + band.bottom + " (outline included)",
      minRow: rows.minRow,
      maxRow: rows.maxRow,
      band,
    };
  }
  return { ok: true, reason: null, minRow: rows.minRow, maxRow: rows.maxRow, band };
}

/**
 * The call a clip render makes: every sampled frame, and the first one that breaks the band is the verdict.
 *
 * One frame is not enough for the same reason the published-glyph gate samples three: a clip's first frame
 * is mid-fade and its last is the tail of the last page, and a block that is low only while a long page is
 * on screen is still a block under the buttons for most of the clip.
 */
export function evaluateClipTextBandFrames(
  frames: readonly ClipTextFrame[],
  options: { band?: ClipTextBand; outlinePx?: number; tolerancePx?: number; labels?: readonly string[] } = {},
): ClipTextBandVerdict {
  if (!frames.length) {
    return {
      ok: false,
      reason: "no frames were sampled, so nothing was measured",
      minRow: null,
      maxRow: null,
      band: options.band ?? clipSafeBand(1920),
    };
  }
  let widest: ClipTextBandVerdict | null = null;
  for (let index = 0; index < frames.length; index += 1) {
    const verdict = evaluateClipTextBand({
      frame: frames[index],
      band: options.band,
      outlinePx: options.outlinePx,
      tolerancePx: options.tolerancePx,
    });
    if (!verdict.ok) {
      const label = options.labels?.[index];
      return {
        ...verdict,
        reason: (label ? label + ": " : "frame " + index + ": ") + (verdict.reason ?? "outside the band"),
      };
    }
    if (!widest || (verdict.maxRow ?? 0) > (widest.maxRow ?? 0)) widest = verdict;
  }
  return widest ?? { ok: true, reason: null, minRow: null, maxRow: null, band: options.band ?? clipSafeBand(1920) };
}
