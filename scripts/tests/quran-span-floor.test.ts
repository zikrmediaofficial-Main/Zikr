/**
 * The one-minute floor, and the join that reaches it without touching the recitation.
 *
 * The owner's rule is that a Quran film is never under a minute. The floor alone would have stopped the
 * factory: two ayahs of a long surah frequently come to less, and the old code refused the span rather than
 * adding a third. So the join extends to three on a measured shortfall, and this file holds the three things
 * that make that safe - the ceiling is one number enforced in one place, the extension happens only on a
 * measurement, and the audio is the same recording with a longer tail rather than a stretched one.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { QURAN_AYAH_TIMINGS, quranSpanSecondsFromTimings } from "../../src/features/videos/services/quran-ayah-windows";
import {
  QURAN_AUTO_MAX_SPAN_AYAHS,
  QURAN_MAX_SPAN_AYAHS,
  QURAN_MIN_NARRATION_SECONDS,
  QURAN_SPAN_JOIN_START_AYAHS,
} from "../../src/features/videos/services/quran-verse-span";
import { QURAN_FILM_MIN_SECONDS } from "../../src/features/videos/services/video-auto-approval";
import { quranNextUnfilmedWindow } from "../../src/features/videos/services/quran-window-identity";

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

test("the floor is a minute, in one place, and the gate reads the same number", () => {
  assert.equal(QURAN_MIN_NARRATION_SECONDS, 60);
  assert.equal(QURAN_FILM_MIN_SECONDS, QURAN_MIN_NARRATION_SECONDS, "the film gate's floor is the recitation floor, not a second number");
});

test("the ceiling is three and it is one number", () => {
  assert.equal(QURAN_AUTO_MAX_SPAN_AYAHS, 3);
  assert.equal(QURAN_MAX_SPAN_AYAHS, 3, "nothing above the ceiling exists");
  assert.equal(QURAN_SPAN_JOIN_START_AYAHS, 2, "the join starts at two");
});

test("the seeder reads the ceiling instead of repeating it", () => {
  // The literal that used to sit at the call site was a second number: raising the constant alone changed
  // nothing, and raising the literal alone let a span through a gate that still refused it. The worker now
  // passes the constant, and this fails if anyone types a number back in.
  assert.match(
    worker,
    /maxAyahsPerWindow: QURAN_AUTO_MAX_SPAN_AYAHS/,
    "the seeder must pass the shared ceiling, not a literal",
  );
  assert.doesNotMatch(worker, /maxAyahsPerWindow:\s*\d/, "a numeric literal here is a number that drifts");
  assert.match(worker, /floorSeconds: QURAN_MIN_NARRATION_SECONDS/, "the floor the seeder extends against is the shared floor");
});

test("two ayahs that clear the floor are not extended", () => {
  const window = quranNextUnfilmedWindow({
    surahIds: [1],
    ayahCountOf: () => 7,
    filmed: [],
    maxAyahsPerWindow: QURAN_AUTO_MAX_SPAN_AYAHS,
    joinStartAyahs: QURAN_SPAN_JOIN_START_AYAHS,
    floorSeconds: QURAN_MIN_NARRATION_SECONDS,
    secondsForWidth: (width) => 40 * width,
  });
  assert.deepEqual(window, { surahId: 1, fromAyah: 1, toAyah: 2 });
});

test("two ayahs measured short are extended to three, and the extension clears the floor", () => {
  const window = quranNextUnfilmedWindow({
    surahIds: [1],
    ayahCountOf: () => 7,
    filmed: [],
    maxAyahsPerWindow: QURAN_AUTO_MAX_SPAN_AYAHS,
    joinStartAyahs: QURAN_SPAN_JOIN_START_AYAHS,
    floorSeconds: QURAN_MIN_NARRATION_SECONDS,
    secondsForWidth: (width) => 25 * width, // 2 = 50s, short; 3 = 75s, clears
  });
  assert.deepEqual(window, { surahId: 1, fromAyah: 1, toAyah: 3 });
});

test("a span still short at three is returned at three, never four", () => {
  const window = quranNextUnfilmedWindow({
    surahIds: [1],
    ayahCountOf: () => 9,
    filmed: [],
    maxAyahsPerWindow: QURAN_AUTO_MAX_SPAN_AYAHS,
    joinStartAyahs: QURAN_SPAN_JOIN_START_AYAHS,
    floorSeconds: QURAN_MIN_NARRATION_SECONDS,
    secondsForWidth: (width) => 15 * width,
  });
  assert.deepEqual(window, { surahId: 1, fromAyah: 1, toAyah: 3 }, "the ceiling holds; the gate refuses it with the number");
});

test("without a measurement there is no extension", () => {
  const window = quranNextUnfilmedWindow({
    surahIds: [1],
    ayahCountOf: () => 7,
    filmed: [],
    maxAyahsPerWindow: QURAN_AUTO_MAX_SPAN_AYAHS,
    joinStartAyahs: QURAN_SPAN_JOIN_START_AYAHS,
    floorSeconds: QURAN_MIN_NARRATION_SECONDS,
    secondsForWidth: () => null,
  });
  assert.deepEqual(window, { surahId: 1, fromAyah: 1, toAyah: 2 }, "an unmeasured span is not a short one");
});

test("the recitation is the same recording with a longer tail, not a stretched one", () => {
  const surahId = 93;
  const timings = QURAN_AYAH_TIMINGS.get(surahId);
  assert.ok(timings && timings.length >= 3, "surah 93 has timings to measure");
  if (!timings) return;

  const two = quranSpanSecondsFromTimings(timings, 1, 2);
  const three = quranSpanSecondsFromTimings(timings, 1, 3);
  assert.ok(two !== null && three !== null, "both widths are measurable");
  if (two === null || three === null) return;

  // The start cut is the same ayah in both, and the longer span ends exactly where the third ayah ends.
  const firstAyah = timings.find((timing) => timing.ayahNumber === 1);
  const thirdAyah = timings.find((timing) => timing.ayahNumber === 3);
  assert.ok(firstAyah && thirdAyah);
  if (!firstAyah || !thirdAyah) return;
  assert.equal(firstAyah.startMs, 0, "the span starts at the first ayah's own start");
  assert.equal(three, (thirdAyah.endMs - firstAyah.startMs) / 1000, "the third ayah's own end, not a scaled one");
  assert.ok(three > two, "the extension adds the third ayah's recitation and nothing else");
  // Same recording, same rate: the seconds are the timings' own arithmetic, so nothing was slowed or padded.
  assert.equal(quranSpanSecondsFromTimings(timings, 1, 3), (thirdAyah.endMs - firstAyah.startMs) / 1000);
});
