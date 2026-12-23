#!/usr/bin/env node
/**
 * Render, measure and record scenes for every plate in a family.
 *
 * scenes.mjs carries a hand-written list for the shelves that were built by hand. This script derives the
 * list from the plates themselves: two moves per plate, rendered to media/background-store/scenes/, measured
 * the same way scenes.mjs measures, and merged into scenes-plates.json so ingest-scenes, sequences-families
 * and emit-picker-store pick them up without an edit anywhere.
 *
 * Usage: node scripts/background-store/scenes-from-plates.mjs --family ink-wash [--limit N]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { renderScene } from "./render-scene.mjs";
import { motion, chroma } from "./measure.mjs";

const ROOT = process.cwd();
const TABLE = path.join(ROOT, "scripts/background-store/scenes-plates.json");
const OUT = path.join(ROOT, "media/background-store/scenes");
const args = process.argv.slice(2);
const arg = (name, fallback = "") => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
};
const family = arg("--family");
const remeta = args.includes("--remeta");
if (!family && !remeta) {
  console.error("usage: scenes-from-plates.mjs --family <family> [--limit N] | --remeta");
  process.exit(2);
}
// What the picture IS, read from its own name. Every row this script wrote used to claim subject "place" and
// timeOfDay "night" because those were hardcoded defaults, so a morning gate and a night kitchen were
// catalogued identically - the record disagreed with the plate. The plate files are named
// <family>-<noun...>-<hour>, and the hour is a closed set, so the name is the cheapest honest source.
// The subject is mapped onto the vocabulary the catalogue already uses rather than inventing a noun per
// file: a fragmented vocabulary groups nothing.
const HOURS = ["dawn", "morning", "day", "dusk", "night"];
const SUBJECT_BY_NOUN = {
  water: ["harbour", "sea", "river", "well", "stream", "boat", "shore", "pool", "fountain"],
  interior: ["room", "kitchen", "corridor", "threshold", "study", "stair", "stairs", "courtyard", "rooftop", "terrace", "chamber", "hall", "veranda", "niche", "shelf", "workshop", "shop"],
  forest: ["forest", "tree", "orchard", "garden", "grove"],
  sky: ["sky", "cloud", "stars"],
  mountain: ["mountain", "hill", "valley", "ridge", "cliff"],
  desert: ["desert", "dune", "sand"],
  ruins: ["ruin", "ruins", "arch"],
  cave: ["cave", "grotto"],
  field: ["field", "meadow", "farm"],
  street: ["street", "alley", "market", "souk", "lane"],
  mosque: ["mosque", "minaret", "mihrab", "prayer"],
  city: ["city", "town", "rooftops"],
  object: ["lamp", "jug", "basket", "table", "chair", "book", "lantern", "pot", "bowl"],
  landscape: ["landscape", "plain", "horizon"],
};
export function plateMeta(stem) {
  const tokens = String(stem).split("-");
  let timeOfDay = null;
  for (const token of tokens) if (HOURS.includes(token)) timeOfDay = token;
  let subject = null;
  for (const token of tokens) {
    for (const [name, nouns] of Object.entries(SUBJECT_BY_NOUN)) {
      if (nouns.includes(token)) { subject = subject ?? name; }
    }
  }
  return { subject: subject ?? "place", timeOfDay: timeOfDay ?? "night" };
}

const limit = Number(arg("--limit", "0")) || Infinity;
const MOVES = [
  { move: "push", breath: 0.016, mood: "calm" },
  { move: "sway-gentle", breath: 0.014, mood: "reflective" },
];

mkdirSync(OUT, { recursive: true });
const table = JSON.parse(readFileSync(TABLE, "utf8"));
const have = new Map(table.scenes.map((scene) => [scene.id, scene]));
const plates = readdirSync(path.join(ROOT, "media/background-store/plates"))
  .filter((file) => file.startsWith(`${family}-`) && file.endsWith(".jpg"))
  .sort();

if (remeta) {
  // Rewrite the metadata of rows that already exist, without re-rendering anything: the measurement belongs
  // to the picture and does not change because the record was wrong about the hour.
  let changed = 0;
  for (const scene of table.scenes) {
    const stem = path.basename(scene.recipe?.plate ?? "", ".jpg");
    if (!stem) continue;
    const meta = plateMeta(stem);
    if (scene.subject !== meta.subject || scene.timeOfDay !== meta.timeOfDay) {
      scene.subject = meta.subject;
      scene.timeOfDay = meta.timeOfDay;
      changed += 1;
    }
  }
  writeFileSync(TABLE, `${JSON.stringify(table, null, 2)}\n`);
  console.log(`scenes-from-plates: remeta - ${changed} of ${table.scenes.length} row(s) changed`);
  process.exit(0);
}

let rendered = 0;
let refused = 0;
for (const file of plates) {
  if (rendered >= limit) break;
  const stem = path.basename(file, ".jpg");
  for (const { move, breath, mood } of MOVES) {
    const id = `${stem}-${move === "sway-gentle" ? "sway" : move}`;
    if (have.has(id) && have.get(id).repoPath) continue;
    const output = path.join(OUT, `${id}.mp4`);
    // The measurement belongs to the PICTURE, not to the path. A plate re-drawn in place used to keep the
    // numbers of the file it replaced, silently: same path, same scene ids, motion measured on a picture
    // that no longer exists. The hash is what makes a re-draw safe by construction.
    const platePath = `media/background-store/plates/${file}`;
    const plateSha256 = execFileSync("sha256sum", [path.join(ROOT, platePath)], { encoding: "utf8" }).split(" ")[0];
    const recipe = { plate: platePath, plateSha256, move, breath, grain: 4, seconds: 5 };
    renderScene(recipe, output, ROOT);
    const m = motion(output);
    const c = chroma(output);
    const info = JSON.parse(
      execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height,duration", "-show_entries", "format=duration,size", "-of", "json", output], { encoding: "utf8" }),
    );
    const meta = plateMeta(stem);
    const row = {
      id,
      topic: "general",
      family,
      subject: meta.subject,
      mood,
      timeOfDay: meta.timeOfDay,
      recipe,
      fileSeconds: Math.round(Number((info.format || {}).duration || 0) * 10) / 10,
      bytes: Number((info.format || {}).size) || statSync(output).size,
      sha256: execFileSync("sha256sum", [output], { encoding: "utf8" }).split(" ")[0],
      delivery: { width: 1080, height: 1920, fps: 30 },
      motion: { ...m, floor: 50 },
      chroma: { meanSaturation: Math.round(c * 1000) / 1000, floor: 0.08 },
      refusal: m.changingPairs < 50 ? `motion ${m.changingPairs}% under the 50% floor` : c < 0.08 ? `chroma ${c} under the 0.08 floor` : null,
      repoPath: path.relative(ROOT, output),
    };
    if (row.refusal) refused += 1;
    have.set(id, row);
    rendered += 1;
    console.log(`${row.refusal ? "REFUSED" : "ok     "} ${id}  motion ${m.changingPairs}%  chroma ${row.chroma.meanSaturation}`);
  }
}
table.scenes = [...have.values()].sort((a, b) => a.id.localeCompare(b.id));
writeFileSync(TABLE, `${JSON.stringify(table, null, 2)}\n`);
console.log(`scenes-from-plates: ${family} - ${rendered} scenes rendered, ${refused} refused, ${table.scenes.length} in the table`);
