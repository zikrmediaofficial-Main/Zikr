#!/usr/bin/env node
/**
 * Build the background store from scripts/background-store/sources.json.
 *
 * For every pick: download the source file, probe it, produce the 1080x1920 delivery
 * copy, measure how much the frame actually changes, and write one manifest entry.
 * The manifest is the only thing the film code reads; the clips themselves are
 * production-only and are staged outside the repo (see docs/background-store.md).
 *
 *   node scripts/background-store/build.mjs                # build into $BG_STORE_DIR (default /tmp/bgstore)
 *   node scripts/background-store/build.mjs --only bg-dune-golden
 *   node scripts/background-store/build.mjs --manifest-only
 *
 * The download is deliberately serial and slow (one file at a time, with a pause):
 * this is a handful of clips from a free library, not a scrape of it.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SOURCES = path.join(ROOT, "scripts/background-store/sources.json");
const CLAY = path.join(ROOT, "src/features/videos/data/clay-set-library.json");
const MANIFEST = process.env.BG_MANIFEST || path.join(ROOT, "src/features/videos/data/background-store.json");
const STORE = process.env.BG_STORE_DIR || "/tmp/bgstore";
const OUT = path.join(STORE, "clips");
const RAW = path.join(STORE, "raw");

const W = 1080;
const H = 1920;
const FPS = 30;
const CLIP_SECONDS = 8;
const START_AT = 1; // skip the first second: some sources open on a fade

const args = process.argv.slice(2);
const only = args.includes("--only") ? args[args.indexOf("--only") + 1] : null;
const sliceArg = args.includes("--slice") ? args[args.indexOf("--slice") + 1] : null;
const manifestOnly = args.includes("--manifest-only");

function sh(cmd, argv) {
  return execFileSync(cmd, argv, { maxBuffer: 32 * 1024 * 1024, encoding: "utf8" });
}

function probe(file) {
  const raw = sh("ffprobe", [
    "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height,r_frame_rate,duration,codec_name",
    "-show_entries", "format=duration", "-of", "json", file,
  ]);
  const j = JSON.parse(raw);
  const s = (j.streams || [])[0] || {};
  const [num, den] = String(s.r_frame_rate || "0/1").split("/").map(Number);
  return {
    width: Number(s.width) || 0,
    height: Number(s.height) || 0,
    fps: den ? Math.round((num / den) * 100) / 100 : 0,
    duration: Number(s.duration || (j.format || {}).duration) || 0,
    codec: s.codec_name || null,
  };
}

/**
 * How much the delivered clip actually changes frame to frame, which is the number the
 * render cares about: a plate that scores low makes a still-looking film. Frames are
 * sampled at 5 fps at thumbnail size, converted to grey, and compared pixel by pixel
 * in 0-255 units. `changingPairs` is the share of adjacent pairs whose mean absolute
 * difference clears 2.0; `medianDiff` is the middle pair.
 */
function motionScore(file) {
  const w = 160;
  const h = 284;
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-i", file, "-vf", `fps=5,scale=${w}:${h},format=gray`, "-f", "rawvideo", "-"],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  const frameSize = w * h;
  const count = Math.floor(raw.length / frameSize);
  if (count < 3) return { frames: count, medianDiff: 0, changingPairs: 0, meanDiff: 0 };
  const diffs = [];
  for (let i = 1; i < count; i += 1) {
    let sum = 0;
    const a = i * frameSize;
    const b = (i - 1) * frameSize;
    for (let p = 0; p < frameSize; p += 1) sum += Math.abs(raw[a + p] - raw[b + p]);
    diffs.push(sum / frameSize);
  }
  const sorted = [...diffs].sort((x, y) => x - y);
  const median = sorted[Math.floor(sorted.length / 2)];
  const mean = diffs.reduce((t, v) => t + v, 0) / diffs.length;
  const changing = diffs.filter((d) => d >= 2).length / diffs.length;
  return {
    frames: count,
    medianDiff: Math.round(median * 100) / 100,
    meanDiff: Math.round(mean * 100) / 100,
    changingPairs: Math.round(changing * 1000) / 10,
  };
}

