#!/usr/bin/env node
/**
 * Emit the picker's store from the catalogue.
 *
 * The catalogue (`background-catalogue.json`) is everything the store has measured: every plate, its
 * source, its licence, its motion. The picker's store (`background-store.json`) is the small subset the
 * renderer may actually pick from, in the schema `src/features/videos/services/background-store.ts`
 * defines. Two files, one of them generated.
 *
 * They used to be one file, and the two schemas are not compatible: the catalogue's `clips` are not the
 * picker's `plates`, so committing the catalogue to the picker's path leaves `plates` undefined, fails
 * the test, and makes `pickSequence` answer null for every topic - every film silently falls back and
 * nothing says so. This script exists so that cannot happen twice.
 *
 * A plate is admitted only when all of these hold, and each refusal is printed with its reason:
 *
 *   - it is a clay plate with a `pickerId` and a `topic` (the only plates with a repo path today);
 *   - its file exists on disk at `storage.repo.path`;
 *   - its motion clears the picker's own floor, on the picker's own 0-to-1 scale;
 *   - it has a one-line licence.
 *
 * Usage: node scripts/background-store/emit-picker-store.mjs [--check]
 *   --check  write nothing, exit 1 if the emitted store would differ from the committed one
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";

const ROOT = process.cwd();
const CATALOGUE = path.join(ROOT, "src/features/videos/data/background-catalogue.json");
const STORE = path.join(ROOT, "src/features/videos/data/background-store.json");
const FLOOR = 0.5; // must match BACKGROUND_MOTION_FLOOR in the picker

const checkOnly = process.argv.includes("--check");

const catalogue = JSON.parse(readFileSync(CATALOGUE, "utf8"));

/** The picker's score is a 0-to-1 fraction; the catalogue measures a percentage. */
function motionFraction(clip) {
  const pct = clip?.motion?.changingPairs;
  if (typeof pct !== "number") return null;
  return Math.round((pct / 100) * 1000) / 1000;
}

