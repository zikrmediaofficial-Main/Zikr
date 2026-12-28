/**
 * The seed flip: one switch, and the second film of a day continues the chapter.
 *
 * Two things are being proved here rather than hoped for. The switch is a single place, so turning window
 * films off is one flag and not a revert. And because the day rule now allows two windows of one surah on
 * one day, the two films a day must come out as consecutive windows of the same chapter - the khatmah
 * shape - rather than two different chapters, which would leave the relaxation unused.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { planQuranFilm, quranWindowFilmsEnabled } from "../../src/features/videos/services/quran-window-films";
import { QURAN_AYAH_TIMINGS } from "../../src/features/videos/services/quran-ayah-windows";
import { quranNextUnfilmedWindow, type QuranWindow } from "../../src/features/videos/services/quran-window-identity";

const ayahCountOf = (surahId: number) => (surahId === 105 ? 5 : surahId === 106 ? 4 : null);
const versesOf = (surahId: number, count: number) =>
  Array.from({ length: count }, (_, index) => ({ ayahNumber: index + 1, text: `ayah ${surahId}:${index + 1}` }));

function main() {
  // One switch, default on, off by value rather than by code change.
  assert.equal(quranWindowFilmsEnabled({}), true);
  assert.equal(quranWindowFilmsEnabled({ QURAN_WINDOW_FILMS: "on" }), true);
  for (const off of ["off", "OFF", "0", "false", "no", "disabled"]) {
    assert.equal(quranWindowFilmsEnabled({ QURAN_WINDOW_FILMS: off }), false, `"${off}" must turn it off`);
  }

  // A window with measured timings is a film of those ayahs, cut on the measured boundaries.
  const plan = planQuranFilm({
    window: { surahId: 105, fromAyah: 1, toAyah: 2 },
    verses: versesOf(105, 5),
  });
  assert.equal(plan.kind, "window");
  if (plan.kind === "window") {
    const timings = QURAN_AYAH_TIMINGS.get(105)!;
    assert.equal(plan.startMs, timings[0].startMs);
    assert.equal(plan.endMs, timings[1].endMs);
    assert.equal(plan.ayahs.length, 2);
    assert.ok(plan.durationSeconds > 4 && plan.durationSeconds <= 30, `duration ${plan.durationSeconds}`);
  }

  // A chapter with no measured timings is one film, not a guess at a boundary. Ash-Sharh is the one
  // bundled chapter the gate still refuses, so it is the honest example of an unmeasured chapter.
  assert.equal(planQuranFilm({ window: { surahId: 94, fromAyah: 1, toAyah: 2 }, verses: versesOf(94, 8) }).kind, "chapter");
  // No window asked for is the whole chapter, which is what every slot did until today.
  assert.equal(planQuranFilm({ window: null, verses: versesOf(105, 5) }).kind, "chapter");
  // A window whose verses do not line up with its ayah range is refused rather than half-filled.
  assert.equal(planQuranFilm({ window: { surahId: 105, fromAyah: 4, toAyah: 5 }, verses: versesOf(105, 2) }).kind, "chapter");

  // Two films a day, asked for the way the seed loop asks: the second is the next passage of the same
  // chapter, not another chapter and not a repeat.
  const first = quranNextUnfilmedWindow({ surahIds: [105, 106], ayahCountOf, filmed: [], maxAyahsPerWindow: 2 });
  assert.deepEqual(first, { surahId: 105, fromAyah: 1, toAyah: 2 });
  const reserved: QuranWindow[] = [first!];
  const second = quranNextUnfilmedWindow({ surahIds: [105, 106], ayahCountOf, filmed: [], maxAyahsPerWindow: 2, reserved });
  assert.deepEqual(second, { surahId: 105, fromAyah: 3, toAyah: 4 }, "the second film continues the same chapter");
  reserved.push(second!);
  const third = quranNextUnfilmedWindow({ surahIds: [105, 106], ayahCountOf, filmed: [], maxAyahsPerWindow: 2, reserved });
  assert.deepEqual(third, { surahId: 105, fromAyah: 5, toAyah: 5 }, "and the day after that finishes the chapter");
  reserved.push(third!);
  const fourth = quranNextUnfilmedWindow({ surahIds: [105, 106], ayahCountOf, filmed: [], maxAyahsPerWindow: 2, reserved });
  assert.deepEqual(fourth, { surahId: 106, fromAyah: 1, toAyah: 2 }, "only then does it move on");

  // The worker really does feed the day's windows back in, and really does gate it on the switch.
  const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
  // Read once into `spokenFor`, because both paths need the same list: the window a day has taken and the
  // chapter it has taken are the same reservation, and the whole-chapter path used to ask the inventory
  // with an empty one - which is how a second Quran film in one run came back as a duplicate.
  assert.match(
    worker,
    /const spokenFor = await quranWindowsSpokenFor\(seedDayKey, signal\);/,
    "the seed reads the day's reservations once",
  );
  assert.match(
    worker,
    /const requestedWindow =\s*\n\s*!fridayProgramEnabled && quranWindowFilmsEnabled\(\)\s*\n\s*\? await nextBundledQuranWindow\(spokenFor\)/,
    "the seed asks the inventory for a window with the day's windows reserved, behind the switch",
  );
  assert.match(
    worker,
    /const requestedSurahId = fridayProgramEnabled\s*\n\s*\? \(await getFridayQuranRow\(\)\)\.surah_id\s*\n\s*: requestedWindow\?\.surahId \?\? \(await nextBundledQuranSurah\(spokenFor\)\);/,
    "and falls back to the whole-chapter path with the same reservations, not an empty list",
  );
  assert.match(
    worker,
    /audioStartMs: filmPlan\.kind === "window" \? filmPlan\.startMs : null,/,
    "the row carries the cut the render has to take",
  );
  assert.match(
    worker,
    /\[video-worker\] quran film \$\{windowLabel\} \(\$\{filmSeconds\.toFixed\(1\)\}s/,
    "and every window film prints one line naming the passage and its length",
  );

  console.log("quran-window-films: one switch, and the second film of a day continues the chapter");
}

main();
