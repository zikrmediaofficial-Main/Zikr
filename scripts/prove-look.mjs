#!/usr/bin/env node
/**
 * Render a film the way the renderer does, and measure it the way the winners were measured.
 *
 * This is the harness the full-frame look was proved with, kept in the repository because a number nobody
 * can reproduce is a number nobody should trust. It answers three questions about a film in one run:
 *
 *   how much of the picture moves   share of consecutive frame pairs differing by more than 3/255
 *   how bright the first frame is   luminance, because a black poster frame is what a viewer swipes past
 *   how big the words are           the caption block's height as a share of the frame
 *
 * The shipped card film measured 10%, a black first frame and a 7.6% caption; the full-frame look measures
 * 85% with a lit first frame and a caption near 2% a line. The winners on the channel measure 78%.
 *
 *   npx tsx scripts/prove-look.mjs measure <film.mp4>
 *   npx tsx scripts/prove-look.mjs render <plate.png> <audio.m4a> <caption.ass> <out.mp4> [seconds]
 */
import { execFileSync } from "node:child_process";

export const W = 1080;
export const H = 1920;
const SAMPLE_W = 270;
const SAMPLE_H = 480;

/**
 * The filter chain a full-frame film renders through: the plate fills the frame, the drift moves it, a
 * feathered scrim carries the caption, and the caption itself is drawn by libass from the ASS file.
 */
export function filmFilter({ assPath, fontsDir }) {
  const scrimTop = Math.round(H * 0.7);
  const featherTop = scrimTop - Math.round(H * 0.06);
  return [
    `scale=${W}:${H}:force_original_aspect_ratio=increase`,
    `crop=${W}:${H}`,
    "setsar=1",
    `zoompan=z='min(1+0.006*on,1.3)':x='(iw-iw/zoom)*(0.30+0.40*min(on/300,1))':y='(ih-ih/zoom)*(0.45+0.10*min(on/300,1))':d=1:s=${W}x${H}:fps=30`,
    `drawbox=x=0:y=${featherTop}:w=${W}:h=${scrimTop - featherTop}:color=black@0.2:t=fill`,
    `drawbox=x=0:y=${scrimTop}:w=${W}:h=${H - scrimTop}:color=black@0.5:t=fill`,
    "eq=contrast=1.06:saturation=1.05:brightness=0.00",
    "unsharp=5:5:0.25:5:5:0.0",
    "vignette=PI/5",
    `ass=filename=${assPath}:fontsdir=${fontsDir}`,
    "format=yuv420p",
  ].join(",");
}

export function renderArgs({ plate, audioPath, assPath, fontsDir, outPath, seconds }) {
  return [
    "-y", "-loglevel", "error",
    "-loop", "1", "-framerate", "30", "-i", plate,
    "-i", audioPath,
    "-t", String(seconds),
    "-vf", filmFilter({ assPath, fontsDir }),
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-profile:v", "high",
    "-pix_fmt", "yuv420p", "-r", "30",
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
    outPath,
  ];
}

/** Share of consecutive frame pairs whose mean absolute difference clears 3/255, and the median. */
export function scoreFrames(frames) {
  let over = 0;
  const diffs = [];
  for (let i = 1; i < frames.length; i += 1) {
    let sum = 0;
    for (let p = 0; p < frames[i].length; p += 1) sum += Math.abs(frames[i][p] - frames[i - 1][p]);
    const mean = sum / frames[i].length;
    diffs.push(mean);
    if (mean > 3) over += 1;
  }
  diffs.sort((a, b) => a - b);
  return { share: frames.length > 1 ? over / (frames.length - 1) : 0, median: diffs.length ? diffs[Math.floor(diffs.length / 2)] : 0 };
}

export function measure(path, frameCount = 60) {
  const duration = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path]).toString().trim());
  const frames = [];
  for (let i = 0; i < frameCount; i += 1) {
    const at = (duration * (i + 0.5)) / frameCount;
    const raw = execFileSync("ffmpeg", ["-v", "error", "-ss", at.toFixed(3), "-i", path, "-frames:v", "1", "-vf", `scale=${SAMPLE_W}:${SAMPLE_H},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 8 * 1024 * 1024 });
    frames.push(raw);
  }
  const { share, median } = scoreFrames(frames);
  let firstLuma = 0;
  for (const value of frames[0]) firstLuma += value;
  firstLuma /= frames[0].length || 1;
  return { duration, share, median, firstLuma };
}

/** The caption block's height and position, measured from a frame with the words on it. */
export function captionBox(framePath, threshold = 200) {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", framePath, "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: 32 * 1024 * 1024 });
  const rows = [];
  for (let y = Math.round(H * 0.7); y < H; y += 1) {
    let bright = 0;
    for (let x = 0; x < W; x += 1) if (raw[y * W + x] >= threshold) bright += 1;
    if (bright > 25) rows.push(y);
  }
  if (rows.length === 0) return null;
  const top = rows[0];
  const bottom = rows[rows.length - 1];
  return { top, bottom, heightShare: (bottom - top + 1) / H, fromBottomShare: (H - bottom) / H };
}

const runDirectly = (process.argv[1] ?? "").endsWith("prove-look.mjs");
if (runDirectly) {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === "measure" && rest[0]) {
    console.log(JSON.stringify(measure(rest[0]), null, 1));
  } else if (mode === "render" && rest.length >= 4) {
    const [plate, audioPath, assPath, outPath, secondsArg] = rest;
    const seconds = Number(secondsArg ?? 10);
    execFileSync("ffmpeg", renderArgs({ plate, audioPath, assPath, fontsDir: "public/fonts", outPath, seconds }), { maxBuffer: 16 * 1024 * 1024 });
    console.log(JSON.stringify(measure(outPath), null, 1));
  } else {
    console.error("usage: prove-look.mjs measure <film.mp4> | render <plate.png> <audio> <caption.ass> <out.mp4> [seconds]");
    process.exit(2);
  }
}
