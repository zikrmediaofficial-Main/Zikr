#!/usr/bin/env node
/**
 * Render a topic's scene shelf from recipes, and write the recipe table the store ingests.
 *
 * A scene is a recipe: a clay plate, a camera move, an exposure breath, grain, and how many seconds it
 * runs. The table is what gets committed; the clip is what the recipe produces, rendered here for
 * measurement and published to Cloudinary for the shelf, but never committed - a clip is reproducible
 * from its recipe, so the recipe is the artefact and the file is the output.
 *
 * The table this writes is the input to `ingest-scenes.mjs`, which is the same script for a shelf of
 * fifteen clips and a shelf of a hundred and twenty-three.
 *
 * Usage:
 *   node scripts/background-store/scenes.mjs --topic adhkar            # render, measure, write the table
 *   node scripts/background-store/scenes.mjs --topic adhkar --only adhkar-street-push
 *   node scripts/background-store/scenes.mjs --topic adhkar --sheet     # contact sheet of first frames
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { renderScene, WIDTH, HEIGHT, FPS } from "./render-scene.mjs";

const ROOT = process.cwd();
const FLOOR = 50; // percent frame change, the picker's own floor on this scale
const CHROMA_FLOOR = 0.08;
const SECONDS = 5;

/** The scene shelves, by topic. Each entry is a recipe, not a picture. */
const TOPICS = {
  adhkar: [
    { id: "adhkar-street-lamps", plate: "set-02-town-street", move: "sway-gentle", breath: 0.016, subject: "city", mood: "calm", timeOfDay: "night" },
    { id: "adhkar-street-push", plate: "set-02-town-street", move: "push", breath: 0.014, subject: "city", mood: "reflective", timeOfDay: "night" },
    { id: "adhkar-gate-dusk", plate: "set-03-town-gate", move: "pull", breath: 0.012, subject: "city", mood: "hope", timeOfDay: "dusk" },
    { id: "adhkar-gate-sway", plate: "set-03-town-gate", move: "sway-gentle", breath: 0.014, subject: "city", mood: "calm", timeOfDay: "dusk" },
    { id: "adhkar-room-lamp", plate: "set-08-interior-room", move: "push", breath: 0.022, subject: "interior", mood: "warmth", timeOfDay: "day" },
    { id: "adhkar-room-sway", plate: "set-08-interior-room", move: "sway-gentle", breath: 0.024, subject: "interior", mood: "calm", timeOfDay: "day" },
    { id: "adhkar-well-morning", plate: "set-10-well-palms", move: "pan-lr", breath: 0.010, subject: "water", mood: "hope", timeOfDay: "dawn" },
    { id: "adhkar-well-sway", plate: "set-10-well-palms", move: "sway-gentle", breath: 0.012, subject: "water", mood: "calm", timeOfDay: "day" },
    { id: "adhkar-camp-fire", plate: "set-09-night-camp", move: "push", breath: 0.026, subject: "desert", mood: "warmth", timeOfDay: "night" },
    { id: "adhkar-camp-sway", plate: "set-09-night-camp", move: "sway-gentle", breath: 0.028, subject: "desert", mood: "awe", timeOfDay: "night" },
    { id: "adhkar-sea-night", plate: "set-01-night-sea", move: "sway-gentle", breath: 0.014, subject: "water", mood: "awe", timeOfDay: "night" },
    { id: "adhkar-trench-dusk", plate: "set-11-trench-line", move: "pan-rl", breath: 0.010, subject: "ruins", mood: "solemn", timeOfDay: "dusk" },
  ],
  // The plates of batch 1, wired: two moves each, so a plate becomes scenes a film can draw.
  // The family travels with the row; a film never mixes two.
  plates: [
    { id: "adhkar-lane-paper-sway", plate: "media/background-store/plates/adhkar-lane-paper-night.jpg", family: "paper-cut", topic: "adhkar", move: "sway-gentle", breath: 0.016, subject: "city", mood: "calm", timeOfDay: "night" },
    { id: "adhkar-lane-paper-push", plate: "media/background-store/plates/adhkar-lane-paper-night.jpg", family: "paper-cut", topic: "adhkar", move: "push", breath: 0.014, subject: "city", mood: "reflective", timeOfDay: "night" },
    { id: "adhkar-room-niche-push", plate: "media/background-store/plates/adhkar-room-lamp-niche.jpg", family: "clay", topic: "adhkar", move: "push", breath: 0.022, subject: "interior", mood: "warmth", timeOfDay: "night" },
    { id: "adhkar-room-niche-sway", plate: "media/background-store/plates/adhkar-room-lamp-niche.jpg", family: "clay", topic: "adhkar", move: "sway-gentle", breath: 0.024, subject: "interior", mood: "calm", timeOfDay: "night" },
    { id: "story-courtyard-night-push", plate: "media/background-store/plates/seerah-mosque-courtyard-night.jpg", family: "clay", topic: "story", move: "push", breath: 0.020, subject: "city", mood: "solemn", timeOfDay: "night" },
    { id: "story-courtyard-night-pan", plate: "media/background-store/plates/seerah-mosque-courtyard-night.jpg", family: "clay", topic: "story", move: "pan-lr", breath: 0.012, subject: "city", mood: "reflective", timeOfDay: "night" },
    { id: "quran-gate-dusk-pull", plate: "media/background-store/plates/quran-gate-dusk.jpg", family: "paper-cut", topic: "quran", move: "pull", breath: 0.012, subject: "city", mood: "hope", timeOfDay: "dusk" },
    { id: "quran-gate-dusk-sway", plate: "media/background-store/plates/quran-gate-dusk.jpg", family: "paper-cut", topic: "quran", move: "sway-gentle", breath: 0.014, subject: "city", mood: "calm", timeOfDay: "dusk" },
    { id: "hadith-trench-night-sway", plate: "media/background-store/plates/hadith-trench-night.jpg", family: "clay", topic: "hadith", move: "sway-gentle", breath: 0.020, subject: "ruins", mood: "solemn", timeOfDay: "night" },
    { id: "hadith-trench-night-pan", plate: "media/background-store/plates/hadith-trench-night.jpg", family: "clay", topic: "hadith", move: "pan-lr", breath: 0.014, subject: "ruins", mood: "solemn", timeOfDay: "night" },
    { id: "general-courtyard-painted-push", plate: "media/background-store/plates/painted-courtyard-night.jpg", family: "painted", topic: "general", move: "push", breath: 0.018, subject: "city", mood: "calm", timeOfDay: "night" },
    { id: "general-courtyard-painted-sway", plate: "media/background-store/plates/painted-courtyard-night.jpg", family: "painted", topic: "general", move: "sway-gentle", breath: 0.016, subject: "city", mood: "reflective", timeOfDay: "night" },
    { id: "general-room-painted-push", plate: "media/background-store/plates/painted-room-niche-night.jpg", family: "painted", topic: "general", move: "push", breath: 0.020, subject: "interior", mood: "warmth", timeOfDay: "night" },
    { id: "general-room-painted-sway", plate: "media/background-store/plates/painted-room-niche-night.jpg", family: "painted", topic: "general", move: "sway-gentle", breath: 0.022, subject: "interior", mood: "calm", timeOfDay: "night" },
    { id: "general-shore-painted-push", plate: "media/background-store/plates/painted-shore-moonlight.jpg", family: "painted", topic: "general", move: "push", breath: 0.014, subject: "water", mood: "calm", timeOfDay: "night" },
    { id: "general-shore-painted-pan", plate: "media/background-store/plates/painted-shore-moonlight.jpg", family: "painted", topic: "general", move: "pan-lr", breath: 0.012, subject: "water", mood: "reflective", timeOfDay: "night" },
    { id: "general-rooftop-painted-push", plate: "media/background-store/plates/painted-rooftop-night.jpg", family: "painted", topic: "general", move: "push", breath: 0.016, subject: "city", mood: "reflective", timeOfDay: "night" },
    { id: "general-rooftop-painted-pan", plate: "media/background-store/plates/painted-rooftop-night.jpg", family: "painted", topic: "general", move: "pan-lr", breath: 0.012, subject: "city", mood: "calm", timeOfDay: "night" },
    // The kids family: daylight, one sun, a place a child can name. Judged by the kids variant of the
    // checker, not the night tests - see check-plate.mjs --family kids.
    { id: "kids-classroom-day-push", plate: "media/background-store/plates/kids-classroom-day.jpg", family: "kids", topic: "kids", move: "push", breath: 0.012, subject: "interior", mood: "warmth", timeOfDay: "day" },
    { id: "kids-classroom-day-sway", plate: "media/background-store/plates/kids-classroom-day.jpg", family: "kids", topic: "kids", move: "sway-gentle", breath: 0.014, subject: "interior", mood: "calm", timeOfDay: "day" },
    { id: "kids-garden-day-push", plate: "media/background-store/plates/kids-garden-day.jpg", family: "kids", topic: "kids", move: "push", breath: 0.012, subject: "field", mood: "hope", timeOfDay: "day" },
    { id: "kids-garden-day-pan", plate: "media/background-store/plates/kids-garden-day.jpg", family: "kids", topic: "kids", move: "pan-lr", breath: 0.010, subject: "field", mood: "calm", timeOfDay: "day" },
    { id: "kids-playground-day-push", plate: "media/background-store/plates/kids-playground-day.jpg", family: "kids", topic: "kids", move: "push", breath: 0.012, subject: "city", mood: "hope", timeOfDay: "day" },
    { id: "kids-playground-day-sway", plate: "media/background-store/plates/kids-playground-day.jpg", family: "kids", topic: "kids", move: "sway-gentle", breath: 0.014, subject: "city", mood: "calm", timeOfDay: "day" },
    { id: "kids-shore-morning-push", plate: "media/background-store/plates/kids-shore-morning.jpg", family: "kids", topic: "kids", move: "push", breath: 0.012, subject: "water", mood: "hope", timeOfDay: "day" },
    { id: "kids-shore-morning-pan", plate: "media/background-store/plates/kids-shore-morning.jpg", family: "kids", topic: "kids", move: "pan-lr", breath: 0.010, subject: "water", mood: "calm", timeOfDay: "day" },
    { id: "kids-bedroom-day-push", plate: "media/background-store/plates/kids-bedroom-day.jpg", family: "kids", topic: "kids", move: "push", breath: 0.012, subject: "interior", mood: "warmth", timeOfDay: "day" },
    { id: "kids-bedroom-day-sway", plate: "media/background-store/plates/kids-bedroom-day.jpg", family: "kids", topic: "kids", move: "sway-gentle", breath: 0.014, subject: "interior", mood: "calm", timeOfDay: "day" },
    // Kept on the owner's reading: the checker cannot see canopy light, and the record says so rather than
    // pretending the plate passed. The pan is what moves it; the push came back under the motion floor.
    { id: "kids-forest-path-pan", plate: "media/background-store/plates/kids-forest-path.jpg", family: "kids", topic: "kids", move: "pan-lr", breath: 0.010, subject: "forest", mood: "hope", timeOfDay: "day" },
    { id: "kids-kitchen-day-push", plate: "media/background-store/plates/kids-kitchen-day.jpg", family: "kids", topic: "kids", move: "push", breath: 0.012, subject: "interior", mood: "warmth", timeOfDay: "day" },
    { id: "kids-kitchen-day-sway", plate: "media/background-store/plates/kids-kitchen-day.jpg", family: "kids", topic: "kids", move: "sway-gentle", breath: 0.014, subject: "interior", mood: "calm", timeOfDay: "day" },
    { id: "kids-mosque-courtyard-day-pan", plate: "media/background-store/plates/kids-mosque-courtyard-day.jpg", family: "kids", topic: "kids", move: "pan-lr", breath: 0.010, subject: "mosque", mood: "calm", timeOfDay: "day" },
    { id: "kids-mosque-courtyard-day-push", plate: "media/background-store/plates/kids-mosque-courtyard-day.jpg", family: "kids", topic: "kids", move: "push", breath: 0.012, subject: "mosque", mood: "hope", timeOfDay: "day" },
    { id: "kids-reading-corner-day-push", plate: "media/background-store/plates/kids-reading-corner-day.jpg", family: "kids", topic: "kids", move: "push", breath: 0.012, subject: "interior", mood: "calm", timeOfDay: "day" },
    { id: "kids-reading-corner-day-sway", plate: "media/background-store/plates/kids-reading-corner-day.jpg", family: "kids", topic: "kids", move: "sway-gentle", breath: 0.014, subject: "interior", mood: "warmth", timeOfDay: "day" },
    { id: "kids-space-moon-push", plate: "media/background-store/plates/kids-space-moon.jpg", family: "kids", topic: "kids", move: "push", breath: 0.010, subject: "sky", mood: "awe", timeOfDay: "night" },
    { id: "kids-space-moon-pan", plate: "media/background-store/plates/kids-space-moon.jpg", family: "kids", topic: "kids", move: "pan-lr", breath: 0.010, subject: "sky", mood: "awe", timeOfDay: "night" },
    { id: "kids-rainy-window-push", plate: "media/background-store/plates/kids-rainy-window.jpg", family: "kids", topic: "kids", move: "push", breath: 0.012, subject: "interior", mood: "calm", timeOfDay: "day" },
    { id: "kids-rainy-window-sway", plate: "media/background-store/plates/kids-rainy-window.jpg", family: "kids", topic: "kids", move: "sway-gentle", breath: 0.014, subject: "interior", mood: "warmth", timeOfDay: "day" },
    { id: "kids-night-bedroom-pan", plate: "media/background-store/plates/kids-night-bedroom-lamp.jpg", family: "kids", topic: "kids", move: "pan-lr", breath: 0.010, subject: "interior", mood: "calm", timeOfDay: "night" },
    { id: "kids-night-bedroom-sway", plate: "media/background-store/plates/kids-night-bedroom-lamp.jpg", family: "kids", topic: "kids", move: "sway-gentle", breath: 0.014, subject: "interior", mood: "warmth", timeOfDay: "night" },
    { id: "painted-harbour-night-pan", plate: "media/background-store/plates/painted-harbour-night.jpg", family: "painted", topic: "general", move: "pan-lr", breath: 0.010, subject: "water", mood: "calm", timeOfDay: "night" },
    { id: "painted-harbour-night-sway", plate: "media/background-store/plates/painted-harbour-night.jpg", family: "painted", topic: "general", move: "sway-gentle", breath: 0.012, subject: "water", mood: "calm", timeOfDay: "night" },
    { id: "painted-desert-campfire-night-pan", plate: "media/background-store/plates/painted-desert-campfire-night.jpg", family: "painted", topic: "general", move: "pan-lr", breath: 0.010, subject: "desert", mood: "awe", timeOfDay: "night" },
    { id: "painted-desert-campfire-night-sway", plate: "media/background-store/plates/painted-desert-campfire-night.jpg", family: "painted", topic: "general", move: "sway-gentle", breath: 0.012, subject: "desert", mood: "warmth", timeOfDay: "night" },
    { id: "painted-arcade-night-pan", plate: "media/background-store/plates/painted-arcade-night.jpg", family: "painted", topic: "general", move: "pan-lr", breath: 0.010, subject: "mosque", mood: "reflective", timeOfDay: "night" },
    { id: "painted-arcade-night-sway", plate: "media/background-store/plates/painted-arcade-night.jpg", family: "painted", topic: "general", move: "sway-gentle", breath: 0.012, subject: "mosque", mood: "calm", timeOfDay: "night" },
    { id: "painted-cave-lantern-night-pan", plate: "media/background-store/plates/painted-cave-lantern-night.jpg", family: "painted", topic: "general", move: "pan-lr", breath: 0.010, subject: "cave", mood: "awe", timeOfDay: "night" },
    { id: "painted-cave-lantern-night-sway", plate: "media/background-store/plates/painted-cave-lantern-night.jpg", family: "painted", topic: "general", move: "sway-gentle", breath: 0.012, subject: "cave", mood: "calm", timeOfDay: "night" },
    { id: "painted-ruins-lantern-night-pan", plate: "media/background-store/plates/painted-ruins-lantern-night.jpg", family: "painted", topic: "general", move: "pan-lr", breath: 0.010, subject: "ruins", mood: "reflective", timeOfDay: "night" },
    { id: "painted-ruins-lantern-night-sway", plate: "media/background-store/plates/painted-ruins-lantern-night.jpg", family: "painted", topic: "general", move: "sway-gentle", breath: 0.012, subject: "ruins", mood: "awe", timeOfDay: "night" },
    { id: "painted-street-lantern-night-pan", plate: "media/background-store/plates/painted-street-lantern-night.jpg", family: "painted", topic: "general", move: "pan-lr", breath: 0.010, subject: "street", mood: "calm", timeOfDay: "night" },
    { id: "painted-street-lantern-night-sway", plate: "media/background-store/plates/painted-street-lantern-night.jpg", family: "painted", topic: "general", move: "sway-gentle", breath: 0.012, subject: "street", mood: "warmth", timeOfDay: "night" },
    { id: "painted-interior-lamp-night-pan", plate: "media/background-store/plates/painted-interior-lamp-night.jpg", family: "painted", topic: "general", move: "pan-lr", breath: 0.010, subject: "interior", mood: "calm", timeOfDay: "night" },
    { id: "painted-interior-lamp-night-sway", plate: "media/background-store/plates/painted-interior-lamp-night.jpg", family: "painted", topic: "general", move: "sway-gentle", breath: 0.012, subject: "interior", mood: "warmth", timeOfDay: "night" },
    { id: "painted-mountain-window-night-pan", plate: "media/background-store/plates/painted-mountain-window-night.jpg", family: "painted", topic: "general", move: "pan-lr", breath: 0.010, subject: "mountain", mood: "awe", timeOfDay: "night" },
    { id: "painted-mountain-window-night-sway", plate: "media/background-store/plates/painted-mountain-window-night.jpg", family: "painted", topic: "general", move: "sway-gentle", breath: 0.012, subject: "mountain", mood: "reflective", timeOfDay: "night" },
  ],
};

