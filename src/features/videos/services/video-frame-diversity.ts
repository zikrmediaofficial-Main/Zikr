import { createHash } from "node:crypto";

export type SampledFrame = { timeSeconds: number; pixels: number[] };

export type FrameDiversityReport = {
  frameCount: number;
  meanAdjacentDifference: number;
  minAdjacentDifference: number;
  nearDuplicateFrames: number;
  blankFrames: number;
  blackFrames: number;
  invalidFrames: number;
  meanBrightness: number;
  passed: boolean;
  reasons: string[];
  /** Template mode only: findings that are recorded but do not block. */
  warnings?: string[];
};

export type MediaMeasurements = {
  /** Mean luminance (0-255) of the frame at 0s, the poster a viewer sees before anything moves. */
  firstFrameLuma?: number;
  /** Share of consecutive sampled frames that are not near-duplicates, 0 to 1. */
  motionShare?: number;
};

/**
 * The media gate's two numbers, from a report that already measured the frames.
 *
 * `motionShare` is the complement of the near-duplicate ratio over consecutive samples: the QA already
 * counts how many adjacent pairs are near-identical, and the gate asks what share moves. A film with a
 * single sample has no pairs and therefore no measurement, not a share of 1.
 */
export function mediaMeasurements(
  report: Pick<FrameDiversityReport, "frameCount" | "nearDuplicateFrames">,
  firstFrameLuma: number | null,
): MediaMeasurements {
  const pairs = Math.max(0, report.frameCount - 1);
  const measurements: MediaMeasurements = {};
  if (firstFrameLuma !== null && Number.isFinite(firstFrameLuma)) {
    measurements.firstFrameLuma = Math.round(firstFrameLuma * 10) / 10;
  }
  if (pairs > 0) {
    const moving = Math.max(0, pairs - report.nearDuplicateFrames);
    measurements.motionShare = Math.round((moving / pairs) * 1000) / 1000;
  }
  return measurements;
}

export type VideoMediaFacts = {
  videoCodec: string;
  audioCodec: string;
  width: number;
  height: number;
  frameRate: number;
  durationSeconds: number;
  sizeBytes: number;
  audioMeanVolumeDb: number;
  audioPeakVolumeDb: number;
  containerFormat: string;
};

export const FRAME_DIVERSITY_LIMITS = {
  minFrames: 4,
  nearDuplicateBelow: 0.004,
  blankSpreadBelow: 6,
  blackMeanBelow: 8,
  maxNearDuplicateRatio: 0.5,
  maxBlankFrames: 0,
  maxBlackFrames: 0,
  minMeanAdjacentDifference: 0.01,
  expectedPixelsPerFrame: 256,
  templateMaxBlankOrBlackRatio: 0.5,
} as const;

function difference(a: number[], b: number[]): number {
  const n = FRAME_DIVERSITY_LIMITS.expectedPixelsPerFrame;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += Math.abs(a[i] - b[i]);
  return sum / n / 255;
}

function spread(pixels: number[]): number {
  const sorted = [...pixels].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length * 0.8)] - sorted[Math.floor(sorted.length * 0.2)];
}

function frameIsValid(frame: SampledFrame): boolean {
  return Boolean(
    frame &&
    Number.isFinite(frame.timeSeconds) &&
    frame.timeSeconds >= 0 &&
    Array.isArray(frame.pixels) &&
    frame.pixels.length === FRAME_DIVERSITY_LIMITS.expectedPixelsPerFrame &&
    frame.pixels.every((value) => Number.isInteger(value) && value >= 0 && value <= 255),
  );
}

