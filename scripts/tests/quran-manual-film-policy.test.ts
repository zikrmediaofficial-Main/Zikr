/**
 * The manual quran rule, restated for the path that can now film a verse.
 *
 * It used to refuse every ayah of a bundled surah, because the resolver collapsed every pick to
 * `quran:X:1` and the only film that could come out was the whole chapter. Fourteen chapters now carry
 * measured ayah boundaries, so the rule is about the recording rather than the category: a verse with a
 * measured window is filmable, a chapter with no recitation is refused with the audio sentence, and a chapter
 * whose boundaries were never measured is refused with the timing sentence.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BUNDLED_QURAN_SURAH_IDS } from "../../src/features/videos/services/bundled-quran-audio";
import { QURAN_AYAH_TIMINGS } from "../../src/features/videos/services/quran-ayah-windows";
import { bundledQuranAudioUrl } from "../../src/features/videos/services/bundled-quran-audio";
import {
  manualQuranFilmNotice,
  manualQuranFilmRefusal,
  MANUAL_QURAN_PATH_UNAVAILABLE_AR,
} from "../../src/features/videos/services/quran-manual-film-policy";

// A verse is filmable when it has BOTH a measured window and a recording. On a tree where a chapter has
// timings but its file has not been added yet, the honest answer is the recording sentence.
let measured = 0;
let unrecorded = 0;
for (const [surahId, timings] of QURAN_AYAH_TIMINGS) {
  for (const timing of timings) {
    const refusal = manualQuranFilmRefusal({ surahId, ayahNumber: timing.ayahNumber });
    if (bundledQuranAudioUrl(surahId)) {
      assert.equal(refusal, null, `surah ${surahId} ayah ${timing.ayahNumber} has a window and a recording`);
      measured += 1;
    } else {
      assert.match(String(refusal), /بلا تلاوة محفوظة/, `surah ${surahId} has timings but no file, so the recording sentence`);
      unrecorded += 1;
    }
  }
}
assert.ok(measured > 0, "there is at least one measured and recorded verse");

// A bundled chapter with no measurement is refused, with the timing sentence.
const bundledWithoutTimings = [...BUNDLED_QURAN_SURAH_IDS].filter((surahId) => !QURAN_AYAH_TIMINGS.has(surahId));
assert.ok(bundledWithoutTimings.length > 0, "some bundled chapters are still unmeasured");
for (const surahId of bundledWithoutTimings) {
  assert.equal(
    manualQuranFilmRefusal({ surahId, ayahNumber: 1 }),
    MANUAL_QURAN_PATH_UNAVAILABLE_AR,
    `surah ${surahId} has a recording but no measured boundaries, so the timing sentence is the honest one`,
  );
}
assert.match(MANUAL_QURAN_PATH_UNAVAILABLE_AR, /غير مقيسة/, "the sentence names the missing measurement");
assert.doesNotMatch(MANUAL_QURAN_PATH_UNAVAILABLE_AR, /بلا تلاوة/, "and does not claim the recording is missing");

// A chapter with no recording at all is a different sentence.
const noRecording = manualQuranFilmRefusal({ surahId: 2, ayahNumber: 1 });
assert.match(String(noRecording), /بلا تلاوة محفوظة/, "an unrecorded chapter says the recording is missing");
assert.notEqual(noRecording, MANUAL_QURAN_PATH_UNAVAILABLE_AR, "the two refusals are not the same sentence");

// Numbers that are not a verse are left to the validation.
assert.equal(manualQuranFilmRefusal({ surahId: 0, ayahNumber: 1 }), null, "surah 0 is not this rule's business");
assert.equal(manualQuranFilmRefusal({ surahId: 94, ayahNumber: 0 }), null, "ayah 0 is not an ayah");
assert.equal(manualQuranFilmRefusal({ surahId: 120, ayahNumber: 1 }), null, "surah 120 does not exist");

// The studio and the API say the same thing, from the same function.
const notice = manualQuranFilmNotice({ surahId: 2, ayahNumber: 1 });
assert.equal(notice, noRecording, "the studio notice is the API's refusal, not a second sentence");
// A verse that has both a recording and a measured window says nothing, because there is nothing to warn about.
const filmableVerse = [...QURAN_AYAH_TIMINGS].flatMap(([surahId, timings]) =>
  bundledQuranAudioUrl(surahId) ? timings.map((t) => ({ surahId, ayahNumber: t.ayahNumber })) : [],
)[0];
assert.ok(filmableVerse, "there is at least one filmable verse on this tree");
assert.equal(manualQuranFilmNotice(filmableVerse), null, "a filmable verse says nothing");

const studio = readFileSync("src/features/admin/video-studio/components/admin-video-studio-client.tsx", "utf8");
assert.match(studio, /import \{ manualQuranFilmNotice, manualQuranFilmRefusal \}/, "the studio imports both halves of the rule");
assert.match(studio, /const refusal = manualQuranFilmRefusal\(quranSelection\);/, "and refuses a pick that cannot be cut");
assert.ok(!/unavailable: MANUAL_QURAN_PATH_UNAVAILABLE_AR/.test(studio), "the quran card is no longer closed outright");
assert.ok(
  !/if \(category === "quran"\) return setError\(MANUAL_QURAN_PATH_UNAVAILABLE_AR\)/.test(studio),
  "and the blanket client-side refusal is gone",
);

const route = readFileSync("src/app/api/admin/videos/create/route.ts", "utf8");
assert.match(route, /import \{ manualQuranFilmRefusal \}/, "the create route imports the rule");
assert.match(
  route,
  /const reference = \/\^quran:\(\\d\+\):\(\\d\+\)\$\/\.exec\(source\.id\);/,
  "the route reads the surah and ayah from the resolved source's own id",
);
assert.match(route, /if \(refusal\) \{\s*\n\s*return NextResponse\.json\(\s*\n\s*\{ error: refusal \},\s*\n\s*\{ status: 422/, "the refusal is a 422 with the reason as the error");

console.log(
  `quran manual film policy: ${measured} measured-and-recorded verses are filmable, ${unrecorded} measured ` +
    `verses wait for their file, ${bundledWithoutTimings.length} recorded but unmeasured chapters get the timing sentence`,
);