function download(url, dest) {
  if (existsSync(dest) && statSync(dest).size > 100000) return false;
  sh("curl", ["-sS", "--fail", "-A", "ZikrBackgroundStore/1.0", "--max-time", "300", "-o", dest, url]);
  if (!existsSync(dest) || statSync(dest).size < 100000) throw new Error(`download produced no usable file: ${url}`);
  return true;
}

/** Vertical delivery: native 9:16 is re-encoded as-is; 16:9 is centre-cropped and upscaled. */
function encodeVertical(input, output) {
  const source = probe(input);
  const nativeVertical = source.height > source.width;
  const vf = nativeVertical
    ? `scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1,fps=${FPS}`
    : `crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=${W}:${H}:flags=lanczos,unsharp=5:5:0.35:5:5:0,setsar=1,fps=${FPS}`;
  sh("ffmpeg", [
    "-y", "-v", "error",
    "-ss", String(START_AT), "-i", input, "-t", String(CLIP_SECONDS),
    "-vf", vf,
    "-an",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
    "-maxrate", "6M", "-bufsize", "12M",
    "-pix_fmt", "yuv420p", "-r", String(FPS),
    "-movflags", "+faststart",
    "-metadata", "title=ZIKR background store",
    output,
  ]);
  const cropWidth = nativeVertical ? source.width : Math.round((source.height * 9) / 16);
  return {
    source,
    nativeVertical,
    upscaleFactor: Math.round((W / cropWidth) * 100) / 100,
    cropStrategy: nativeVertical ? "none" : "centre",
  };
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function buildClip(pick, source) {
  const rawPath = path.join(RAW, `${pick.slug}.mp4`);
  const outPath = path.join(OUT, `${pick.id}.mp4`);
  const fetched = download(pick.fileUrl, rawPath);
  if (fetched) execFileSync("sleep", ["2"]);
  const enc = encodeVertical(rawPath, outPath);
  const delivered = probe(outPath);
  const motion = motionScore(outPath);
  return {
    id: pick.id,
    kind: "video",
    category: "coverr-real",
    subject: pick.subject,
    mood: pick.mood,
    timeOfDay: pick.timeOfDay,
    orientation: "vertical",
    aspect: "9:16",
    durationSeconds: delivered.duration,
    loops: false,
    native: {
      width: enc.source.width,
      height: enc.source.height,
      fps: enc.source.fps,
      aspect: enc.nativeVertical ? "9:16" : "16:9",
    },
    delivery: {
      width: delivered.width,
      height: delivered.height,
      fps: delivered.fps,
      cropStrategy: enc.cropStrategy,
      upscaleFactor: enc.upscaleFactor,
      // A 16:9 plate loses two thirds of its width in a 9:16 crop. This says, per clip,
      // whether what the crop keeps is still the thing the clip is about.
      subjectPreservedInCrop: pick.cropSubject === "preserved",
      cropNote: pick.note,
    },
    motion,
    source: {
      site: source.site,
      pageUrl: pick.pageUrl,
      fileUrl: pick.fileUrl,
      title: pick.sourceTitle,
      fetchedAt: new Date().toISOString(),
    },
    licence: source.licence,
    destinations: ["film"],
    storage: {
      // Filled by publish-cloudinary.mjs. Until then the clip exists only in staging.
      cloudinary: { publicId: null, delivery: "authenticated", url: null },
      staging: { path: outPath, sha256: sha256(outPath), bytes: statSync(outPath).size },
    },
  };
}

/** Clay plates measured under the store's 7% push at 720x1280 for 5 s, 2026-12-18. */
const CLAY_MOTION = {
  "clay-set-01": { frames: 21, medianDiff: 2.75, changingPairs: 100 },
  "clay-set-02": { frames: 21, medianDiff: 3.06, changingPairs: 100 },
  "clay-set-03": { frames: 21, medianDiff: 2.92, changingPairs: 100 },
  "clay-set-04": { frames: 21, medianDiff: 3.0, changingPairs: 100 },
  "clay-set-05": { frames: 21, medianDiff: 2.72, changingPairs: 100 },
  "clay-set-06": { frames: 21, medianDiff: 1.62, changingPairs: 15 },
  "clay-set-07": { frames: 21, medianDiff: 1.31, changingPairs: 0 },
  "clay-set-08": { frames: 21, medianDiff: 2.38, changingPairs: 80 },
  "clay-set-09": { frames: 21, medianDiff: 2.83, changingPairs: 100 },
  "clay-set-10": { frames: 21, medianDiff: 4.15, changingPairs: 100 },
  "clay-set-11": { frames: 21, medianDiff: 2.97, changingPairs: 100 },
};

function clayClips() {
  const library = JSON.parse(readFileSync(CLAY, "utf8"));
  const subjectFor = {
    "set-01": ["water", "night"],
    "set-02": ["city", "night"],
    "set-03": ["city", "night"],
    "set-04": ["water", "day"],
    "set-05": ["desert", "day"],
    "set-06": ["interior", "still"],
    "set-07": ["sky", "day"],
    "set-08": ["interior", "still"],
    "set-09": ["desert", "night"],
    "set-10": ["desert", "day"],
    "set-11": ["city", "day"],
  };
  return library.environments.map((env) => {
    const [subject, timeOfDay] = subjectFor[env.id] ?? ["interior", "day"];
    return {
      id: `clay-${env.id}`,
      kind: "image",
      category: "clay",
      subject,
      mood: "still",
      timeOfDay,
      orientation: "vertical",
      aspect: env.width / env.height > 0.5 && env.width / env.height < 0.6 ? "9:16" : "3:5",
      durationSeconds: null,
      loops: false,
      native: { width: env.width, height: env.height, fps: null, aspect: "3:5" },
      delivery: {
        width: 1080,
        height: 1920,
        fps: 30,
        cropStrategy: "scale",
        upscaleFactor: Math.round((1080 / env.width) * 100) / 100,
        subjectPreservedInCrop: true,
        cropNote: "Generated at 941x1672 and scaled to 1080x1920 by the renderer.",
      },
      // Measured 2026-12-18 under the store's own 7% push (measure.py --push), because a still
      // plate has no motion of its own. Kept here rather than only in the manifest so a rebuild
      // cannot quietly turn a measured plate back into an unmeasured one.
      motion: CLAY_MOTION[`clay-${env.id}`] || null,
      source: {
        site: "own generation",
        pageUrl: "docs/clay-set-library.md",
        fileUrl: env.source_file,
        title: env.title_en,
        fetchedAt: library.generated_at,
      },
      licence: {
        name: "Own work - generated for the prophets-clay series",
        url: "docs/clay-set-library.md",
        readOn: "2026-12-18",
        commercialUse: true,
        attributionRequired: false,
        redistribution: "allowed",
        restrictions: ["Objects, places and light only: no human figure of any kind in any frame."],
        whyItMatters: "Generated on our own budget, so there is no third-party right to argue about.",
      },
      destinations: ["film", "public"],
      storage: {
        cloudinary: {
          publicId: env.cloudinary_public_id ?? null,
          delivery: "upload",
          url: env.cloudinary_url ?? null,
        },
        repo: { path: env.source_file, sha256: env.sha256 ?? null },
      },
    };
  });
}

const sources = JSON.parse(readFileSync(SOURCES, "utf8"));
mkdirSync(OUT, { recursive: true });
mkdirSync(RAW, { recursive: true });

const previous = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, "utf8")) : null;
const previousById = new Map(((previous && previous.clips) || []).map((c) => [c.id, c]));

