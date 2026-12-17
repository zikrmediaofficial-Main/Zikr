/**
 * A quran film's identity is the passage it covers, not the chapter it was cut from.
 *
 * The failure these tests guard is the expensive one: the inventory looked for `quran:105:1`, a film cut
 * from part of a chapter never writes that id, so a chapter already published would read as unfilmed and
 * be filmed again. So the tests ask two questions - does a row say which ayahs it covers, and does a
 * chapter count as filmed only when all of its ayahs are covered.
 */
import assert from "node:assert/strict";

import {
  quranChapterCovered,
  quranNextUnfilmedWindow,
  quranWindowCoverage,
  quranWindowFromContent,
  quranWindowId,
  quranWindowsOverlap,
} from "../../src/features/videos/services/quran-window-identity";
import {
  conflictingQuranRow,
  conflictingQuranWindowRow,
  describeQuranDayClash,
  sameSurahDifferentWindowRow,
  type QuranQueueRow,
} from "../../src/features/social/services/quran-day-uniqueness";

const ayahCountOf = (surahId: number) => (surahId === 105 ? 5 : surahId === 1 ? 7 : null);

function main() {
  // The id names the range, and a one-ayah window stays the short form the existing ids use.
  assert.equal(quranWindowId({ surahId: 105, fromAyah: 1, toAyah: 4 }), "quran:105:1-4");
  assert.equal(quranWindowId({ surahId: 105, fromAyah: 5, toAyah: 5 }), "quran:105:5");

  // An explicit range wins over everything else on the row, because a film cut from a chapter recording
  // still plays that chapter's audio URL and must not be mistaken for the whole chapter.
  assert.deepEqual(
    quranWindowFromContent(
      { surahId: 105, fromAyah: 1, toAyah: 4, quranAyahs: [{ ayahNumber: 1 }], audioUrl: "bundled-quran://surah/105" },
      ayahCountOf,
    ),
    { surahId: 105, fromAyah: 1, toAyah: 4 },
  );
  assert.deepEqual(
    quranWindowFromContent({ surahId: 105, quranWindow: { fromAyah: 2, toAyah: 3 } }, ayahCountOf),
    { surahId: 105, fromAyah: 2, toAyah: 3 },
  );
  // The verses that travel with the row say which ayahs the film drew.
  assert.deepEqual(
    quranWindowFromContent(
      { surahId: 105, sourceId: "quran:105:1", quranAyahs: [{ ayahNumber: 1 }, { ayahNumber: 2 }, { ayahNumber: 3 }] },
      ayahCountOf,
    ),
    { surahId: 105, fromAyah: 1, toAyah: 3 },
  );
  // A row from the old whole-chapter path carries the bundled chapter recording and no range: it is the
  // whole chapter, and it has to keep reading that way or the chapter is filmed a second time.
  assert.deepEqual(
    quranWindowFromContent({ surahId: 105, sourceId: "quran:105:1", audioUrl: "bundled-quran://surah/105" }, ayahCountOf),
    { surahId: 105, fromAyah: 1, toAyah: 5 },
  );
  // A manual per-ayah film of ayah 1 plays its own audio, so it is ayah 1 and not the chapter.
  assert.deepEqual(
    quranWindowFromContent({ surahId: 105, sourceId: "quran:105:1", audioUrl: "https://example.test/105001.mp3" }, ayahCountOf),
    { surahId: 105, fromAyah: 1, toAyah: 1 },
  );
  assert.equal(quranWindowFromContent(null), null);
  assert.equal(quranWindowFromContent({ sourceId: "quran:105:1" }), null);

  assert.equal(quranWindowsOverlap({ surahId: 105, fromAyah: 1, toAyah: 4 }, { surahId: 105, fromAyah: 4, toAyah: 5 }), true);
  assert.equal(quranWindowsOverlap({ surahId: 105, fromAyah: 1, toAyah: 4 }, { surahId: 105, fromAyah: 5, toAyah: 5 }), false);
  assert.equal(quranWindowsOverlap({ surahId: 105, fromAyah: 1, toAyah: 4 }, { surahId: 106, fromAyah: 1, toAyah: 4 }), false);

  // A chapter is filmed when its ayahs are covered, and not before.
  const partial = quranWindowCoverage([{ surahId: 105, fromAyah: 1, toAyah: 4 }]);
  assert.equal(quranChapterCovered(partial, 105, 5), false, "four of five ayahs is not the chapter");
  const full = quranWindowCoverage([
    { surahId: 105, fromAyah: 1, toAyah: 4 },
    { surahId: 105, fromAyah: 5, toAyah: 5 },
  ]);
  assert.equal(quranChapterCovered(full, 105, 5), true);

  // The inventory asks for the ayahs that are still unfilmed, one window at a time.
  assert.deepEqual(
    quranNextUnfilmedWindow({ surahIds: [105], ayahCountOf, filmed: [], maxAyahsPerWindow: 2 }),
    { surahId: 105, fromAyah: 1, toAyah: 2 },
  );
  assert.deepEqual(
    quranNextUnfilmedWindow({
      surahIds: [105],
      ayahCountOf,
      filmed: [{ surahId: 105, fromAyah: 1, toAyah: 2 }],
      maxAyahsPerWindow: 2,
    }),
    { surahId: 105, fromAyah: 3, toAyah: 4 },
  );
  // A filmed gap stops the window rather than swallowing the filmed ayah.
  assert.deepEqual(
    quranNextUnfilmedWindow({
      surahIds: [105],
      ayahCountOf,
      filmed: [
        { surahId: 105, fromAyah: 1, toAyah: 2 },
        { surahId: 105, fromAyah: 4, toAyah: 5 },
      ],
      maxAyahsPerWindow: 2,
    }),
    { surahId: 105, fromAyah: 3, toAyah: 3 },
  );
  assert.equal(
    quranNextUnfilmedWindow({
      surahIds: [105],
      ayahCountOf,
      filmed: [{ surahId: 105, fromAyah: 1, toAyah: 5 }],
      maxAyahsPerWindow: 2,
    }),
    null,
    "a filmed chapter is not offered again",
  );
  // A window already queued for the day is taken, so the next one asked for is the window after it: the
  // second film of a day continues the chapter rather than repeating or skipping an ayah.
  assert.deepEqual(
    quranNextUnfilmedWindow({
      surahIds: [105],
      ayahCountOf,
      filmed: [],
      reserved: [{ surahId: 105, fromAyah: 1, toAyah: 2 }],
      maxAyahsPerWindow: 2,
    }),
    { surahId: 105, fromAyah: 3, toAyah: 4 },
  );

  // A chapter with no audio is skipped rather than guessed at.
  assert.deepEqual(
    quranNextUnfilmedWindow({ surahIds: [97, 105], ayahCountOf, filmed: [], maxAyahsPerWindow: 2 }),
    { surahId: 105, fromAyah: 1, toAyah: 2 },
  );

  // The day rule sees the passage. Same window, then same surah in another part, then nothing.
  const rows: QuranQueueRow[] = [
    { id: "a", scheduled_at: "2026-12-18T04:30:00.000Z", surahId: 105, window: { surahId: 105, fromAyah: 1, toAyah: 4 } },
    { id: "b", scheduled_at: "2026-12-18T18:00:00.000Z", surahId: 106, window: { surahId: 106, fromAyah: 1, toAyah: 4 } },
  ];
  const sameWindow = conflictingQuranWindowRow(rows, { surahId: 105, window: { surahId: 105, fromAyah: 3, toAyah: 5 } }, "2026-12-18");
  assert.equal(sameWindow?.rowId, "a");
  assert.equal(sameWindow?.reason, "same-window");
  assert.match(describeQuranDayClash(sameWindow!), /quran:105:1-4 already publishes that day/);
  // Another window of the same chapter on the same day is the next passage, not a duplicate, so it is
  // allowed - and named, so the log shows the rule allowed it rather than missed it.
  const nextWindow = { surahId: 105, fromAyah: 5, toAyah: 5 };
  assert.equal(conflictingQuranWindowRow(rows, { surahId: 105, window: nextWindow }, "2026-12-18"), null);
  assert.equal(sameSurahDifferentWindowRow(rows, { surahId: 105, window: nextWindow }, "2026-12-18")?.id, "a");
  assert.equal(sameSurahDifferentWindowRow(rows, { surahId: 108, window: { surahId: 108, fromAyah: 1, toAyah: 1 } }, "2026-12-18"), null);
  assert.equal(conflictingQuranWindowRow(rows, { surahId: 108, window: { surahId: 108, fromAyah: 1, toAyah: 1 } }, "2026-12-18"), null);
  // A row that names its window but not its surah is still caught.
  const windowOnly: QuranQueueRow[] = [
    { id: "c", scheduled_at: "2026-12-18T04:30:00.000Z", surahId: null, window: { surahId: 105, fromAyah: 1, toAyah: 4 } },
  ];
  assert.equal(conflictingQuranWindowRow(windowOnly, { surahId: 105, window: { surahId: 105, fromAyah: 2, toAyah: 2 } }, "2026-12-18")?.rowId, "c");
  // The surah-level rule the queue already relied on is untouched.
  assert.equal(conflictingQuranRow(rows, 105, "2026-12-18"), "a");

  console.log("quran-window-identity: ok");
}

main();
