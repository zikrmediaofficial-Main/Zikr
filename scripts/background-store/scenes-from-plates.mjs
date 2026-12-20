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
if (!family) {
  console.error("usage: scenes-from-plates.mjs --family <family> [--limit N]");
  process.exit(2);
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
    const row = {
      id,
      topic: "general",
      family,
      subject: "place",
      mood,
      timeOfDay: "night",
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
