/**
 * How a rendered clip is measured: motion and chroma.
 *
 * One definition, two callers - scenes.mjs for the hand-written shelves and scenes-from-plates.mjs for the
 * shelves derived from a family's plates. They used to be local to scenes.mjs, and importing that file ran
 * its whole main body; a shared module is the fix that does not need a guard.
 */
import { execFileSync } from "node:child_process";

export function motion(file) {
  const w = 160, h = 284, size = w * h;
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `fps=5,scale=${w}:${h},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 64 * 1024 * 1024 });
  const count = Math.floor(raw.length / size);
  if (count < 3) return { frames: count, medianDiff: 0, changingPairs: 0 };
  const diffs = [];
  for (let i = 1; i < count; i += 1) {
    let sum = 0; const a = i * size, b = (i - 1) * size;
    for (let p = 0; p < size; p += 1) sum += Math.abs(raw[a + p] - raw[b + p]);
    diffs.push(sum / size);
  }
  const sorted = [...diffs].sort((x, y) => x - y);
  const changing = diffs.filter((d) => d >= 2.0).length;
  return { frames: count, medianDiff: Math.round(sorted[Math.floor(sorted.length / 2)] * 100) / 100, changingPairs: Math.round((changing / diffs.length) * 1000) / 10 };
}

export function chroma(file) {
  const w = 160, h = 284, pixels = w * h;
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", `fps=2,scale=${w}:${h},format=rgb24`, "-f", "rawvideo", "-"], { maxBuffer: 64 * 1024 * 1024 });
  const frames = Math.floor(raw.length / (pixels * 3));
  let total = 0, samples = 0;
  for (let f = 0; f < frames; f += 1) {
    const base = f * pixels * 3;
    for (let p = 0; p < pixels; p += 7) {
      const r = raw[base + p * 3], g = raw[base + p * 3 + 1], b = raw[base + p * 3 + 2];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      total += max === 0 ? 0 : (max - min) / max; samples += 1;
    }
  }
  return Math.round((total / Math.max(1, samples)) * 1000) / 1000;
}
