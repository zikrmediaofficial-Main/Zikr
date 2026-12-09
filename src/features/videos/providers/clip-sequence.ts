import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * A single approved clip is about eight seconds. Looping it for a two-minute episode reads as
 * a still image: the P08 frame-diversity check flagged exactly that on 2026-12-02 ("video
 * barely changes over time"). Cutting between distinct approved clips gives the render real
 * shot changes without leaving the reviewed library. `CLIP_SEQUENCE_MAX_SHOTS` lives in
 * clip-library.ts, next to the selection rule it bounds.
 */
export const CLIP_SEQUENCE_MIN_SHOTS = 3;

/** Sequence only makes sense for multi-clip provider results; everything else is untouched. */
export function shouldBuildClipSequence(
  provider: string | null | undefined,
  videoUrls: readonly string[] | null | undefined,
): boolean {
  return provider === "clip_library" && Array.isArray(videoUrls) && videoUrls.length > 1;
}

/**
 * ffmpeg arguments that normalise every clip to the render's frame size and join them into
 * one silent sequence. The renderer loops this file with `-stream_loop -1`, so the loop point
 * becomes a cut between shots instead of a freeze.
 */
export function buildClipSequenceArgs(input: {
  inputPaths: readonly string[];
  width: number;
  height: number;
  outputPath: string;
}): string[] {
  const { inputPaths, width, height, outputPath } = input;
  if (inputPaths.length < 2) throw new Error("a clip sequence needs at least two clips");
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 2 || height < 2) {
    throw new Error("clip sequence needs an integer frame size");
  }

  const args: string[] = ["-y"];
  for (const path of inputPaths) args.push("-i", path);

  const normalize = (index: number) =>
    `[${index}:v]scale=${width}:${height}:force_original_aspect_ratio=increase,` +
    `crop=${width}:${height},fps=30,setsar=1[v${index}]`;
  const filters = [
    ...inputPaths.map((_, index) => normalize(index)),
    `${inputPaths.map((_, index) => `[v${index}]`).join("")}concat=n=${inputPaths.length}:v=1:a=0[out]`,
  ].join(";");

  args.push(
    "-filter_complex", filters,
    "-map", "[out]",
    "-an",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-pix_fmt", "yuv420p", "-r", "30",
    "-movflags", "+faststart",
    outputPath,
  );
  return args;
}

/** Build the sequence file the renderer will loop. Returns its path. */
export async function buildClipSequence(input: {
  tempDir: string;
  inputPaths: readonly string[];
  width: number;
  height: number;
  signal?: AbortSignal;
}): Promise<string> {
  const outputPath = `${input.tempDir}/clip-sequence.mp4`;
  const args = buildClipSequenceArgs({
    inputPaths: input.inputPaths,
    width: input.width,
    height: input.height,
    outputPath,
  });
  await execFileAsync("ffmpeg", args, { maxBuffer: 4 * 1024 * 1024, signal: input.signal });
  return outputPath;
}
