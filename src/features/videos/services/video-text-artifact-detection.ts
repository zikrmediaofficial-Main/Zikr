/**
 * Burned-in / garbled text detection for rendered frames.
 *
 * The owner never wants to see garbled lettering behind a verse again
 * (2026-12-02: a Quran render came back with giant mangled Latin letters).
 * A generative model can paint text-shaped strokes anywhere, and approved
 * clip-library footage can already carry burned-in captions, so every render
 * is screened here before it can reach Cloudinary or the publishing queue.
 *
 * The screen is deliberately conservative and shape-based rather than OCR: it
 * looks for a horizontal band of short, sharp, high-contrast strokes that
 * stands out from the rest of the frame, which is what lettering looks like at
 * frame scale, and it ignores uniform texture and smooth gradients.
 */

export const TEXT_ARTIFACT_ENGINE_VERSION = "2026-12-02-text-artifact-v1";

export type TextArtifactFrame = {
  timeSeconds: number;
  width: number;
  height: number;
  /** Row-major grayscale pixels, 0-255, exactly width * height values. */
  pixels: readonly number[];
};

/**
 * Where the picture came from decides how much weight a finding carries:
 * generated video and clip-library footage can actually carry burned-in
 * captions, while a project template background is an audited SVG asset with no
 * lettering in it (2026-12-02: desert, mosaic, library and dawn artwork tripped
 * the shape screen at 96x54 with no text present).
 */
export type TextArtifactMode = "template" | "provider";

export type TextArtifactReport = {
  passed: boolean;
  reasons: string[];
  warnings: string[];
  framesWithText: number;
  totalFrames: number;
  worstScore: number;
  worstRunCount: number;
  mode: TextArtifactMode;
};

const LIMITS = {
  /** A pixel is an edge when it differs from its right neighbour by this much. */
  edgeStep: 38,
  /** A text row needs at least this share of edge pixels. */
  rowEdgeRatio: 0.055,
  /** A text row also needs this many absolute edge pixels. */
  rowEdgeMinimum: 2,
  /** Text bands are short: between 2 and 40% of the frame height. */
  minBandRows: 2,
  maxBandRowsRatio: 0.4,
  /** Strokes are thin: most runs in the band must be this short. */
  maxMedianRunLength: 7,
  /** A row must break into several strokes to count as lettering. */
  minRunsPerRow: 3,
  /** The band must stand out from the frame's own texture. */
  bandContrastFactor: 2.5,
  /** This share of sampled frames carrying lettering fails the render. */
  maxFramesWithTextRatio: 1 / 3,
  /**
   * A template background only blocks when nearly every sampled frame shows a
   * dense lettering band: real burned-in captions measured 9-13 strokes per row
   * while the audited backgrounds measured 4-7.
   */
  templateBlockFramesRatio: 0.75,
  templateBlockRunCount: 10,
} as const;

function frameIsValid(frame: TextArtifactFrame): boolean {
  return Number.isInteger(frame.width) && Number.isInteger(frame.height) &&
    frame.width >= 8 && frame.height >= 8 &&
    frame.pixels.length === frame.width * frame.height &&
    frame.pixels.every((value) => Number.isFinite(value) && value >= 0 && value <= 255);
}

type RowEvidence = { edgeCount: number; medianRunLength: number; runCount: number };

