/**
 * The grouping rule for short surahs, in the five cases that decide whether it is right.
 *
 * The owner's rule is that a Quran film is never under a minute, and the corpus contains chapters that are
 * 25 and 26 seconds. Refusing them is not an option and padding them is a lie, so the next chapter in the
 * mushaf comes with them until the unit clears a minute. These cases are the ones where that rule can be
 * wrong: a chapter that is already long enough, two that cross the line, three that are needed, three where
 * two would have done, and a pair that is not adjacent.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { BUNDLED_QURAN_AUDIO } from "../../src/features/videos/services/bundled-quran-audio";
import {
  khatmahExceptions,
  khatmahRunIsContiguous,
  khatmahRunTitleParts,
  planKhatmahSurahRuns,
} from "../../src/features/videos/services/quran-khatmah-runs";

const FLOOR = 60;

/** The real bundled lengths, so the cases are the corpus rather than invented numbers. */
const bundledSeconds = new Map(BUNDLED_QURAN_AUDIO.map((entry) => [entry.surahId, entry.durationSeconds]));
const measured = (surahId: number) => bundledSeconds.get(surahId) ?? null;

test("a unit whose whole chapter is under a minute takes the next one with it", () => {
  // Al-Kawthar is 26.6 seconds. Alone it cannot be a film; with the next chapter it can.
  const runs = planKhatmahSurahRuns({ surahIds: [108, 109], durationSecondsOf: measured, floorSeconds: FLOOR });
  assert.equal(runs.length, 1);
  assert.deepEqual(runs[0].surahs, [108, 109]);
  assert.equal(runs[0].reason.kind, "clears-floor");
  assert.ok(runs[0].seconds >= FLOOR);
});

test("a chapter that already clears the floor is a unit of one", () => {
  // Al-Fatiha is 58.8 seconds, which is short; Al-Masad at 47.9 is shorter. Take a long one instead: the
  // longest bundled chapter is the proof that no grouping happens when it is not needed.
  const longest = [...BUNDLED_QURAN_AUDIO].sort((a, b) => b.durationSeconds - a.durationSeconds)[0];
  const runs = planKhatmahSurahRuns({
    surahIds: [longest.surahId, longest.surahId + 1],
    durationSecondsOf: measured,
    floorSeconds: FLOOR,
  });
  assert.deepEqual(runs[0].surahs, [longest.surahId], "a chapter past the floor stands alone");
  assert.ok(runs[0].seconds >= FLOOR);
});

test("two short surahs crossing a minute are a unit of two, and the third is not taken", () => {
  // The minimum rule: 26.6 + 39.8 clears the floor, so the adjacent third chapter must not be added.
  const runs = planKhatmahSurahRuns({ surahIds: [108, 109, 110], durationSecondsOf: measured, floorSeconds: FLOOR });
  assert.equal(runs.length, 2);
  assert.deepEqual(runs[0].surahs, [108, 109], "two were enough");
  assert.deepEqual(runs[1].surahs, [110], "the third starts its own unit");
  assert.ok(runs[0].seconds >= FLOOR);
});

test("three are taken only when two are not enough", () => {
  // A synthetic walk where the first two are short and the third is what clears it.
  const seconds = new Map([[1, 20], [2, 25], [3, 30], [4, 70]]);
  const runs = planKhatmahSurahRuns({
    surahIds: [1, 2, 3, 4],
    durationSecondsOf: (id) => seconds.get(id) ?? null,
    floorSeconds: FLOOR,
  });
  assert.deepEqual(runs[0].surahs, [1, 2, 3], "20 + 25 is short, so the third is taken");
  assert.equal(runs[0].seconds, 75);
  assert.deepEqual(runs[1].surahs, [4], "the fourth clears on its own");
});

test("a run that never reaches the floor is returned and marked, not dropped", () => {
  const runs = planKhatmahSurahRuns({
    surahIds: [1, 2],
    durationSecondsOf: () => 10,
    floorSeconds: FLOOR,
  });
  assert.equal(runs.length, 1);
  assert.deepEqual(runs[0].surahs, [1, 2], "the end of the list is the end of the run");
  assert.deepEqual(runs[0].reason, { kind: "short-cannot-extend", seconds: 20 }, "short is reported with its length, not hidden");
});

test("a chapter with no bundled recording is a unit of one and is not merged on a guess", () => {
  const runs = planKhatmahSurahRuns({
    surahIds: [5, 6],
    durationSecondsOf: (id) => (id === 5 ? null : 70),
    floorSeconds: FLOOR,
  });
  assert.deepEqual(runs[0].surahs, [5], "unmeasurable stands alone");
  assert.deepEqual(runs[0].reason, { kind: "no-bundled-recording" }, "the exception names why, so the panel can show it");
});

test("a measured chapter whose neighbour has no recording is short, not unrecorded", () => {
  // The real case: Al-Fatiha is 58.8 seconds, and surah 2 has no bundled recording, so the run cannot be
  // extended. The chapter itself IS bundled, and the reason must say so rather than blame Al-Fatiha.
  const runs = planKhatmahSurahRuns({ surahIds: [1, 2], durationSecondsOf: measured, floorSeconds: FLOOR });
  assert.deepEqual(runs[0].surahs, [1]);
  assert.deepEqual(runs[0].reason, { kind: "short-cannot-extend", seconds: 58.7755 });
  assert.equal(runs[1].reason.kind, "no-bundled-recording", "the chapter with no recording carries its own reason");
});

test("the exceptions are countable, and each says why it is one", () => {
  const runs = planKhatmahSurahRuns({ surahIds: [5, 108, 109], durationSecondsOf: measured, floorSeconds: FLOOR });
  const exceptions = khatmahExceptions(runs);
  assert.equal(exceptions.length, 1, "one chapter has no recording and is the only exception here");
  assert.deepEqual(exceptions[0].surahs, [5]);
  assert.equal(exceptions[0].reason.kind, "no-bundled-recording");
});

test("every run is contiguous, and the title names every surah in it", () => {
  const runs = planKhatmahSurahRuns({ surahIds: [108, 109, 110], durationSecondsOf: measured, floorSeconds: FLOOR });
  for (const run of runs) assert.equal(khatmahRunIsContiguous(run), true);
  const names = khatmahRunTitleParts(runs[0], (id) => `سورة ${id}`);
  assert.deepEqual(names, ["سورة 108", "سورة 109"], "a film carrying two surahs names both, in order");
  assert.equal(
    khatmahRunIsContiguous({ surahs: [108, 110], seconds: 70, reason: { kind: "clears-floor" } }),
    false,
    "a selection is not a run",
  );
});
