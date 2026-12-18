import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { scorePosterGlyphs, type PosterGlyphReport, type PosterFrame } from "@/features/videos/services/poster-glyph-gate";

const execFileAsync = promisify(execFile);

/**
 * The last gate before a video goes public.
 *
 * The render-time gates only cover rows queued after they landed, and they score one
 * frame; a master can be clean at three seconds and boxes at the end card. So the
 * publish path samples the actual video it is about to send, at the start, the middle
 * and the end, and refuses to publish on a glyph failure.
 *
 * It is deliberately narrow about what counts as failure. A tofu sample blocks the
 * row. A network error, a 503 from the CDN or a decode hiccup does not: that is not
 * evidence of unreadable text, and stopping the publisher over a transient error
 * would be worse than the defect this guards. Those are retried once and then
 * reported as unverified, and the row publishes as it would have without the gate.
 */

export type GlyphSample = { label: "start" | "middle" | "end"; seconds: number };

export type GlyphGateResult =
  | { status: "ok"; samples: { label: string; seconds: number; report: PosterGlyphReport }[] }
  | { status: "tofu"; sample: GlyphSample; report: PosterGlyphReport }
  | { status: "unverified"; reason: string; failed: string[] };

/** Start, middle and end of the video, in the order they are checked. */
export function glyphSamplePoints(durationSeconds: number): GlyphSample[] {
  const duration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0;
  if (duration < 1.5) return [{ label: "start", seconds: Math.max(0, duration / 2) }];
  const start = Math.min(1, duration * 0.1);
  const middle = duration / 2;
  const end = Math.max(start + 0.1, duration - 0.6);
  const points: GlyphSample[] = [
    { label: "start", seconds: Number(start.toFixed(2)) },
    { label: "middle", seconds: Number(middle.toFixed(2)) },
    { label: "end", seconds: Number(end.toFixed(2)) },
  ];
  return points;
}

export async function checkPublishedVideoGlyphs(options: {
  durationSeconds: number;
  extract: (seconds: number) => Promise<PosterFrame>;
}): Promise<GlyphGateResult> {
  const scored: { label: string; seconds: number; report: PosterGlyphReport }[] = [];
  const failed: string[] = [];
  for (const point of glyphSamplePoints(options.durationSeconds)) {
    let frame: PosterFrame | null = null;
    let lastError = "";
    for (let attempt = 0; attempt < 2 && !frame; attempt += 1) {
      try {
        frame = await options.extract(point.seconds);
      } catch (error) {
        lastError = error instanceof Error ? error.message : String(error);
      }
    }
    if (!frame) {
      failed.push(point.label + " (" + lastError.slice(0, 160) + ")");
      continue;
    }
    const report = scorePosterGlyphs(frame);
    if (report.tofu) return { status: "tofu", sample: point, report };
    scored.push({ label: point.label, seconds: point.seconds, report });
  }
  if (failed.length) {
    return { status: "unverified", reason: "could not read " + failed.length + " sample(s)", failed };
  }
  return { status: "ok", samples: scored };
}

/** Read one frame of a remote or local video as raw grayscale, with no image library. */
export async function extractVideoFrameGray(options: {
  videoUrl: string;
  seconds: number;
  width: number;
  height: number;
  signal?: AbortSignal;
}): Promise<PosterFrame> {
  const { stdout } = await execFileAsync(
    "ffmpeg",
    [
      "-v", "error", "-nostdin",
      "-ss", options.seconds.toFixed(2),
      "-i", options.videoUrl,
      "-frames:v", "1",
      "-vf", "scale=" + options.width + ":" + options.height,
      "-f", "rawvideo", "-pix_fmt", "gray",
      "-",
    ],
    { maxBuffer: 16 * 1024 * 1024, encoding: "buffer" as never, signal: options.signal },
  );
  const bytes = new Uint8Array(stdout as unknown as Buffer);
  const expected = options.width * options.height;
  if (bytes.length < expected) {
    throw new Error("frame at " + options.seconds.toFixed(2) + "s came back short: " + bytes.length + " of " + expected + " bytes");
  }
  return { width: options.width, height: options.height, gray: bytes.subarray(0, expected) };
}

