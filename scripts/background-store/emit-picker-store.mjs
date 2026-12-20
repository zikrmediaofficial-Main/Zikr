#!/usr/bin/env node
/**
 * Emit the picker's store from the catalogue.
 *
 * The catalogue (`background-catalogue.json`) is everything the store has measured: every scene, its
 * source, its licence, its motion. The picker's store (`background-store.json`) is the small subset the
 * renderer may actually pick from, in the schema `src/features/videos/services/background-store.ts`
 * defines. Two files, one of them generated.
 *
 * They used to be one file, and the two schemas are not compatible: the catalogue's `clips` are not the
 * picker's `scenes`, so committing the catalogue to the picker's path leaves `scenes` undefined, fails
 * the test, and makes `pickSequence` answer null for every topic - every film silently falls back and
 * nothing says so. This script exists so that cannot happen twice.
 *
 * A scene is admitted only when all of these hold, and each refusal is printed with its reason:
 *
 *   - it has a `pickerId` and a `topic` (a scene nobody named is not a scene a film can ask for);
 *   - its file exists on disk at `storage.repo.path`;
 *   - its motion clears the picker's own floor, on the picker's own 0-to-1 scale;
 *   - it has a one-line licence.
 *
 * Its `kind` is carried through: a `clay` or other still is a `plate` and the renderer drifts it; any
 * video is a `clip` and the renderer uses it as it is. Both are first-class.
 *
 * Usage: node scripts/background-store/emit-picker-store.mjs [--check]
 *   --check  write nothing, exit 1 if the emitted store would differ from the committed one
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const CATALOGUE = path.join(ROOT, "src/features/videos/data/background-catalogue.json");
const STORE = path.join(ROOT, "src/features/videos/data/background-store.json");
const FLOOR = 0.5; // must match BACKGROUND_MOTION_FLOOR in the picker
const SCENE_SECONDS_MAX = 5; // must match BACKGROUND_SCENE_SECONDS_MAX in the picker

const checkOnly = process.argv.includes("--check");

const catalogue = JSON.parse(readFileSync(CATALOGUE, "utf8"));

/** The picker's score is a 0-to-1 fraction; the catalogue measures a percentage. */
function motionFraction(clip) {
  const pct = clip?.motion?.changingPairs;
  if (typeof pct !== "number") return null;
  return Math.round((pct / 100) * 1000) / 1000;
}

const scenes = [];
const refusals = [];
for (const clip of catalogue.clips) {
  if (!clip.pickerId) continue;
  const score = motionFraction(clip);
  const repoPath = clip?.storage?.repo?.path ?? "";
  const recipe = clip?.storage?.recipe ?? null;
  const licence = (clip.licenceLine ?? "").trim();
  const kind = clip.kind === "image" ? "plate" : "clip";
  // A scene can be drawn two ways: a file the renderer opens, or a recipe it builds from. Both are
  // admitted, because a shelf of clips that cannot be committed is still a shelf.
  const release = clip?.storage?.release ?? null;
  const drawable =
    repoPath && existsSync(path.join(ROOT, repoPath)) ? "file" :
    recipe?.plate && recipe?.move ? "recipe" :
    release?.tag && release?.file ? "release" :
    null;
  // A recipe that names a plate which is not in the repo is a missing reference, which is a different
  // fault from a scene with no name at all: one is a broken pointer, the other was never measured.
  const recipePlateMissing = recipe?.plate && !existsSync(path.join(ROOT, recipe.plate));
  const reason =
    !drawable ? (repoPath ? `file missing: ${repoPath}` : "no repo path, no recipe and no release asset") :
    recipePlateMissing ? `recipe names a plate that does not exist: ${recipe.plate}` :
    score === null ? "no motion measurement" :
    score < FLOOR ? `under the floor: ${score}` :
    !licence ? "no one-line licence" :
    !clip.topic ? "no topic" :
    null;
  if (reason) {
    refusals.push({ id: clip.pickerId, reason });
    continue;
  }
  // The family: clay for the plates and everything drawn from them, light for the abstract plates.
  const family = clip.family ?? (clip.category === "clay" || clip?.storage?.recipe ? "clay" : "light");
  const scene = {
    id: clip.pickerId,
    kind,
    family,
    topic: clip.topic,
    path: drawable === "file" ? repoPath : "",
    cloudinary: clip?.storage?.cloudinary?.publicId ?? null,
    licence,
    motionScore: score,
  };
  if (clip.timeOfDay) scene.timeOfDay = clip.timeOfDay;
  // A plate scene is its own plate: its identity is its set id, which is what a sequence names.
  if (kind === "plate") scene.plateIdentity = clip.pickerId;
  if (kind === "clip") {
    // The file's own length, which is not the scene's on-screen time: the sequence decides that.
    const seconds = Number(clip.durationSeconds);
    if (Number.isFinite(seconds) && seconds > 0) scene.fileSeconds = Math.round(seconds * 100) / 100;
    if (drawable === "recipe") {
      scene.source = { plate: recipe.plate, move: recipe.move, breath: recipe.breath ?? 0, grain: recipe.grain ?? 0 };
    }
    if (drawable === "release") scene.release = { tag: release.tag, assetId: release.assetId, file: release.file };
    // A clip that is not built from a repo plate still has an identity: the release asset file, or its
    // own committed file. Without it the plate rule cannot see the scene at all.
    if (!scene.source?.plate) {
      if (drawable === "release") scene.plateIdentity = `release:${release.file}`;
      else if (repoPath) scene.plateIdentity = repoPath;
    }
  }
  scenes.push(scene);
}

