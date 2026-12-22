#!/usr/bin/env node
/**
 * The scene table records a sha256 per plate file, and nothing recomputed it when the file changed.
 *
 * On 21 December a plate was replaced in place and the table kept the old sha. scenes-from-plates.mjs
 * skips a plate whose rows already exist, so the store went on pointing at a picture that was no longer
 * there - a derived index that is not recomputed when its source changes. The swap only worked because
 * somebody remembered to drop the rows by hand first, and a procedure that depends on remembering is the
 * thing this file exists to replace.
 *
 * So: for every plate file the scene table names, the sha256 on the row must equal the sha256 of the file
 * on disk. A mismatch fails by name, with both hashes, and says what to do about it.
 *
 * The same hole was open one layer up. The catalogue carries `storage.plateSha256` on every clip it has
 * measured, and the picker's store is emitted from that catalogue, so the store's own admission test does
 * compare the hash - but only when somebody runs the emitter. The committed catalogue is a snapshot: change
 * a plate file and the snapshot goes on describing the old picture, the store keeps picking it, and nothing
 * in CI looks at it. So the catalogue's hash for every admitted clip is recomputed here too, against the
 * file, and the paths the two files name have to agree before the hash is worth anything.
 *
 * Usage: node scripts/background-store/check-plate-shas.mjs [--json] [--store PATH] [--catalogue PATH]
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

const TABLE = "scripts/background-store/scenes-plates.json";
// The two generated files are overridable so the test can point this at a doctored copy and watch it
// refuse. A guard that has never refused anything is a claim, not a check.
const argOf = (flag, fallback) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? fallback : process.argv[i + 1];
};
const STORE = argOf("--store", "src/features/videos/data/background-store.json");
const CATALOGUE = argOf("--catalogue", "src/features/videos/data/background-catalogue.json");
const rows = (() => {
  const parsed = JSON.parse(readFileSync(TABLE, "utf8"));
  return Array.isArray(parsed) ? parsed : parsed.scenes ?? [];
})();

const mismatched = [];
const missing = [];
let checked = 0;
for (const row of rows) {
  const plate = row?.recipe?.plate;
  const recorded = row?.recipe?.plateSha256;
  if (!plate || !recorded) continue;
  checked += 1;
  if (!existsSync(plate)) {
    missing.push({ id: row.id, plate });
    continue;
  }
  const actual = createHash("sha256").update(readFileSync(plate)).digest("hex");
  if (actual !== recorded) mismatched.push({ id: row.id, plate, recorded: recorded.slice(0, 12), actual: actual.slice(0, 12) });
}

// The second pass: the catalogue's hash for every clip the picker's store admits.
const store = JSON.parse(readFileSync(STORE, "utf8"));
const catalogue = JSON.parse(readFileSync(CATALOGUE, "utf8"));
const clipsByPickerId = new Map();
for (const clip of catalogue.clips ?? []) if (clip?.pickerId) clipsByPickerId.set(clip.pickerId, clip);

const catalogueUnhashed = [];
const catalogueMissing = [];
const catalogueMismatched = [];
const pathDisagreements = [];
let admitted = 0;
for (const plate of store.plates ?? []) {
  const clip = clipsByPickerId.get(plate.id);
  if (!clip) {
    catalogueMissing.push({ id: plate.id, why: "admitted by the store, not in the catalogue" });
    continue;
  }
  admitted += 1;
  const repoPath = clip?.storage?.repo?.path ?? "";
  const recorded = clip?.storage?.plateSha256 ?? null;
  if (!repoPath) {
    catalogueMissing.push({ id: plate.id, why: "admitted clip names no repo path" });
    continue;
  }
  if (!recorded) {
    catalogueUnhashed.push({ id: plate.id, plate: repoPath });
    continue;
  }
  if (plate.path && plate.path !== repoPath) {
    pathDisagreements.push({ id: plate.id, store: plate.path, catalogue: repoPath });
  }
  if (!existsSync(repoPath)) {
    catalogueMissing.push({ id: plate.id, why: `file missing: ${repoPath}` });
    continue;
  }
  const actual = createHash("sha256").update(readFileSync(repoPath)).digest("hex");
  if (actual !== recorded) catalogueMismatched.push({ id: plate.id, plate: repoPath, recorded: recorded.slice(0, 12), actual: actual.slice(0, 12) });
}

const report = { checked, mismatched, missing, admitted, catalogueMismatched, catalogueUnhashed, catalogueMissing, pathDisagreements };
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(
    `plate shas: ${checked} row(s) checked, ${mismatched.length} mismatch(es), ${missing.length} missing file(s); ` +
      `${admitted} admitted clip(s), ${catalogueMismatched.length} catalogue mismatch(es), ${catalogueUnhashed.length} without a hash, ${pathDisagreements.length} path disagreement(s)`,
  );
}
if (missing.length) {
  console.error(`REFUSING: ${missing.length} scene row(s) name a plate file that is not on disk:\n  ${missing.map((m) => `${m.id} -> ${m.plate}`).join("\n  ")}`);
  process.exit(1);
}
if (catalogueMissing.length) {
  console.error(
    `REFUSING: ${catalogueMissing.length} plate(s) the picker's store admits cannot be traced to a file:\n  ` +
      catalogueMissing.map((m) => `${m.id}: ${m.why}`).join("\n  "),
  );
  process.exit(1);
}
if (catalogueUnhashed.length) {
  console.error(
    `REFUSING: ${catalogueUnhashed.length} admitted clip(s) carry no storage.plateSha256 - a measurement that does not name the picture it measured:\n  ` +
      catalogueUnhashed.map((m) => `${m.id}: ${m.plate}`).join("\n  ") +
      `\n  Run scripts/background-store/ingest-scenes.mjs, which records the hash of the file at ingest.`,
  );
  process.exit(1);
}
if (pathDisagreements.length) {
  console.error(
    `REFUSING: ${pathDisagreements.length} admitted plate(s) are two different files to the store and the catalogue:\n  ` +
      pathDisagreements.map((m) => `${m.id}: store ${m.store}, catalogue ${m.catalogue}`).join("\n  "),
  );
  process.exit(1);
}
if (catalogueMismatched.length) {
  console.error(
    `REFUSING: ${catalogueMismatched.length} admitted clip(s) recorded a hash that is not the plate's - the picture changed and the catalogue was not re-ingested:\n  ` +
      catalogueMismatched.map((m) => `${m.id}: ${m.plate} recorded ${m.recorded}, on disk ${m.actual}`).join("\n  ") +
      `\n  Re-run scripts/background-store/ingest-scenes.mjs, then emit-picker-store.mjs --check.`,
  );
  process.exit(1);
}
if (mismatched.length) {
  const names = [...new Set(mismatched.map((m) => m.plate))];
  console.error(
    `REFUSING: ${mismatched.length} scene row(s) carry a sha256 that is not the file's - the plate changed and the table was not recomputed:\n  ` +
      mismatched.map((m) => `${m.id}: ${m.plate} recorded ${m.recorded}, on disk ${m.actual}`).join("\n  ") +
      `\n  A replaced plate needs its rows dropped and re-rendered: remove the rows whose recipe.plate is ${names.join(", ")}, then run scenes-from-plates.mjs --family <family>.`,
  );
  process.exit(1);
}