let clips = [];
if (!manifestOnly) {
  let picks = only ? sources.picks.filter((p) => p.id === only) : sources.picks;
  if (sliceArg) {
    const [index, total] = sliceArg.split("/").map(Number);
    const size = Math.ceil(picks.length / total);
    picks = picks.slice((index - 1) * size, index * size);
  }
  for (const pick of picks) {
    const entry = buildClip(pick, sources.source);
    // Keep any storage that a previous publish run recorded.
    const old = previousById.get(entry.id);
    if (old && old.storage && old.storage.cloudinary && old.storage.cloudinary.publicId) {
      entry.storage.cloudinary = old.storage.cloudinary;
    }
    clips.push(entry);
    console.log(
      `${entry.id.padEnd(26)} ${entry.subject.padEnd(9)} ${String(entry.motion.changingPairs).padStart(5)}% changing  ` +
        `median ${entry.motion.medianDiff}  upscale ${entry.delivery.upscaleFactor}x  ${(entry.storage.staging.bytes / 1e6).toFixed(1)}MB`,
    );
  }
}

const clay = clayClips();
const clayIds = new Set(clay.map((c) => c.id));
const untouched = ((previous && previous.clips) || []).filter(
  (c) => !clayIds.has(c.id) && !clips.some((n) => n.id === c.id),
);
/**
 * The render's real constraint is frame change: a plate that does not change looks like a
 * still behind a moving caption. Bands are stated on this store's own scale (share of
 * adjacent 5 fps thumbnail frames differing by 2.0+ grey levels), which is NOT the scale
 * the film QA reports use, so the two numbers are never compared directly.
 */
