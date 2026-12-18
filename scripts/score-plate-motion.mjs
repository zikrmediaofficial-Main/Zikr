#!/usr/bin/env node
/**
 * Scores a background plate by how much the picture actually changes under the full-frame drift.
 *
 * The measurement that decided the look: the same drift scored 20% on a flat night sky and 85% on a
 * textured street. So a plate is not usable because it is pretty, it is usable because the drift moves
 * pixels on it. This renders the drift over the plate and reports the share of consecutive frame pairs
 * that differ by more than 3/255, which is the number the winners were measured at (78%).
 *
 *   npx tsx scripts/score-plate-motion.mjs public/clay-sets/*.png
 */
import { execFileSync } from "node:child_process";

const ZOOM_STEP = 0.006;
const ZOOM_MAX = 1.3;
const FRAMES = 12;
const W = 1080;
const H = 1920;
const SAMPLE_W = 270;
const SAMPLE_H = 480;

export function driftFilter() {
  return [
    `scale=${W}:${H}:force_original_aspect_ratio=increase`,
    `crop=${W}:${H}`,
    "setsar=1",
    `zoompan=z='min(1+${ZOOM_STEP}*on,${ZOOM_MAX})':x='(iw-iw/zoom)*(0.30+0.40*min(on/300,1))':y='(ih-ih/zoom)*(0.45+0.10*min(on/300,1))':d=1:s=${W}x${H}:fps=30`,
    `scale=${SAMPLE_W}:${SAMPLE_H}`,
    "format=gray",
  ].join(",");
}

/** Mean absolute difference between consecutive frames, as the share of pairs over 3/255. */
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
  return {
    share: frames.length > 1 ? over / (frames.length - 1) : 0,
    median: diffs.length ? diffs[Math.floor(diffs.length / 2)] : 0,
  };
}

function framesOf(path) {
  // With --duration the frames are spread across a whole film of that length, because the drift has to
  // last as long as the film does: a plate that moves for its first second and then stops is the same
  // frozen card an inch further in.
  const totalFrames = durationSeconds > 0 ? Math.round(durationSeconds * 30) : FRAMES;
  const raw = execFileSync("ffmpeg", [
    "-v", "error", "-loop", "1", "-framerate", "30", "-i", path,
    "-vf", driftFilter(), "-frames:v", String(totalFrames), "-f", "rawvideo", "-",
  ], { maxBuffer: 512 * 1024 * 1024 });
  const size = SAMPLE_W * SAMPLE_H;
  const all = [];
  for (let offset = 0; offset + size <= raw.length; offset += size) all.push(raw.subarray(offset, offset + size));
  if (durationSeconds <= 0) return all;
  const picked = [];
  for (let i = 0; i < FRAMES; i += 1) {
    const index = Math.min(all.length - 1, Math.round((i + 0.5) * all.length / FRAMES));
    picked.push(all[index]);
  }
  return picked;
}

// tsx rewrites import.meta.url to the loader's own path, so the file name is the reliable test.
const runDirectly = (process.argv[1] ?? "").endsWith("score-plate-motion.mjs");
const args = process.argv.slice(2);
const durationIndex = args.indexOf("--duration");
const durationSeconds = durationIndex >= 0 ? Number(args[durationIndex + 1]) : 0;
const paths = args.filter((arg, index) => !arg.startsWith("--") && (durationIndex < 0 || index !== durationIndex + 1));
if (!runDirectly) {
  // imported by the test: the functions above are the point, not the command line
} else if (paths.length === 0) {
  console.error("usage: npx tsx scripts/score-plate-motion.mjs <plate.png>...");
  process.exit(2);
}
const results = [];
for (const path of runDirectly ? paths : []) {
  try {
    const { share, median } = scoreFrames(framesOf(path));
    results.push({ path, share, median });
    console.log(`${(share * 100).toFixed(0).padStart(3)}%  median ${median.toFixed(2).padStart(5)}  ${path}`);
  } catch (error) {
    console.log(`  ?   failed: ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
const usable = results.filter((r) => r.share >= 0.5).length;
console.log(`\n${usable} of ${results.length} plates move at 50% or better (the winners measured 78%).`);