function measureRows(frame: TextArtifactFrame): RowEvidence[] {
  const { width, height, pixels } = frame;
  const rows: RowEvidence[] = [];
  for (let y = 0; y < height; y += 1) {
    const base = y * width;
    let edgeCount = 0;
    const runs: number[] = [];
    let currentRun = 0;
    for (let x = 0; x < width - 1; x += 1) {
      const isEdge = Math.abs(pixels[base + x + 1] - pixels[base + x]) >= LIMITS.edgeStep;
      if (isEdge) {
        edgeCount += 1;
        currentRun += 1;
      } else if (currentRun > 0) {
        runs.push(currentRun);
        currentRun = 0;
      }
    }
    if (currentRun > 0) runs.push(currentRun);
    const sorted = [...runs].sort((a, b) => a - b);
    const medianRunLength = sorted.length === 0 ? 0 : sorted[Math.floor(sorted.length / 2)];
    rows.push({ edgeCount, medianRunLength, runCount: runs.length });
  }
  return rows;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export type TextArtifactFinding = {
  score: number;
  runCount: number;
  /** Where the band sits, as fractions of the frame height. A positive caption check needs it. */
  topRatio: number;
  bottomRatio: number;
};

/** Returns the strongest lettering band in one frame, or null when nothing looks like lettering. */
/**
 * A row band the caller has already accounted for, as fractions of the frame height. The
 * renderer draws its own captions into a band it computes from the composition profile, so a
 * caller that knows that band can have the screen ignore it while every other pixel is still
 * screened exactly as before.
 */
export type ExcludedBand = { topRatio: number; bottomRatio: number };

function bandIsExcluded(
  topRow: number,
  bottomRow: number,
  height: number,
  excluded: readonly ExcludedBand[] | undefined,
): boolean {
  if (!excluded || excluded.length === 0) return false;
  const top = topRow / height;
  const bottom = bottomRow / height;
  return excluded.some((band) => top >= band.topRatio - 1e-9 && bottom <= band.bottomRatio + 1e-9);
}

/**
 * Every lettering-shaped band in one frame, not just the strongest.
 *
 * The single-best reading is what the negative screen wants: the tallest band is the one that
 * matters when the question is "is there text here at all". The positive caption check needs the
 * opposite, because our captions are usually shorter than some texture band elsewhere in the
 * frame, so a search that only returns the winner reports zero captions on a film full of them.
 */
export function findLetteringBands(
  frame: TextArtifactFrame,
  options: { excludedBands?: readonly ExcludedBand[] } = {},
): TextArtifactFinding[] {
  const found: TextArtifactFinding[] = [];
  if (!frameIsValid(frame)) return found;
  const { width, height } = frame;
  const rows = measureRows(frame);
  const frameRowDensity = median(rows.map((row) => row.edgeCount));
  const rowThreshold = Math.max(LIMITS.rowEdgeMinimum, Math.floor(width * LIMITS.rowEdgeRatio));
  const maxBandRows = Math.max(LIMITS.minBandRows, Math.floor(height * LIMITS.maxBandRowsRatio));

  let bandStart = -1;
  for (let y = 0; y <= rows.length; y += 1) {
    const inBand = y < rows.length && rows[y].edgeCount >= rowThreshold;
    if (inBand && bandStart < 0) bandStart = y;
    if (inBand) continue;
    if (bandStart < 0) continue;
    const bandRows = rows.slice(bandStart, y);
    const bandHeight = bandRows.length;
    const bandTop = bandStart;
    bandStart = -1;
    if (bandHeight < LIMITS.minBandRows || bandHeight > maxBandRows) continue;
    // Our own caption band is not footage: skip it, and only it.
    if (bandIsExcluded(bandTop, bandTop + bandHeight, height, options.excludedBands)) continue;
    const bandDensity = bandRows.reduce((sum, row) => sum + row.edgeCount, 0) / bandHeight;
    if (bandDensity < Math.max(rowThreshold, frameRowDensity * LIMITS.bandContrastFactor)) continue;
    const medianRunLength = median(bandRows.map((row) => row.medianRunLength));
    const runCount = median(bandRows.map((row) => row.runCount));
    if (medianRunLength === 0 || medianRunLength > LIMITS.maxMedianRunLength) continue;
    if (runCount < LIMITS.minRunsPerRow) continue;
    found.push({
      score: bandHeight / height,
      runCount,
      topRatio: bandTop / height,
      bottomRatio: (bandTop + bandHeight) / height,
    });
  }
  return found;
}

export function analyzeFrameForTextArtifacts(
  frame: TextArtifactFrame,
  options: { excludedBands?: readonly ExcludedBand[] } = {},
): TextArtifactFinding | null {
  const found = findLetteringBands(frame, options);
  if (found.length === 0) return null;
  return found.reduce((best, band) => (band.score > best.score ? band : best), found[0]);
}


/**
 * The positive half of the screen, for footage we made ourselves.
 *
 * A negative screen asks "is there lettering we did not put there", and on our own clay art it
 * answers yes to texture, which is why the same rule that protects the channel against third-party
 * footage cannot be applied to our renders. What actually matters for our own output is the
 * opposite question: the captions must be there, and they must be inside the band we recorded.
 * A render that loses its captions, or drifts them out of the band, is the failure worth catching.
 */
export type CaptionBandReport = {
  passed: boolean;
  reasons: string[];
  framesWithCaptionsInBand: number;
  totalFrames: number;
  minShare: number;
};

/** How much of the film must carry captions in the band. */
export const CAPTION_BAND_MIN_SHARE = 0.5;
/**
 * The contrast a caption band must carry, as the mean per-row standard deviation of its pixels.
 *
 * This is a different measurement from the stroke screen on purpose. The stroke screen cannot see
 * our captions at its calibrated 96x54 size at all: measured on the two published films it finds
 * only 3-4 row texture bands and nothing in the caption rows, so a positive check built on it
 * reported zero captions on a film full of them. What distinguishes a band with captions from a
 * band without is simply that one has ink in it. Measured on those films the band carries 9.3 to
 * 42.9, and the same band painted flat carries 0.42, so the floor sits well clear of both.
 */
export const CAPTION_BAND_MIN_CONTRAST = 4;

function captionBandContrast(frame: TextArtifactFrame, band: ExcludedBand): number {
  const top = Math.max(0, Math.min(frame.height - 1, Math.floor(band.topRatio * frame.height)));
  const bottom = Math.max(top + 1, Math.min(frame.height, Math.ceil(band.bottomRatio * frame.height)));
  let total = 0;
  let rows = 0;
  for (let y = top; y < bottom; y += 1) {
    const start = y * frame.width;
    let sum = 0;
    for (let x = 0; x < frame.width; x += 1) sum += frame.pixels[start + x];
    const mean = sum / frame.width;
    let variance = 0;
    for (let x = 0; x < frame.width; x += 1) variance += (frame.pixels[start + x] - mean) ** 2;
    total += Math.sqrt(variance / frame.width);
    rows += 1;
  }
  return rows > 0 ? total / rows : 0;
}

/**
 * The positive half of the screen, for footage we made ourselves.
 *
 * A negative screen asks "is there lettering we did not put there", and on our own clay art it
 * answers yes to texture, which is why the rule that protects the channel against third-party
 * footage cannot be applied to our renders. What matters for our own output is the opposite
 * question: the captions must be there, inside the band we recorded. A render that loses its
 * captions, or drifts them out of the band, is the failure worth catching, and a band with no ink
 * in it is exactly that.
 */
export function detectCaptionsInBand(
  frames: readonly TextArtifactFrame[],
  band: ExcludedBand,
  options: { minShare?: number; minContrast?: number } = {},
): CaptionBandReport {
  const minShare = options.minShare ?? CAPTION_BAND_MIN_SHARE;
  const minContrast = options.minContrast ?? CAPTION_BAND_MIN_CONTRAST;
  const valid = frames.filter(frameIsValid);
  if (valid.length === 0) {
    return {
      passed: false,
      reasons: ["no readable frames were sampled for the caption band check"],
      framesWithCaptionsInBand: 0,
      totalFrames: frames.length,
      minShare,
    };
  }
  let inBand = 0;
  for (const frame of valid) {
    if (captionBandContrast(frame, band) >= minContrast) inBand += 1;
  }
  const share = inBand / valid.length;
  const reasons: string[] = [];
  if (share < minShare) {
    reasons.push(
      inBand + " of " + valid.length + " sampled frames carry captions inside the recorded band " +
      "(" + band.topRatio.toFixed(2) + "-" + band.bottomRatio.toFixed(2) + "); " +
      "a render must keep its captions in that band",
    );
  }
  return { passed: reasons.length === 0, reasons, framesWithCaptionsInBand: inBand, totalFrames: valid.length, minShare };
}

/** Returns the strongest text-band score for one frame, 0 when nothing looks like lettering. */
export function scoreFrameForTextArtifacts(frame: TextArtifactFrame): number {
  return analyzeFrameForTextArtifacts(frame)?.score ?? 0;
}

/** Screens sampled frames and fails closed with a reason a reviewer can act on. */
export function detectBurnedInText(
  frames: readonly TextArtifactFrame[],
  options: { mode?: TextArtifactMode; excludedBands?: readonly ExcludedBand[] } = {},
): TextArtifactReport {
  const mode: TextArtifactMode = options.mode ?? "provider";
  const valid = frames.filter(frameIsValid);
  const reasons: string[] = [];
  const warnings: string[] = [];
  if (valid.length === 0) {
    return {
      passed: false,
      reasons: ["no readable frames were sampled for the burned-in text screen"],
      warnings,
      framesWithText: 0,
      totalFrames: frames.length,
      worstScore: 0,
      worstRunCount: 0,
      mode,
    };
  }
  let framesWithText = 0;
  let worstScore = 0;
  let worstRunCount = 0;
  for (const frame of valid) {
    const finding = analyzeFrameForTextArtifacts(frame, { excludedBands: options.excludedBands });
    if (!finding) continue;
    framesWithText += 1;
    if (finding.score > worstScore) {
      worstScore = finding.score;
      worstRunCount = finding.runCount;
    }
  }
  const ratio = framesWithText / valid.length;
  const findingText =
    framesWithText + " of " + valid.length + " sampled frames carry lettering-shaped strokes (" +
    TEXT_ARTIFACT_ENGINE_VERSION + ")";
  if (mode === "provider") {
    if (ratio >= LIMITS.maxFramesWithTextRatio) {
      reasons.push(findingText + "; a render must not ship burned-in or garbled text");
    }
  } else if (ratio >= LIMITS.templateBlockFramesRatio && worstRunCount >= LIMITS.templateBlockRunCount) {
    reasons.push(findingText + "; a render must not ship burned-in or garbled text");
  } else if (ratio > 0) {
    warnings.push(
      findingText + "; the picture is an audited project template background, so this is a shape " +
      "coincidence and does not block the render",
    );
  }
  return {
    passed: reasons.length === 0,
    reasons,
    warnings,
    framesWithText,
    totalFrames: valid.length,
    worstScore,
    worstRunCount,
    mode,
  };
}
