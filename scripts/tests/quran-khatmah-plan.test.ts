import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  khatmahProgress,
  khatmahUnitLabelAr,
  khatmahUnitRefusalAr,
  khatmahUnitSourceId,
  nextKhatmahUnit,
  partitionMushafBySurah,
  validateKhatmahCoverage,
  type KhatmahSurah,
} from "../../src/features/videos/services/quran-khatmah-plan";
import { MANUAL_QURAN_PATH_UNAVAILABLE_AR } from "../../src/features/videos/services/quran-manual-film-policy";

/**
 * A khatmah is only a khatmah if it covers every ayah exactly once, and the failure it guards against is
 * silent: 113 units in order look like 114 until somebody counts the ayahs.
 *
 * The mushaf these tests partition is the one this application serves, read out of public/mushaf/pages/*.json
 * rather than typed here. That gives two checks in one: the partition arithmetic is tested, and the mushaf
 * the site ships is proved to be 114 surahs and 6,236 ayahs - the same numbers the migration seeds and the
 * production surah table holds.
 */

const pagesDir = fileURLToPath(new URL("../../public/mushaf/pages", import.meta.url));
const pageFiles = readdirSync(pagesDir).filter((name) => name.endsWith(".json"));

type PageAyah = { s: number; a: number };

function mushafFromPages(): KhatmahSurah[] {
  const ayahCounts = new Map<number, number>();
  for (const file of pageFiles) {
    const page = JSON.parse(readFileSync(join(pagesDir, file), "utf8")) as { ayahs?: PageAyah[] };
    for (const ayah of page.ayahs ?? []) {
      // The last ayah of a chapter is the highest ayah number seen for it, which is how the pages encode it.
      ayahCounts.set(ayah.s, Math.max(ayahCounts.get(ayah.s) ?? 0, ayah.a));
    }
  }
  return [...ayahCounts.entries()]
    .map(([id, ayahsCount]) => ({ id, ayahsCount }))
    .sort((a, b) => a.id - b.id);
}

const mushaf = mushafFromPages();

// 1. The mushaf the site ships is the mushaf.
assert.equal(pageFiles.length, 604, "the site must ship all 604 pages");
assert.equal(mushaf.length, 114, "every surah must appear on a page");
assert.equal(
  mushaf.reduce((total, surah) => total + surah.ayahsCount, 0),
  6236,
  "the pages must hold all 6,236 ayahs",
);

// 2. The default plan covers it: 114 units, positions 1..114, every ayah once.
const plan = partitionMushafBySurah(mushaf);
assert.equal(plan.length, 114);
assert.deepEqual(
  plan.map((unit) => unit.position),
  Array.from({ length: 114 }, (_, index) => index + 1),
);
const coverage = validateKhatmahCoverage(plan, mushaf);
assert.deepEqual(coverage.problems, [], "the default plan must have no problems");
assert.equal(coverage.ok, true);
assert.equal(coverage.ayahs, 6236);

// 3. A dropped unit is a missing surah, not a shorter plan.
const dropped = plan.filter((unit) => unit.surahId !== 50);
const droppedCoverage = validateKhatmahCoverage(
  dropped.map((unit, index) => ({ ...unit, position: index + 1 })),
  mushaf,
);
assert.equal(droppedCoverage.ok, false);
assert.ok(
  droppedCoverage.problems.some((problem) => problem.kind === "missing_surah" && problem.surahId === 50),
  "a plan without Qaf must name Qaf as missing",
);

// 4. A hole inside a chapter is a gap, and an overlap is an overlap.
const qaf = mushaf.find((surah) => surah.id === 50);
assert.ok(qaf);
const holed = plan.map((unit) =>
  unit.surahId === 50 ? { ...unit, toAyah: unit.toAyah - 1 } : unit,
);
const holedCoverage = validateKhatmahCoverage(holed, mushaf);
assert.ok(
  holedCoverage.problems.some(
    (problem) => problem.kind === "gap" && problem.surahId === 50 && problem.toAyah === qaf.ayahsCount,
  ),
  "the last ayah left out must be reported as a gap",
);