/** Measures blank/black frames and near-duplicate consecutive samples. */
export function measureFrameDiversity(
  frames: SampledFrame[],
  options: { mode?: "strict" | "template" } = {},
): FrameDiversityReport {
  const L = FRAME_DIVERSITY_LIMITS;
  const reasons: string[] = [];
  const invalidFrames = frames.filter((frame) => !frameIsValid(frame)).length;
  const validFrames = frames.filter(frameIsValid);

  if (frames.length < L.minFrames) reasons.push(`only ${frames.length} frames sampled, need ${L.minFrames}`);
  if (invalidFrames > 0) reasons.push(`${invalidFrames} malformed sampled frames`);
  for (let i = 1; i < validFrames.length; i++) {
    if (validFrames[i].timeSeconds <= validFrames[i - 1].timeSeconds) {
      reasons.push("sample timestamps must be strictly increasing");
      break;
    }
  }

  const blankFrames = validFrames.filter((frame) => spread(frame.pixels) < L.blankSpreadBelow).length;
  const blackFrames = validFrames.filter(
    (frame) => frame.pixels.reduce((sum, value) => sum + value, 0) / frame.pixels.length <= L.blackMeanBelow,
  ).length;
  const diffs: number[] = [];
  for (let i = 1; i < validFrames.length; i++) diffs.push(difference(validFrames[i - 1].pixels, validFrames[i].pixels));
  const nearDuplicateFrames = diffs.filter((value) => value < L.nearDuplicateBelow).length;
  const mean = diffs.length ? diffs.reduce((sum, value) => sum + value, 0) / diffs.length : 0;
  const min = diffs.length ? Math.min(...diffs) : 0;
  const brightness = validFrames.length
    ? validFrames.reduce(
        (sum, frame) => sum + frame.pixels.reduce((frameSum, value) => frameSum + value, 0) / frame.pixels.length,
        0,
      ) / validFrames.length
    : 0;

  const strictReasons: string[] = [];
  if (blankFrames > L.maxBlankFrames) strictReasons.push(`${blankFrames} flat or blank frames`);
  if (blackFrames > L.maxBlackFrames) strictReasons.push(`${blackFrames} near-black frames`);
  if (diffs.length && nearDuplicateFrames / diffs.length > L.maxNearDuplicateRatio) {
    strictReasons.push("most adjacent frames are near duplicates");
  }
  if (diffs.length && mean < L.minMeanAdjacentDifference) strictReasons.push("video barely changes over time");

  // Template renders are dark text-on-background compositions: at 16x16 grayscale they
  // legitimately look flat, dark and slow. They only fail when most sampled frames are
  // blank or black. The softer findings are kept as warnings for review.
  let warnings: string[] | undefined;
  if (options.mode === "template") {
    const total = Math.max(1, validFrames.length);
    if (blankFrames / total > L.templateMaxBlankOrBlackRatio) reasons.push(`${blankFrames} of ${total} frames are flat or blank`);
    if (blackFrames / total > L.templateMaxBlankOrBlackRatio) reasons.push(`${blackFrames} of ${total} frames are near-black`);
    warnings = strictReasons;
  } else {
    reasons.push(...strictReasons);
  }

  return {
    frameCount: frames.length,
    meanAdjacentDifference: Number(mean.toFixed(4)),
    minAdjacentDifference: Number(min.toFixed(4)),
    nearDuplicateFrames,
    blankFrames,
    blackFrames,
    invalidFrames,
    meanBrightness: Number(brightness.toFixed(2)),
    passed: reasons.length === 0,
    reasons,
    ...(warnings ? { warnings } : {}),
  };
}

export const VIDEO_FRAME_DIVERSITY_ENGINE = "zikr_video_frame_diversity";
export const VIDEO_FRAME_DIVERSITY_VERSION = "2026-11-28-p08-v2";

export type QaSnapshot = {
  engine: string;
  version: string;
  canaryId: string;
  createdAt: string;
  media: VideoMediaFacts | null;
  report: FrameDiversityReport;
  /**
   * The duration envelope this snapshot was measured with. It is not part of the digest, so a
   * snapshot written before the envelope existed still verifies; a reader may only widen as far
   * as mediaDurationLimitFor allows, which is why a tampered value cannot open a hole.
   */
  /**
   * The two numbers the media gate measures a film by: the luminance of the frame at 0s, and the share
   * of consecutive samples that move. Not part of the digest, like `envelope`, so a snapshot written
   * before they were recorded still verifies. A number that was not measured is absent rather than
   * zero: a zero luma is a black first frame, which is a finding, and a missing measurement is a
   * different fact that the gate must refuse rather than read as a finding.
   */
  measurements?: MediaMeasurements;
  envelope?: {
    maxDurationSeconds: number;
    /**
     * The length class the row declared, or "unknown" when it declared none. Not part of the digest,
     * like the envelope itself, so an older snapshot still verifies; a reader can then tell a film
     * measured as a short from one measured as a short because nobody said otherwise.
     */
    lengthClass?: "short" | "long" | "unknown";
  };
  /**
   * Which text screen measured this render: the negative screen for third-party footage, or the
   * positive caption-band assertion for our own art. Recorded so a later reader can tell which
   * question was asked rather than assuming the stricter one was.
   */
  textScreen?: "provider-negative" | "own-caption-positive";
  digest: string;
};

/** The envelope every ordinary render is measured against. */
export const MEDIA_MAX_DURATION_SECONDS = 135;
/**
 * Long-form films are a product, not a defect: the prophet-story episodes run 231-247 seconds and
 * are published. A cap written for template shorts rejected them by construction, so a long-form
 * render is measured against this limit instead, and nothing else is.
 */