/** The hash of the file on disk, so a measurement can be tied to the picture it measured. */
function fileSha256(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

const plates = [];
const refusals = [];
for (const clip of catalogue.clips) {
  // A clip is admitted on its family, not on its category. This used to read
  // `clip.category !== "clay"`, which admitted the eleven clay masters and skipped every other family
  // before its motion, licence or path was looked at - the reason every film looked like clay.
  const family = clip.family ?? (clip.category === "clay" ? "clay" : null);
  if (!clip.pickerId || !family) continue;
  const score = motionFraction(clip);
  const repoPath = clip?.storage?.repo?.path ?? "";
  const measuredPlateHash = () => clip?.storage?.plateSha256 ?? null;
  const licence = (clip.licenceLine ?? "").trim();
  const reason =
    !repoPath ? "no repo path" :
    !existsSync(path.join(ROOT, repoPath)) ? `file missing: ${repoPath}` :
    score === null ? "no motion measurement" :
    // The guard: a measurement names the picture it was taken from. A plate re-drawn in place used to
    // inherit the motion numbers of the file it replaced - same path, same scene ids, a measurement of a
    // picture that no longer exists - and nothing said so. The refusal names the plate and both hashes,
    // because "hash mismatch" on nine plates is the same silence one layer down.
    measuredPlateHash() === null ? `no recorded plate hash: ${repoPath} has a measurement but nothing says which picture it measured` :
    measuredPlateHash() !== fileSha256(path.join(ROOT, repoPath)) ? `the picture changed since it was measured: ${repoPath} is ${fileSha256(path.join(ROOT, repoPath)).slice(0, 16)} but the measurement recorded ${String(measuredPlateHash()).slice(0, 16)} (${clip?.storage?.plateHashSource === "recipe" ? "hash from the recipe it was rendered from" : "hash from the file, recorded at ingest"})` :
    score < FLOOR ? `under the floor: ${score}` :
    !licence ? "no one-line licence" :
    !clip.topic ? "no topic" :
    null;
  if (reason) {
    refusals.push({ id: clip.pickerId, reason });
    continue;
  }
  plates.push({
    id: clip.pickerId,
    family,
    // A family can hold more than one register of its own material. Painted has two: flat poster gouache,
    // which the family started with, and a naturalistic register with a deeper value range. Both are paint
    // and both are usable, but a dissolve between them is a cut between two worlds - the same fault as two
    // families in one film, one level down. The register travels on the plate so the sequence builder and
    // the emitter can both see it. Named by the plates that taught it: painted-river-dusk (naturalistic)
    // against painted-arcade-night (poster).
    register: clip?.storage?.recipe?.register ?? (family === "painted" ? "poster" : null),
    topic: clip.topic,
    path: repoPath,
    cloudinary: clip?.storage?.cloudinary?.publicId ?? null,
    licence,
    motionScore: score,
  });
}

// One plate is one picture file. A scene id is a plate plus a move, so the two moves of one plate both
// arrived here and the store listed the same JPEG twice under two ids - which put the same picture in a
// sequence twice, the exact fault the sequence builder was already fixed for. The picture is what the
// picker serves (the worker applies the move itself), so the plate is keyed by its path and keeps the
// better of its measured moves: a plate whose push clears the floor and whose sway does not is a usable
// plate, not two entries.
const byPath = new Map();
for (const plate of plates) {
  const held = byPath.get(plate.path);
  if (!held) {
    byPath.set(plate.path, plate);
    continue;
  }
  if (plate.motionScore > held.motionScore) {
    // The id has to survive: sequences name plates by id, so the winner keeps its own id and the loser
    // is dropped rather than renamed.
    byPath.set(plate.path, plate);
  }
}
const dedupedPlates = [...byPath.values()].sort((a, b) => a.id.localeCompare(b.id));
plates.length = 0;
plates.push(...dedupedPlates);

/**
 * Plates kept out of the rotation on purpose.
 *
 * Not because they are bad pictures - each is a good plate - but because a caption over them is the thing
 * that fails: an ink wash is mostly paper, so the darkest fifth of the frame sits at 70 to 114 and white
 * type over it reads as grey on grey. The dark floor is the proxy that found them; the real test is
 * legibility on the composite, plate plus scrim plus type, and until that detector stops measuring the
 * scrim's own ramp this list is how the three worst stay out of a film without being deleted.
 *
 * A plate named here is dropped from the store and from any sequence that named it. A sequence left with
 * fewer than two plates is refused with its reason, the same as any other thin sequence, so nothing
 * disappears silently.
 */
const NOT_IN_ROTATION = new Set([
  "media/background-store/plates/ink-wash-water-dawn.jpg", // p5 114 - the palest plate in the store
  "media/background-store/plates/ink-wash-shore-overcast.jpg", // p5 104
  "media/background-store/plates/ink-wash-sky-day.jpg", // p5 70
]);
const excludedFromRotation = plates.filter((plate) => NOT_IN_ROTATION.has(plate.path)).map((plate) => plate.id);
if (excludedFromRotation.length) {
  const kept = plates.filter((plate) => !NOT_IN_ROTATION.has(plate.path));
  plates.length = 0;
  plates.push(...kept);
}

const byId = new Map(plates.map((p) => [p.id, p]));
// A sequence names a plate by the id of one of its moves, and which move wins the dedupe above depends on
// the measurement. A plate re-rendered so its other move scores higher changes the winner and the sequence
// that named the loser is dropped whole - a family lost to a naming detail, not to a picture. The picture
// is what the picker serves, so a name that points at the losing move is resolved to the admitted plate
// with the same file; only a name with no admitted picture at all is refused.
const clipById = new Map((catalogue.clips ?? []).map((clip) => [clip.id, clip]));
const admittedByPath = new Map(plates.map((plate) => [plate.path, plate]));
const sequences = [];
for (const sequence of catalogue.sequences ?? []) {
  const resolved = [];
  const missing = [];
  for (const id of sequence.plateIds) {
    if (byId.has(id)) {
      resolved.push(id);
      continue;
    }
    // A plate held out of the rotation loses its slot rather than failing the sequence: the picture is
    // fine, it just cannot carry a caption. The sequence survives on its remaining plates or is refused
    // below, on the same two-plate rule as any other.
    if (NOT_IN_ROTATION.has(clipById.get(id)?.storage?.repo?.path ?? "")) continue;
    const path = clipById.get(id)?.storage?.repo?.path;
    const winner = path ? admittedByPath.get(path) : null;
    if (winner) {
      if (!resolved.includes(winner.id)) resolved.push(winner.id);
      continue;
    }
    missing.push(id);
  }
  if (missing.length) {
    refusals.push({ id: sequence.id, reason: `sequence names plates that are not admitted: ${missing.join(", ")}` });
    continue;
  }
  sequence.plateIds = resolved;
  const registers = new Set(sequence.plateIds.map((id) => byId.get(id)?.register).filter(Boolean));
  if (registers.size > 1) {
    refusals.push({
      id: sequence.id,
      reason: `a sequence cannot crossfade two registers of one family: ${[...registers].sort().join(" and ")}`,
    });
    continue;
  }
  if (sequence.plateIds.length < 2) {
    refusals.push({ id: sequence.id, reason: "a sequence needs at least two plates" });
    continue;
  }
  sequences.push({ id: sequence.id, topic: sequence.topic, plateIds: [...sequence.plateIds] });
}

/**
 * Fail loudly. An emit that produces nothing would leave the renderer with no sequence for any topic,
 * and the renderer treats that as "keep the old background" - a silent fallback, which is the failure
 * mode this whole file exists to prevent.
 */
if (plates.length === 0) {
  console.error("emit-picker-store: no plate was admitted - the store would be empty");
  for (const r of refusals) console.error(`  refused ${r.id}: ${r.reason}`);
  process.exit(1);
}
if (sequences.length === 0) {
  console.error("emit-picker-store: no sequence survived - every topic would fall back to the old path");
  for (const r of refusals) console.error(`  refused ${r.id}: ${r.reason}`);
  process.exit(1);
}

const emitted = {
  version: 1,
  plates: plates.sort((a, b) => a.id.localeCompare(b.id)),
  sequences: sequences.sort((a, b) => a.id.localeCompare(b.id)),
};
const text = `${JSON.stringify(emitted, null, 2)}\n`;

const topics = [...new Set(sequences.map((s) => s.topic))].sort();
if (excludedFromRotation.length) {
  console.log(`  held out of rotation: ${excludedFromRotation.length} plate(s) - ${excludedFromRotation.sort().join(", ")}`);
}
console.log(`plates ${plates.length}, sequences ${sequences.length}, topics ${topics.join(" ")}`);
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
    console.error("emit-picker-store: the committed store differs from the catalogue; re-run without --check");
    process.exit(1);
  }
  console.log("the committed store matches the catalogue");
} else {
  writeFileSync(STORE, text);
  // A generated file must be formattable the same way the repo formats everything else.
  try {
    execFileSync("npx", ["prettier", "--write", STORE], { stdio: "ignore" });
  } catch {
    /* prettier is optional here; the JSON is already valid and stable */
  }
  console.log(`wrote ${path.relative(ROOT, STORE)}`);
}
