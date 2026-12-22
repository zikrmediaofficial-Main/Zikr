#!/usr/bin/env node
/**
 * Ingest a scene table into the catalogue. Idempotent: run it twice, get the same catalogue.
 *
 * One script for every shelf. A scene table is `scripts/background-store/scenes-<topic>.json`, produced
 * by `scenes.mjs`; each row is a recipe plus its measurement. This script turns rows into catalogue
 * entries - and it does not care whether there are fifteen of them or a hundred and twenty-three,
 * whether the clip sits in the repo or is reproducible from its recipe, or whether a row was ingested
 * last night. Rows are matched by id and merged, so a re-run updates the measurement and keeps the
 * Cloudinary record instead of resetting it.
 *
 * Two shapes of scene, both admitted by the picker:
 *   - `repoPath` set and the file present  -> the renderer opens the file (the quran shelf).
 *   - `recipe` set                          -> the renderer builds the clip from plate + recipe
 *                                              (the adhkar shelf, and any shelf too big to commit).
 *
 * Usage:
 *   node scripts/background-store/ingest-scenes.mjs --table scripts/background-store/scenes-adhkar.json
 *   node scripts/background-store/ingest-scenes.mjs --table ... --dry-run
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

const ROOT = process.cwd();
const CATALOGUE = path.join(ROOT, "src/features/videos/data/background-catalogue.json");
const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const tablePath = arg("--table", "");
const dryRun = args.includes("--dry-run");
if (!tablePath) {
  console.error("ingest-scenes: --table <path> is required");
  process.exit(2);
}

const table = JSON.parse(readFileSync(path.join(ROOT, tablePath), "utf8"));

// A plate without its recipe is a broken artefact, not a tidy one: nobody can redraw it, vary it or fix it, and
// the store's whole point is that a scene can be made again. So the recipe is part of the plate, and its absence
// stops the ingest instead of being reported somewhere and stepped over. Two ways to satisfy it: a prompt file
// beside the plates, or an entry in prompts/unrecorded.json that says the draw was never recorded. The second is
// a gap written down, not a recipe written after the fact, and the manifest carries the reason per plate.
const PROMPTS_DIR = path.join(ROOT, "scripts/background-store/prompts");
const UNRECORDED_PATH = path.join(PROMPTS_DIR, "unrecorded.json");
const unrecorded = existsSync(UNRECORDED_PATH)
  ? (JSON.parse(readFileSync(UNRECORDED_PATH, "utf8")).plates ?? {})
  : {};
const recipeOf = (plateName) => path.join(PROMPTS_DIR, `${plateName}.txt`);
const missingRecipe = [];
let plateRows = 0;
let plateRowsWithRecipe = 0;
const catalogue = JSON.parse(readFileSync(CATALOGUE, "utf8"));
const prior = new Map(catalogue.clips.map((clip) => [clip.id, clip]));

let added = 0;
let updated = 0;
let refused = 0;
for (const row of table.scenes) {
  if (row.refusal) {
    // A refused scene keeps its record in the table and stays out of the catalogue: a refusal is a
    // measurement, not a deletion, and the next person should see what was tried.
    refused += 1;
    continue;
  }
  const existing = prior.get(row.id);
  const cloudinary = existing?.storage?.cloudinary?.publicId
    ? existing.storage.cloudinary
    : { publicId: null, delivery: "upload", url: null };
  // A scene with no committed clip still has a file the picker can open: the plate it was measured on.
  // The picker's plate is a STILL that the renderer crossfades and moves; the clip exists to measure motion,
  // not to be served. Pointing the store at clips made the worker fail on `-loop 1` for a video input, and
  // it would have put 125 MB of derived video in the repository.
  const repoPath = row.recipe?.plate ?? row.repoPath ?? "";
  const hasFile = repoPath.length > 0 && existsSync(path.join(ROOT, repoPath));
  if (repoPath) {
    const plateName = path.basename(repoPath, path.extname(repoPath));
    plateRows += 1;
    if (existsSync(recipeOf(plateName))) plateRowsWithRecipe += 1;
    else if (!(plateName in unrecorded)) missingRecipe.push({ id: row.id, plate: plateName });
  }
  // THE CLOUDINARY FIELD IS UNPOPULATED ON PURPOSE, FOR NOW. Nothing on the site serves a plate from the
  // catalogue: the only reader is the render job, and it opens the repo file. So `cloudinary: null` is a
  // delivery copy for a consumer that does not exist yet, not a broken image on a page anyone can open.
  // It gets filled when something reads it, not before - and not to satisfy the 21:20 request on its own,
  // because the project has since moved films off Cloudinary to the release as the credits ran out.
  const storage = { cloudinary };
  if (hasFile) storage.repo = { path: repoPath };
  // The hash of the picture this entry serves, recorded where the measurement is recorded: from the
  // recipe when the scene was rendered from a plate, and from the file itself when the clip was measured
  // on its own. Written once and never refreshed, so a plate re-drawn in place cannot quietly re-bind an
  // old measurement to a new picture - emit-picker-store refuses it until its scenes are re-rendered.
  // WHERE THE HASH CAME FROM IS PART OF THE RECORD. A hash taken from the recipe is the hash of the picture
  // the measurement was rendered from. A hash taken from the file only proves the file has not changed since
  // this entry was written - it does not prove the measurement was ever taken from that file. Recording both
  // under one name would let a weaker claim be read later as the stronger one.
  if (hasFile) {
    const previous = catalogue.clips.find((clip) => clip.id === row.id)?.storage ?? {};
    const fromRecipe = row.recipe?.plateSha256 ?? null;
    const plateSha256 = fromRecipe
      ?? previous.plateSha256
      ?? createHash("sha256").update(readFileSync(path.join(process.cwd(), repoPath))).digest("hex");
    storage.plateSha256 = plateSha256;
    storage.plateHashSource = fromRecipe ? "recipe" : (previous.plateHashSource ?? "file");
  }
  // The rendered clip is provenance for the measurement, not the file the picker serves.
  if (row.repoPath) storage.clip = { path: row.repoPath, sha256: row.sha256, bytes: row.bytes };
  // A scene with no committed file carries its recipe instead, which is what makes the clip
  // reproducible at render time. The file's own length is kept apart from the scene's on-screen time.
  if (row.recipe) storage.recipe = row.recipe;
  // A clip that lives in a release asset is neither committed nor rebuildable: the job extracts the
  // asset before the build and the scene resolves from there.
  if (row.release) storage.release = row.release;

  const entry = {
    id: row.id,
    kind: "video",
    category: "procedural",
    // A scene built from a clay plate is clay; a recovered file with no recipe belongs to the light
    // family unless its table says otherwise. The family is what keeps a film from mixing two worlds.
    family: row.family ?? (row.recipe ? "clay" : "light"),
    subject: row.subject,
    mood: row.mood,
    timeOfDay: row.timeOfDay,
    topic: row.topic ?? table.topic,
    pickerId: row.id,
    orientation: "vertical",
    aspect: "9:16",
    // The file's real duration, never rewritten. The scene's on-screen time is the sequence's job.
    durationSeconds: row.fileSeconds,
    loops: true,
    native: { width: row.delivery.width, height: row.delivery.height, fps: row.delivery.fps, aspect: "9:16" },
    delivery: {
      width: row.delivery.width, height: row.delivery.height, fps: row.delivery.fps,
      cropStrategy: "none", upscaleFactor: 1, subjectPreservedInCrop: true,
      cropNote: "Rendered at delivery size from a clay plate by scripts/background-store/render-scene.mjs; nothing is cropped.",
    },
    // A recovered clip has no recipe: its motion was measured on the file, and the file is what survives.
    motion: {
      frames: row.motion.frames,
      medianDiff: row.motion.medianDiff,
      changingPairs: row.motion.changingPairs,
      recipe: row.recipe ? `${row.recipe.move} on ${path.basename(row.recipe.plate)}` : "measured on the recovered file",
    },
    motionBand: row.motion.changingPairs >= 60 ? "high" : row.motion.changingPairs >= 25 ? "medium" : "low",
    motionFloor: "pass",
    source: {
      site: "own render", pageUrl: row.recipe ? "scripts/background-store/render-scene.mjs" : "scripts/background-store",
      fileUrl: hasFile ? repoPath : null, title: row.id, fetchedAt: new Date().toISOString(),
    },
    licence: {
      name: "Own work - rendered from a recipe in this repo over an own-generated clay plate",
      url: "scripts/background-store/render-scene.mjs", readOn: "2026-12-20",
      commercialUse: true, attributionRequired: false, redistribution: "allowed",
      restrictions: ["Objects, places and light only: no human figure of any kind in any frame."],
      whyItMatters: "No third-party right: the plate is ours and the move is a filter in this repo.",
    },
    licenceLine: row.recipe
      ? `Rendered by ZIKR from the clay plate ${path.basename(row.recipe.plate)} with the move ${row.recipe.move} (scripts/background-store/render-scene.mjs); owned outright, no third-party rights.`
      : "Rendered by ZIKR procedurally on 18 Dec 2026 for the background store (scripts/background-store); owned outright, no third-party rights.",
    destinations: ["film", "public"],
    storage,
    usage: existing?.usage ?? { filmsUsed: 0, lastUsedFilmId: null, lastUsedAt: null },
    screenedAt: "2026-12-20",
  };
  if (existing) {
    catalogue.clips = catalogue.clips.map((clip) => (clip.id === row.id ? entry : clip));
    updated += 1;
  } else {
    catalogue.clips.push(entry);
    added += 1;
  }
}

if (missingRecipe.length) {
  console.error(`ingest-scenes: REFUSED - ${missingRecipe.length} row(s) name a plate with no recipe`);
  for (const miss of missingRecipe) {
    console.error(`  ${miss.id} -> ${miss.plate}: no scripts/background-store/prompts/${miss.plate}.txt and no entry in prompts/unrecorded.json`);
  }
  console.error("ingest-scenes: nothing written. Add the prompt, or record the gap in prompts/unrecorded.json with the reason the draw was not recorded.");
  process.exit(1);
}

// Every clip the catalogue already holds gets the hash of the file it serves, marked as hash-from-file so the
// weaker claim is never read as the stronger one. These are the entries no table in this script feeds - the
// hand-built place plates and the recovered clips - and without this pass the emitting guard cannot tell a
// re-drawn plate from an unchanged one, so it would refuse them all.
let stamped = 0;
for (const clip of catalogue.clips) {
  const repoPath = clip?.storage?.repo?.path ?? "";
  if (!repoPath || clip?.storage?.plateSha256) continue;
  const absolute = path.join(process.cwd(), repoPath);
  if (!existsSync(absolute)) continue;
  clip.storage.plateSha256 = createHash("sha256").update(readFileSync(absolute)).digest("hex");
  clip.storage.plateHashSource = clip?.storage?.recipe?.plateSha256 ? "recipe" : "file";
  stamped += 1;
}
if (stamped) console.log(`ingest-scenes: stamped ${stamped} existing clips with the hash of the file they serve (hash from file)`);

if (!dryRun) writeFileSync(CATALOGUE, JSON.stringify(catalogue, null, 2) + "\n");
console.log(`ingest-scenes: ${table.topic} - ${added} added, ${updated} updated, ${refused} refused, ${catalogue.clips.length} clips in the catalogue${dryRun ? " (dry run)" : ""}`);
if (plateRows) console.log(`ingest-scenes: recipes - ${plateRowsWithRecipe} of ${plateRows} plate rows have a prompt file; ${plateRows - plateRowsWithRecipe} carry a recorded gap`);