export async function readVideoDurationSeconds(videoUrl: string, signal?: AbortSignal): Promise<number> {
  const { stdout } = await execFileAsync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", videoUrl],
    { maxBuffer: 1024 * 1024, signal },
  );
  const duration = Number(String(stdout).trim());
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error("could not read a duration for " + videoUrl);
  }
  return duration;
}

export type PublishedGlyphGateOutcome = { blocked: false; note?: string } | { blocked: true; reason: string };

/**
 * A gate that is blind on every row looks exactly like a gate that passes every row.
 *
 * If the extractor is broken - the runner cannot reach the CDN, ffprobe fails on
 * every remote read - then every row comes back unverified and publishes, and the
 * only trace is a log line that repeats itself until nobody reads it. So consecutive
 * unverified rows are counted, and the third one fails the run instead of publishing
 * quietly. A verified row, or a row that actually caught boxes, resets the count:
 * either one proves the extractor is reading pixels.
 */
export const PUBLISHED_GLYPH_GATE_BLIND_LIMIT = 3;
let consecutiveUnverified = 0;

export function publishedGlyphGateState(): { consecutiveUnverified: number } {
  return { consecutiveUnverified };
}

export function resetPublishedGlyphGateState(): void {
  consecutiveUnverified = 0;
}

/**
 * The call the publish path makes. Blocks only on a glyph failure, reports anything
 * else loudly and lets the publish continue.
 */
export async function guardPublishedVideoGlyphs(options: {
  videoId: string;
  videoUrl: string;
  log?: (line: string) => void;
  durationSeconds?: number;
  readDuration?: (url: string) => Promise<number>;
  extract?: (seconds: number) => Promise<PosterFrame>;
}): Promise<PublishedGlyphGateOutcome> {
  const log = options.log ?? ((line: string) => console.error(line));
  let duration = options.durationSeconds;
  try {
    if (!duration) duration = await (options.readDuration ?? readVideoDurationSeconds)(options.videoUrl);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    log("[glyph-gate] video " + options.videoId + ": duration unreadable, publishing unverified: " + reason.slice(0, 200));
    return countUnverified(log, "duration unreadable: " + reason.slice(0, 160));
  }
  const extract = options.extract ?? ((seconds: number) => extractVideoFrameGray({ videoUrl: options.videoUrl, seconds, width: 360, height: 640 }));
  let result: GlyphGateResult;
  try {
    result = await checkPublishedVideoGlyphs({ durationSeconds: duration, extract });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    log("[glyph-gate] video " + options.videoId + ": gate error, publishing unverified: " + reason.slice(0, 200));
    return countUnverified(log, "gate error: " + reason.slice(0, 160));
  }
  if (result.status === "tofu") {
    consecutiveUnverified = 0; // it read pixels, so the extractor works
    const reason =
      "video " + options.videoId + " rendered boxes instead of Arabic at the " + result.sample.label +
      " sample (" + result.sample.seconds.toFixed(2) + "s): " + result.report.boxRow +
      " identical boxes on one line, " + result.report.lineShare + " of it. Not publishing.";
    log("[glyph-gate] BLOCKED " + reason);
    return { blocked: true, reason };
  }
  if (result.status === "unverified") {
    log("[glyph-gate] video " + options.videoId + ": " + result.reason + ", publishing unverified: " + result.failed.join("; "));
    return countUnverified(log, result.failed.join("; ").slice(0, 240));
  }
  consecutiveUnverified = 0; // at least one sample was read and scored
  return { blocked: false };
}

function countUnverified(log: (line: string) => void, detail: string): PublishedGlyphGateOutcome {
  consecutiveUnverified += 1;
  if (consecutiveUnverified < PUBLISHED_GLYPH_GATE_BLIND_LIMIT) {
    return { blocked: false, note: "unverified" };
  }
  const message =
    "glyph gate is blind: " + consecutiveUnverified + " consecutive rows could not be read (" + detail +
    "). This is the gate stopping the run on purpose, not an infrastructure fault: the extractor is broken, not the videos. " +
    "Check that ffmpeg and ffprobe are on the runner and that the video URLs are reachable from it. " +
    "Publishing blind is worse than not publishing, so this run stops here.";
  log("[glyph-gate] BLIND " + message);
  consecutiveUnverified = 0;
  throw new Error(message);
}