export const MEDIA_MAX_LONG_FORM_SECONDS = 300;

/** The only widening a snapshot may ask for: exactly the long-form limit, never an arbitrary one. */
export function mediaDurationLimitFor(envelope: unknown): number {
  const value = envelope && typeof envelope === "object"
    ? Number((envelope as { maxDurationSeconds?: unknown }).maxDurationSeconds)
    : Number.NaN;
  return value === MEDIA_MAX_LONG_FORM_SECONDS ? MEDIA_MAX_LONG_FORM_SECONDS : MEDIA_MAX_DURATION_SECONDS;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as object).sort().map((key) =>
      `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`,
    ).join(",")}}`;
  }
  const encoded = JSON.stringify(value);
  return encoded === undefined ? "null" : encoded;
}

/** SHA-256 binds the report and ffprobe facts; keep the digest outside the edited report for audit comparison. */
export function createQaSnapshot(
  canaryId: string,
  report: FrameDiversityReport,
  createdAt = new Date().toISOString(),
  media: VideoMediaFacts | null = null,
): QaSnapshot {
  if (typeof canaryId !== "string" || !canaryId.trim() || canaryId.length > 120) {
    throw new TypeError("A non-empty canary ID up to 120 characters is required.");
  }
  if (!Number.isFinite(Date.parse(createdAt))) throw new TypeError("QA snapshot timestamp is invalid.");
  const payload = { engine: VIDEO_FRAME_DIVERSITY_ENGINE, version: VIDEO_FRAME_DIVERSITY_VERSION, canaryId, createdAt, media, report };
  const digest = createHash("sha256").update(canonical(payload)).digest("hex");
  return { ...payload, digest };
}

export function verifyQaSnapshot(snapshot: QaSnapshot): boolean {
  try {
    if (
      !snapshot ||
      typeof snapshot !== "object" ||
      typeof snapshot.digest !== "string" ||
      !/^[a-f0-9]{64}$/.test(snapshot.digest)
    ) return false;
    if (
      typeof snapshot.engine !== "string" || !snapshot.engine.trim() ||
      typeof snapshot.version !== "string" || !snapshot.version.trim()
    ) return false;
    const payload = {
      engine: snapshot.engine,
      version: snapshot.version,
      canaryId: snapshot.canaryId,
      createdAt: snapshot.createdAt,
      media: snapshot.media ?? null,
      report: snapshot.report,
    };
    return createHash("sha256").update(canonical(payload)).digest("hex") === snapshot.digest;
  } catch {
    return false;
  }
}

export function parseVolumeDetectOutput(output: string): { meanVolumeDb: number; peakVolumeDb: number } | null {
  const meanMatch = output.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
  const peakMatch = output.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
  if (!meanMatch || !peakMatch) return null;
  const meanVolumeDb = Number(meanMatch[1]);
  const peakVolumeDb = Number(peakMatch[1]);
  if (!Number.isFinite(meanVolumeDb) || !Number.isFinite(peakVolumeDb)) return null;
  return { meanVolumeDb, peakVolumeDb };
}

export function isVideoMediaFactsValid(
  value: unknown,
  maxDurationSeconds: number = MEDIA_MAX_DURATION_SECONDS,
): value is VideoMediaFacts {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const facts = value as Record<string, unknown>;
  return (
    facts.videoCodec === "h264" &&
    facts.audioCodec === "aac" &&
    Number.isInteger(facts.width) && Number(facts.width) >= 720 && Number(facts.width) <= 3840 &&
    Number.isInteger(facts.height) && Number(facts.height) >= 720 && Number(facts.height) <= 3840 &&
    Number.isFinite(facts.frameRate) && Number(facts.frameRate) >= 15 && Number(facts.frameRate) <= 60 &&
    Number.isFinite(facts.durationSeconds) && Number(facts.durationSeconds) > 0 &&
      Number(facts.durationSeconds) <= maxDurationSeconds &&
    Number.isSafeInteger(facts.sizeBytes) && Number(facts.sizeBytes) >= 1024 && Number(facts.sizeBytes) <= 50 * 1024 * 1024 &&
    typeof facts.containerFormat === "string" && facts.containerFormat.split(",").some((name) => name === "mp4" || name === "mov") &&
    Number.isFinite(facts.audioMeanVolumeDb) && Number(facts.audioMeanVolumeDb) > -55 &&
    Number.isFinite(facts.audioPeakVolumeDb) && Number(facts.audioPeakVolumeDb) < -0.1 &&
    Number(facts.audioMeanVolumeDb) <= Number(facts.audioPeakVolumeDb)
  );
}