const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const topic = arg("--topic", "");
const only = arg("--only", null);
const sheet = args.includes("--sheet");
const scenes = TOPICS[topic];
if (!scenes) {
  console.error(`scenes.mjs: no scene shelf for topic "${topic}". Known: ${Object.keys(TOPICS).join(", ")}`);
  process.exit(2);
}

const OUT_DIR = path.join("/tmp/bg-scenes", topic);
const TABLE = path.join(ROOT, "scripts/background-store", `scenes-${topic}.json`);
mkdirSync(OUT_DIR, { recursive: true });

function probe(file) {
  const raw = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height,r_frame_rate,duration", "-show_entries", "format=duration,size", "-of", "json", file], { encoding: "utf8" });
  const j = JSON.parse(raw);
  const s = (j.streams || [])[0] || {};
  const [num, den] = String(s.r_frame_rate || "0/1").split("/").map(Number);
  return { width: Number(s.width) || 0, height: Number(s.height) || 0, fps: den ? Math.round((num / den) * 100) / 100 : 0, duration: Number(s.duration || (j.format || {}).duration) || 0, bytes: Number((j.format || {}).size) || 0 };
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

const platePath = (name) => {
  // A plate given as a repo path is used as it stands. The plates made for the store live outside
  // media/clay-sets because they belong to their own family, and a family is a directory, not a note.
  if (name.includes("/")) {
    if (!existsSync(path.join(ROOT, name))) throw new Error("no plate file at " + name);
    return name;
  }
  const file = execFileSync("bash", ["-lc", `ls ${ROOT}/media/clay-sets | grep '${name}' | head -1`], { encoding: "utf8" }).trim();
  if (!file) throw new Error("no plate file for " + name);
  return path.join("media/clay-sets", file);
};

const rows = [];
for (const scene of scenes) {
  if (only && scene.id !== only) continue;
  const plate = platePath(scene.plate);
  const recipe = { plate, move: scene.move, breath: scene.breath, grain: 4, seconds: SECONDS };
  const output = path.join(OUT_DIR, scene.id + ".mp4");
  // A re-run resumes: the render is deterministic, so an existing file is measured rather than redrawn.
  if (existsSync(output) && statSync(output).size > 100 * 1024 && !args.includes("--force")) {
    console.log(`skip    ${scene.id}  already rendered`);
  } else {
    renderScene(recipe, output, ROOT);
  }
  const info = probe(output);
  const m = motion(output);
  const c = chroma(output);
  const refused = m.changingPairs < FLOOR ? `motion ${m.changingPairs}% under the ${FLOOR}% floor` : c < CHROMA_FLOOR ? `chroma ${c} under the ${CHROMA_FLOOR} floor` : null;
  rows.push({
    id: scene.id, topic: scene.topic ?? topic, family: scene.family, subject: scene.subject, mood: scene.mood, timeOfDay: scene.timeOfDay,
    recipe, fileSeconds: Math.round(info.duration * 100) / 100, bytes: statSync(output).size,
    sha256: createHash("sha256").update(readFileSync(output)).digest("hex"),
    delivery: { width: info.width, height: info.height, fps: info.fps },
    motion: { ...m, floor: FLOOR }, chroma: { meanSaturation: c, floor: CHROMA_FLOOR }, refusal: refused,
  });
  console.log(`${refused ? "REFUSED" : "ok     "} ${scene.id}  motion ${m.changingPairs}%  chroma ${c}  ${Math.round(statSync(output).size / 1024)}kB  ${info.duration.toFixed(2)}s`);
}

if (!only) {
  writeFileSync(TABLE, JSON.stringify({ version: 1, topic, renderedAt: new Date().toISOString(), scenes: rows }, null, 2) + "\n");
  console.log(`table: ${path.relative(ROOT, TABLE)} (${rows.length} scenes)`);
}

if (sheet) {
  const tmp = path.join(OUT_DIR, "sheet");
  mkdirSync(tmp, { recursive: true });
  const tiles = rows.filter((r) => !r.refusal).map((r, i) => {
    const out = path.join(tmp, String(i).padStart(2, "0") + ".png");
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", "2.5", "-i", path.join(OUT_DIR, r.id + ".mp4"), "-frames:v", "1", out]);
    return out;
  });
  const list = path.join(tmp, "list.txt");
  writeFileSync(list, tiles.map((t) => `file '${t}'`).join("\n") + "\n");
  const cols = 4, n = Math.ceil(tiles.length / cols);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-vf", `scale=270:480,tile=${cols}x${n}`, "-frames:v", "1", path.join(OUT_DIR, "contact-sheet.png")]);
  console.log("sheet: " + path.join(OUT_DIR, "contact-sheet.png"));
}

const refused = rows.filter((r) => r.refusal);
console.log(`scenes ${rows.length}, refused ${refused.length}`);
for (const r of refused) console.log(`  refused ${r.id}: ${r.refusal}`);
