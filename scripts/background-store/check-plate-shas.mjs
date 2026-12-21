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
 * Usage: node scripts/background-store/check-plate-shas.mjs [--json]
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

const TABLE = "scripts/background-store/scenes-plates.json";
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

const report = { checked, mismatched, missing };
if (process.argv.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`plate shas: ${checked} row(s) checked, ${mismatched.length} mismatch(es), ${missing.length} missing file(s)`);
}
if (missing.length) {
  console.error(`REFUSING: ${missing.length} scene row(s) name a plate file that is not on disk:\n  ${missing.map((m) => `${m.id} -> ${m.plate}`).join("\n  ")}`);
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
