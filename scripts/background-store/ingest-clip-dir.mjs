#!/usr/bin/env node
/**
 * Measure a directory of clips and write a scene table for `ingest-scenes.mjs`.
 *
 * This is the path for a shelf that arrives as files rather than as recipes - the 123 recovered
 * procedural clips are the case it was written for. It does not invent metadata: the id comes from the
 * file name, the file's real duration is measured from the file and kept as `fileSeconds`, and the
 * scene's on-screen time stays a separate decision (the sequence's `sceneSeconds`), capped at five.
 *
 * It is idempotent by construction: the table is rebuilt from the files every run, and the ingest merges
 * by id, so running it twice changes nothing and hand-editing nothing is the point.
 *
 * Usage:
 *   node scripts/background-store/ingest-clip-dir.mjs --dir /tmp/recovered --topic quran \
 *     --table scripts/background-store/scenes-recovered.json [--limit 5]
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const dir = arg("--dir", "");
const topic = arg("--topic", "");
const tablePath = arg("--table", "");
const limit = Number(arg("--limit", "0")) || 0;
const releaseTag = arg("--release-tag", "");
const releaseAssetId = Number(arg("--release-asset-id", "0")) || 0;
if (!dir || !topic || !tablePath) {
  console.error("usage: ingest-clip-dir.mjs --dir <clips> --topic <topic> --table <out.json> [--limit N]");
  process.exit(2);
}

const FLOOR = 50;
const files = readdirSync(dir).filter((name) => name.toLowerCase().endsWith(".mp4")).sort().slice(0, limit || undefined);

function probe(file) {
  const raw = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate,duration", "-show_entries", "format=duration", "-of", "json", file], { encoding: "utf8" });
  const j = JSON.parse(raw);
  const s = (j.streams || [])[0] || {};
  const [num, den] = String(s.r_frame_rate || "0/1").split("/").map(Number);
  return { width: Number(s.width) || 0, height: Number(s.height) || 0, fps: den ? Math.round((num / den) * 100) / 100 : 0, duration: Number(s.duration || (j.format || {}).duration) || 0 };
}

function motion(file) {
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

function chroma(file) {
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

/** The file name carries the palette and the motion family: scene-001-night-deep-drift-slow. */
function tags(name) {
  const stem = name.replace(/\.mp4$/i, "");
  const parts = stem.split("-");
  const palette = parts.length > 3 ? `${parts[2]}-${parts[3]}` : parts[2] ?? "unknown";
  const family = parts.length > 4 ? parts.slice(4).join("-") : "unknown";
  return { stem, palette, family };
}

const rows = files.map((name) => {
  const file = path.join(dir, name);
  const info = probe(file);
  const m = motion(file);
  const c = chroma(file);
  const { stem, palette, family } = tags(name);
  return {
    id: stem,
    topic,
    subject: "abstract",
    mood: palette.includes("night") ? "calm" : "warmth",
    timeOfDay: palette.includes("night") ? "night" : "day",
    // No recipe: this file has no generator in the repo. The clip is what survives.
    recipe: null,
    fileSeconds: Math.round(info.duration * 100) / 100,
    bytes: statSync(file).size,
    sha256: createHash("sha256").update(readFileSync(file)).digest("hex"),
    delivery: { width: info.width, height: info.height, fps: info.fps },
    motion: { ...m, floor: FLOOR },
    chroma: { meanSaturation: c, floor: 0.08 },
    refusal: m.changingPairs < FLOOR ? `motion ${m.changingPairs}% under the ${FLOOR}% floor` : null,
    family: arg("--family", "light"),
    recovered: { palette, family, sourceFile: name },
    ...(releaseTag && releaseAssetId ? { release: { tag: releaseTag, assetId: releaseAssetId, file: name } } : {}),
  };
});

writeFileSync(path.join(ROOT, tablePath), JSON.stringify({ version: 1, topic, source: dir, scenes: rows }, null, 2) + "\n");
for (const r of rows) console.log(`${r.refusal ? "REFUSED" : "ok"} ${r.id}  file ${r.fileSeconds}s  motion ${r.motion.changingPairs}%  chroma ${r.chroma.meanSaturation}`);
console.log(`table: ${tablePath} (${rows.length} scenes)`);
