/**
 * The manual quran rules, in one table.
 *
 * History, because the test is the record: the rule used to refuse every ayah of a bundled surah, because
 * the resolver collapsed every pick to `quran:X:1` and the only film that could come out was the whole
 * chapter. Fourteen chapters now carry measured ayah boundaries, so a verse inside one of them is cut at
 * the measured edge. What is refused is the verse we cannot cut, and each cause has its own sentence: a
 * chapter with no recording, a chapter whose boundaries were never measured, and a request that would
 * re-make the worker's whole-chapter film.
 *
 * This file holds the table and the two pure rules that read it. The door contract - which reason applies
 * to a manual request, and what status it answers with - is quran-ayah-film-gate.test.ts.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { BUNDLED_QURAN_SURAH_IDS, bundledQuranAudioUrl } from "../../src/features/videos/services/bundled-quran-audio";
import { QURAN_AYAH_TIMINGS } from "../../src/features/videos/services/quran-ayah-windows";
import {
  MANUAL_QURAN_PATH_UNAVAILABLE_AR,
  QURAN_AYAH_FILM_REFUSALS,
  manualQuranFilmNotice,
  manualQuranFilmRefusal,
  quranManualDuplicateRefusal,
  quranRecordingRefusal,
  quranReferenceRefusal,
} from "../../src/features/videos/services/quran-manual-film-policy";

// ---- 1. a verse is filmable when it has both a measured window and a recording ----
let measuredAndRecorded = 0;
let measuredWithoutFile = 0;
for (const [surahId, timings] of QURAN_AYAH_TIMINGS) {
  for (const timing of timings) {
    const refusal = manualQuranFilmRefusal({ surahId, ayahNumber: timing.ayahNumber });
    if (bundledQuranAudioUrl(surahId)) {
      assert.equal(refusal, null, `surah ${surahId} ayah ${timing.ayahNumber} has a window and a recording`);
      measuredAndRecorded += 1;
    } else {
      assert.equal(
        refusal,
        QURAN_AYAH_FILM_REFUSALS.surah_has_no_recitation.reasonAr,
        `surah ${surahId} has timings but no file, so the recording sentence is the honest one`,
      );
      measuredWithoutFile += 1;
    }
  }
}
assert.ok(measuredAndRecorded > 0, "there is at least one measured and recorded verse");

// ---- 2. a recorded chapter with no measurement is the timing sentence, not the audio one ----
const bundledWithoutTimings = BUNDLED_QURAN_SURAH_IDS.filter((surahId) => !QURAN_AYAH_TIMINGS.has(surahId));
assert.ok(bundledWithoutTimings.length > 0, "some bundled chapters are still unmeasured");
for (const surahId of bundledWithoutTimings) {
  assert.equal(
    quranRecordingRefusal({ surahId, ayahNumber: 1 }),
    "surah_timings_not_measured",
    `surah ${surahId} has a recording but no measured boundaries`,
  );
}
assert.match(
  QURAN_AYAH_FILM_REFUSALS.surah_timings_not_measured.reasonAr,
  /غير مقيسة/,
  "the timing sentence names the missing measurement",
);
assert.doesNotMatch(
  QURAN_AYAH_FILM_REFUSALS.surah_timings_not_measured.reasonAr,
  /بلا تلاوة/,
  "and does not claim the recording is missing",
);

// ---- 3. a chapter with no recording at all is a different sentence ----
assert.equal(quranRecordingRefusal({ surahId: 2, ayahNumber: 1 }), "surah_has_no_recitation");
assert.match(QURAN_AYAH_FILM_REFUSALS.surah_has_no_recitation.reasonAr, /بلا تلاوة محفوظة/);

// ---- 4. five causes, five sentences, and only one blames the verse ----
const codes = Object.keys(QURAN_AYAH_FILM_REFUSALS) as Array<keyof typeof QURAN_AYAH_FILM_REFUSALS>;
assert.equal(codes.length, 5, "five causes");
const sentences = new Set(codes.map((code) => QURAN_AYAH_FILM_REFUSALS[code].reasonAr));
assert.equal(sentences.size, 5, "five distinct sentences, so an operator can tell them apart");
for (const code of codes) {
  if (code === "verse_missing") continue;
  assert.doesNotMatch(
    QURAN_AYAH_FILM_REFUSALS[code].reasonAr,
    /غير موجودة/,
    `${code} must not say the verse is not there`,
  );
}
assert.match(QURAN_AYAH_FILM_REFUSALS.verse_missing.reasonAr, /غير موجودة/, "only verse_missing says it");
assert.equal(QURAN_AYAH_FILM_REFUSALS.invalid_reference.httpStatus, 400);
assert.equal(QURAN_AYAH_FILM_REFUSALS.verse_missing.httpStatus, 404);
assert.equal(QURAN_AYAH_FILM_REFUSALS.surah_has_no_recitation.httpStatus, 409);
assert.equal(QURAN_AYAH_FILM_REFUSALS.surah_timings_not_measured.httpStatus, 409);
assert.equal(QURAN_AYAH_FILM_REFUSALS.manual_would_duplicate_the_worker_film.httpStatus, 409);

// ---- 5. numbers that are not a verse are left to the validation ----
assert.equal(quranReferenceRefusal({ surahId: 0, ayahNumber: 1 }), "invalid_reference");
assert.equal(quranReferenceRefusal({ surahId: 120, ayahNumber: 1 }), "invalid_reference");
assert.equal(quranReferenceRefusal({ surahId: 94, ayahNumber: 0 }), "invalid_reference");
assert.equal(quranReferenceRefusal({ surahId: 94, ayahNumber: 1.5 }), "invalid_reference");
assert.equal(quranReferenceRefusal({ surahId: 94, ayahNumber: 1 }), null, "a reference is not refused by itself");
assert.equal(quranReferenceRefusal({ surahId: 94, ayahNumber: 99, hasVerse: false }), "verse_missing");
assert.equal(quranRecordingRefusal({ surahId: 0, ayahNumber: 1 }), null, "surah 0 is not this rule's business");
assert.equal(manualQuranFilmRefusal({ surahId: 94, ayahNumber: 0 }), null, "ayah 0 is not an ayah");

// ---- 6. the duplicate rule is about a film, not about a surah ----
// A single verse inside a chapter is a different film from the worker's whole chapter, so it passes even
// in the worker's own catalogue. Only a window that covers the chapter is the same film twice.
const workerSurah = BUNDLED_QURAN_SURAH_IDS[0];
assert.equal(
  quranManualDuplicateRefusal({ surahId: workerSurah, fromAyah: 2, toAyah: 2, ayahCount: 7 }),
  null,
  "one verse of a bundled chapter is not the worker's film",
);
assert.equal(
  quranManualDuplicateRefusal({ surahId: workerSurah, fromAyah: 1, toAyah: 7, ayahCount: 7 }),
  "manual_would_duplicate_the_worker_film",
  "a window covering the whole chapter is the worker's film under a second name",
);
assert.equal(
  quranManualDuplicateRefusal({ surahId: 93, fromAyah: 1, toAyah: 11, ayahCount: 11 }),
  null,
  "a chapter the worker does not film is not a duplicate at any window",
);

// ---- 7. the studio reads the same sentences the API returns ----
const notice = manualQuranFilmNotice({ surahId: 2, ayahNumber: 1 });
assert.equal(notice, QURAN_AYAH_FILM_REFUSALS.surah_has_no_recitation.reasonAr, "the studio notice is the API's sentence");
const filmableVerse = [...QURAN_AYAH_TIMINGS].flatMap(([surahId, timings]) =>
  bundledQuranAudioUrl(surahId) ? timings.map((t) => ({ surahId, ayahNumber: t.ayahNumber })) : [],
)[0];
assert.ok(filmableVerse, "there is at least one filmable verse on this tree");
assert.equal(manualQuranFilmNotice(filmableVerse), null, "a filmable verse says nothing");

const studio = readFileSync("src/features/admin/video-studio/components/admin-video-studio-client.tsx", "utf8");
assert.match(studio, /import \{ manualQuranFilmNotice, manualQuranFilmRefusal \}/, "the studio imports both halves of the rule");
assert.match(studio, /const refusal = manualQuranFilmRefusal\(quranSelection\);/, "and refuses a pick that cannot be cut");
assert.ok(!/unavailable: MANUAL_QURAN_PATH_UNAVAILABLE_AR/.test(studio), "the quran card is not closed outright");
assert.ok(
  !/if \(category === "quran"\) return setError\(MANUAL_QURAN_PATH_UNAVAILABLE_AR\)/.test(studio),
  "and the blanket client-side refusal is gone",
);

// The line above the picker describes what the path does now; it is not the closure sentence it was.
assert.doesNotMatch(MANUAL_QURAN_PATH_UNAVAILABLE_AR, /لا يصوّر آية/, "the line no longer says the path films nothing");
assert.match(MANUAL_QURAN_PATH_UNAVAILABLE_AR, /قِيست حدود آياتها/, "it says which verses it can cut");

console.log(
  `quran manual film policy: ${measuredAndRecorded} measured-and-recorded verses are filmable, ` +
    `${measuredWithoutFile} measured verses wait for their file, ${bundledWithoutTimings.length} recorded but ` +
    `unmeasured chapters get the timing sentence, and five causes carry five sentences`,
);