const byId = new Map(scenes.map((s) => [s.id, s]));
const sequences = [];
for (const sequence of catalogue.sequences ?? []) {
  const ids = sequence.sceneIds ?? sequence.plateIds ?? [];
  const missing = ids.filter((id) => !byId.has(id));
  if (missing.length) {
    refusals.push({ id: sequence.id, reason: `sequence names scenes that are not admitted: ${missing.join(", ")}` });
    continue;
  }
  if (ids.length < 2) {
    refusals.push({ id: sequence.id, reason: "a sequence needs at least two scenes" });
    continue;
  }
  const seconds = sequence.sceneSeconds ?? [];
  if (seconds.some((s) => s > SCENE_SECONDS_MAX)) {
    refusals.push({ id: sequence.id, reason: `a scene holds the frame over ${SCENE_SECONDS_MAX}s` });
    continue;
  }
  const emitted = { id: sequence.id, topic: sequence.topic, family: sequence.family ?? byId.get(ids[0])?.family ?? null, sceneIds: [...ids] };
  if (seconds.length) emitted.sceneSeconds = [...seconds];
  sequences.push(emitted);
}

/**
 * Fail loudly. An emit that produces nothing would leave the renderer with no sequence for any topic,
 * and the renderer treats that as "keep the old background" - a silent fallback, which is the failure
 * mode this whole file exists to prevent.
 */
if (scenes.length === 0) {
  console.error("emit-picker-store: no scene was admitted - the store would be empty");
  for (const r of refusals) console.error(`  refused ${r.id}: ${r.reason}`);
  process.exit(1);
}
if (sequences.length === 0) {
  console.error("emit-picker-store: no sequence survived - every topic would fall back to the old path");
  for (const r of refusals) console.error(`  refused ${r.id}: ${r.reason}`);
  process.exit(1);
}

const emitted = {
  version: 2,
  scenes: scenes.sort((a, b) => a.id.localeCompare(b.id)),
  sequences: sequences.sort((a, b) => a.id.localeCompare(b.id)),
};
const text = `${JSON.stringify(emitted, null, 2)}\n`;

const topics = [...new Set(sequences.map((s) => s.topic))].sort();
console.log(`scenes ${scenes.length}, sequences ${sequences.length}, topics ${topics.join(" ")}`);
for (const r of refusals) console.log(`  not admitted: ${r.id} - ${r.reason}`);

if (checkOnly) {
  // Compare what the two files MEAN, not how they are formatted: the writer runs prettier and the
  // checker does not, so a text comparison would fail on indentation forever.
  const current = existsSync(STORE) ? readFileSync(STORE, "utf8") : "";
  const same = (() => {
    try {
      return JSON.stringify(JSON.parse(current)) === JSON.stringify(emitted);
    } catch {
      return false;
    }
  })();
  if (!same) {
    console.error("emit-picker-store: the committed store is not what the catalogue emits");
    process.exit(1);
  }
  console.log("emit-picker-store: the committed store matches the catalogue");
} else {
  writeFileSync(STORE, text);
  console.log("emit-picker-store: wrote " + path.relative(ROOT, STORE));
}