const overlapped = [
  ...plan.filter((unit) => unit.surahId !== 50),
  { position: 50, surahId: 50, fromAyah: 1, toAyah: 10 },
  { position: 51, surahId: 50, fromAyah: 5, toAyah: qaf.ayahsCount },
].sort((a, b) => a.position - b.position);
const overlapCoverage = validateKhatmahCoverage(overlapped, mushaf);
assert.ok(
  overlapCoverage.problems.some((problem) => problem.kind === "overlap" && problem.surahId === 50),
  "two windows on the same ayah must be reported as an overlap",
);

// 5. Next unit walks in order and never returns what is done.
assert.equal(nextKhatmahUnit(plan)?.surahId, 1);
const walked = plan.map((unit) =>
  unit.surahId <= 3 ? { ...unit, status: "published" as const } : unit,
);
assert.equal(nextKhatmahUnit(walked)?.surahId, 4);
const skippedOne = plan.map((unit) =>
  unit.surahId === 1 ? { ...unit, status: "skipped" as const } : unit,
);
assert.equal(nextKhatmahUnit(skippedOne)?.surahId, 2, "a skipped unit is not the next unit");
assert.equal(nextKhatmahUnit(plan.map((unit) => ({ ...unit, status: "published" as const }))), null);

// 6. Progress counts ayahs, not just units, and a generated unit counts as filmed.
const progress = khatmahProgress(
  plan.map((unit) =>
    unit.surahId === 1
      ? { ...unit, status: "published" as const }
      : unit.surahId === 2
        ? { ...unit, status: "generated" as const }
        : unit,
  ),
);
assert.equal(progress.unitsTotal, 114);
assert.equal(progress.unitsFilmed, 2);
assert.equal(progress.unitsPublished, 1);
assert.equal(progress.ayahsFilmed, 7 + 286, "Al-Fatiha is 7 ayahs and Al-Baqara 286");
assert.equal(progress.ayahsTotal, 6236);

// 7. The id a film of a unit carries is the id the renderer writes.
assert.equal(khatmahUnitSourceId({ surahId: 105, fromAyah: 1, toAyah: 5 }), "quran:105:1-5");
assert.equal(khatmahUnitSourceId({ surahId: 94, fromAyah: 5, toAyah: 5 }), "quran:94:5");

// 8. The label prints Arabic-Indic digits, both ends formatted the same way.
assert.equal(khatmahUnitLabelAr({ surahId: 105, fromAyah: 1, toAyah: 5 }, "الفيل"), "سورة الفيل، الآيات ١-٥");
assert.equal(khatmahUnitLabelAr({ surahId: 105, fromAyah: 1, toAyah: 1 }, "الفيل"), "سورة الفيل، الآية ١");

// 9. What can be filmed today, answered at the choice and never as a check on a finished film.
//    A whole chapter needs a licensed recording and nothing else: Al-Fil has one, Al-Baqara does not.
assert.equal(khatmahUnitRefusalAr({ surahId: 105, fromAyah: 1, toAyah: 5 }, { ayahCount: 5 }), null);
assert.match(
  khatmahUnitRefusalAr({ surahId: 2, fromAyah: 1, toAyah: 286 }, { ayahCount: 286 }) ?? "",
  /بلا تلاوة محفوظة/,
);
//    A passage inside a chapter needs the measured boundary of every ayah it covers.
assert.equal(khatmahUnitRefusalAr({ surahId: 105, fromAyah: 1, toAyah: 2 }), null);
// Ash-Sharh is the example because it is the one bundled chapter the alignment gate still refuses, so it
// is the one bundled chapter with no measured boundaries. Al-Asr was the example until it was measured.
assert.equal(khatmahUnitRefusalAr({ surahId: 94, fromAyah: 1, toAyah: 2 }), MANUAL_QURAN_PATH_UNAVAILABLE_AR);

console.log("quran-khatmah-plan: ok");
