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

export type TextArtifactFinding = { score: number; runCount: number };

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

export function analyzeFrameForTextArtifacts(
  frame: TextArtifactFrame,
  options: { excludedBands?: readonly ExcludedBand[] } = {},
): TextArtifactFinding | null {
  if (!frameIsValid(frame)) return null;
  const { width, height } = frame;
  const rows = measureRows(frame);
  const frameRowDensity = median(rows.map((row) => row.edgeCount));
  const rowThreshold = Math.max(LIMITS.rowEdgeMinimum, Math.floor(width * LIMITS.rowEdgeRatio));
  const maxBandRows = Math.max(LIMITS.minBandRows, Math.floor(height * LIMITS.maxBandRowsRatio));

  let best: TextArtifactFinding | null = null;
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
    const score = bandHeight / height;
    if (!best || score > best.score) best = { score, runCount };
  }
  return best;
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