function band(clip) {
  if (!clip.motion) return "n/a";
  const pct = clip.motion.changingPairs;
  if (pct < 25) return "low";
  if (pct < 60) return "medium";
  return "high";
}

const byId = new Map();
for (const clip of [...clips, ...untouched, ...clay]) byId.set(clip.id, clip);
const allClips = [...byId.values()]
  .map((clip) => ({ ...clip, motionBand: band(clip) }))
  .sort((a, b) => (a.category + a.subject + a.id).localeCompare(b.category + b.subject + b.id));

const vocabulary = {
  mood: ["still", "awe", "warmth", "night", "dawn", "storm", "calm", "reflective", "solemn", "hope"],
  subject: ["desert", "water", "sky", "mountain", "mosque", "city", "interior", "forest", "cave", "ruins", "street", "field"],
  timeOfDay: ["dawn", "day", "dusk", "night"],
};

const counts = {};
for (const c of allClips) counts[c.subject] = (counts[c.subject] || 0) + 1;

const manifest = {
  version: "background-store-v1",
  // Clips held out of the pool by apply-floor.py stay on the record for audit.
  excluded: (previous && previous.excluded) || [],
  motionFloor: (previous && previous.motionFloor) || null,
  generatedAt: new Date().toISOString(),
  delivery: { width: W, height: H, fps: FPS, codec: "h264", crf: 20, audio: "none", clipSeconds: CLIP_SECONDS },
  vocabulary,
  destinations: {
    film: "May be used to render a finished film. The clip itself is never served publicly.",
    public: "May be published as a raw file (true CC0 or our own work only).",
  },
  counts: {
    total: allClips.length,
    bySubject: counts,
    byBand: allClips.reduce((acc, c) => { acc[c.motionBand] = (acc[c.motionBand] || 0) + 1; return acc; }, {}),
    byCategory: allClips.reduce((acc, c) => { acc[c.category] = (acc[c.category] || 0) + 1; return acc; }, {}),
  },
  pickRule:
    "Default picks exclude motionBand \"low\" (a still-looking plate makes a still-looking film). A topic that wants stillness asks for mood \"still\" and may use them. Every pick must also have subjectPreservedInCrop true.",
  categories: [
    {
      id: "clay",
      label: "Clay sets (generated)",
      destinations: ["film", "public"],
      licence: "Own work, generated for the prophets-clay series",
      storage: "In the repo at public/clay-sets and on Cloudinary (upload delivery).",
    },
    {
      id: "coverr-real",
      label: "Real footage (Coverr)",
      destinations: ["film"],
      licence: "Coverr License - commercial use, no attribution, no redistribution of the raw file",
      storage: "Private staging, then Cloudinary authenticated delivery. Never in the public repo.",
    },
    {
      id: "cc0-abstract",
      label: "CC0 abstract loops",
      destinations: ["film", "public"],
      licence: "CC0 1.0",
      storage: "Anywhere; the only shelf that could back a public browse surface.",
    },
  ],
  clips: allClips,
};

writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n", "utf8");
console.log(`\nmanifest: ${path.relative(ROOT, MANIFEST)}  clips=${allClips.length}`);
console.log(`by subject: ${Object.entries(counts).map(([k, v]) => `${k}:${v}`).join(" ")}`);
