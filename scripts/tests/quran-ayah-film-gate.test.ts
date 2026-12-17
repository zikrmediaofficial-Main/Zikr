import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { BUNDLED_QURAN_SURAH_IDS, bundledQuranAudioUrl } from "../../src/features/videos/services/bundled-quran-audio";
import { QURAN_AYAH_TIMINGS } from "../../src/features/videos/services/quran-ayah-windows";
import { QURAN_AYAH_FILM_REFUSALS } from "../../src/features/videos/services/quran-manual-film-policy";
import {
  quranAyahFilmVerdict,
  type QuranAyahFilmVerdict,
} from "../../src/features/videos/services/quran-ayah-film-gate";
import type { QuranFilmSourceResult } from "../../src/features/videos/services/video-sources";

/**
 * The door contract: one function, both doors, one sentence per cause.
 *
 * On 2026-12-17 the manual quran path had two gates that never met. The lookup answered several different
 * failures with null and the route turned all of them into «لم نعثر على هذه الآية في المصحف المخزن»; the
 * create path had a second rule that refused exactly the surahs the lookup could resolve. All 86 verses the
 * composer offered existed, none of them could be filmed, and the page blamed the verse.
 *
 * This test holds the two things that were false: that the verse was missing, and that the two doors could
 * disagree. The resolver is injected so the whole table runs without a database; the wiring assertions at
 * the end are what stop either door growing a rule of its own again.
 */

const timedSurah = [...QURAN_AYAH_TIMINGS.keys()].find((surahId) => bundledQuranAudioUrl(surahId))!;
const timedAyah = QURAN_AYAH_TIMINGS.get(timedSurah)![0];

const fakeSource = (surahId: number, ayahNumber: number, window?: { fromAyah: number; toAyah: number }) =>
  ({
    ok: true,
    source: {
      id: `quran:${surahId}:${ayahNumber}`,
      category: "quran",
      title: "سورة، الآية",
      text: "نص",
      sourceLabel: "مصدر",
      sourceUrl: `https://quran.com/${surahId}/${ayahNumber}`,
      audioUrl: bundledQuranAudioUrl(surahId),
      window: window ?? { fromAyah: ayahNumber, toAyah: ayahNumber },
      audioStartMs: 1000,
      audioEndMs: 2000,
      surahId,
      ayahNumber,
    },
  }) as QuranFilmSourceResult;

const failure = (code: keyof typeof QURAN_AYAH_FILM_REFUSALS) =>
  ({
    ok: false,
    code,
    reasonAr: QURAN_AYAH_FILM_REFUSALS[code].reasonAr,
  }) as QuranFilmSourceResult;

// ---- 1. a verse with a measured window is filmable, and the source is the verse ----
const filmable = await quranAyahFilmVerdict({ surahId: timedSurah, ayahNumber: timedAyah.ayahNumber }, {
  resolve: async (surahId, ayahNumber) => fakeSource(surahId, ayahNumber),
});
assert.equal(filmable.filmable, true, `${timedSurah}:${timedAyah.ayahNumber} can be cut out of its recording`);
if (filmable.filmable) {
  assert.equal(filmable.source.id, `quran:${timedSurah}:${timedAyah.ayahNumber}`, "the source is the verse, not ayah 1");
  assert.equal(filmable.source.window?.fromAyah, timedAyah.ayahNumber);
}

// ---- 2. every refusal keeps the code, the sentence and the status from the one table ----
const refusals: Array<keyof typeof QURAN_AYAH_FILM_REFUSALS> = [
  "invalid_reference",
  "verse_missing",
  "surah_has_no_recitation",
  "surah_timings_not_measured",
];
for (const code of refusals) {
  const verdict: QuranAyahFilmVerdict = await quranAyahFilmVerdict(
    { surahId: 2, ayahNumber: 286 },
    { resolve: async () => failure(code) },
  );
  assert.equal(verdict.filmable, false);
  if (!verdict.filmable) {
    assert.equal(verdict.code, code, `${code} survives the gate unchanged`);
    assert.equal(verdict.reasonAr, QURAN_AYAH_FILM_REFUSALS[code].reasonAr, `${code} keeps its one sentence`);
    assert.equal(verdict.httpStatus, QURAN_AYAH_FILM_REFUSALS[code].httpStatus, `${code} keeps its status`);
  }
}
assert.equal(
  QURAN_AYAH_FILM_REFUSALS.invalid_reference.httpStatus,
  400,
  "a bad reference is a client error, not a missing verse",
);
assert.equal(QURAN_AYAH_FILM_REFUSALS.verse_missing.httpStatus, 404);
assert.equal(QURAN_AYAH_FILM_REFUSALS.surah_has_no_recitation.httpStatus, 409);

// ---- 3. only a window covering the whole chapter is the worker's film ----
// A bundled chapter that also carries measured timings, so a whole-chapter window is expressible at all.
const workerSurah = BUNDLED_QURAN_SURAH_IDS.find((surahId) => QURAN_AYAH_TIMINGS.has(surahId))!;
const ayahCount = QURAN_AYAH_TIMINGS.get(workerSurah)!.length;
const wholeChapter = await quranAyahFilmVerdict(
  { surahId: workerSurah, ayahNumber: 1 },
  { resolve: async (surahId, ayahNumber) => fakeSource(surahId, ayahNumber, { fromAyah: 1, toAyah: ayahCount }) },
);
assert.equal(wholeChapter.filmable, false, "a window covering the chapter is the film the worker already makes");
if (!wholeChapter.filmable) {
  assert.equal(wholeChapter.code, "manual_would_duplicate_the_worker_film");
  assert.equal(wholeChapter.httpStatus, 409);
  assert.doesNotMatch(wholeChapter.reasonAr, /غير موجودة/, "and it does not blame the verse");
}

const oneVerse = await quranAyahFilmVerdict(
  { surahId: workerSurah, ayahNumber: 2 },
  { resolve: async (surahId, ayahNumber) => fakeSource(surahId, ayahNumber) },
);
assert.equal(oneVerse.filmable, true, "one verse inside a bundled chapter is a different film and passes");

// ---- 4. both doors call this one function, and neither keeps a rule ----
const lookup = readFileSync("src/app/api/admin/video-generation/sources/route.ts", "utf8");
assert.match(
  lookup,
  /import \{ quranAyahFilmVerdict \} from "@\/features\/videos\/services\/quran-ayah-film-gate";/,
  "the lookup calls the gate",
);
assert.match(lookup, /verdict\.reasonAr/, "and shows the sentence the gate returned");
assert.match(lookup, /status: verdict\.httpStatus/, "and the status the gate chose, not a fixed 404");
assert.doesNotMatch(
  lookup,
  /لم نعثر على هذه الآية في المصحف المخزن/,
  "the sentence that blamed the verse for 82 existing verses is gone",
);

const createRoute = readFileSync("src/app/api/admin/videos/create/route.ts", "utf8");
assert.match(
  createRoute,
  /import \{ quranAyahFilmVerdict \} from "@\/features\/videos\/services\/quran-ayah-film-gate";/,
  "the create path calls the same gate",
);
assert.match(createRoute, /verdict\.reasonAr/, "and refuses with the same sentence");
assert.doesNotMatch(createRoute, /manualQuranFilmRefusal/, "the second rule is gone from the create path");

// The resolver's own failure type was the third rule-holder: it described the same failures a second time,
// with its own sentences and its own status. It is gone, and the worker keeps its null through the mapper.
const sources = readFileSync("src/features/videos/services/video-sources.ts", "utf8");
assert.doesNotMatch(sources, /quranSourceFailure/, "the resolver no longer keeps its own refusal table");
assert.doesNotMatch(sources, /resolveQuranSourceDetail/, "nor a second entry point that re-reads the row to explain a null");
assert.match(
  sources,
  /const result = await resolveQuranFilmSource\(Number\(match\[1\]\), Number\(match\[2\]\)\);\s*\n\s*return result\.ok \? result\.source : null;/,
  "resolveVideoSource maps the reason to null for the worker, which wants a source or nothing",
);
assert.match(sources, /quranRecordingRefusal\(\{ surahId, ayahNumber \}\)/, "the resolver reads its reasons from the one table");
assert.match(sources, /quranReferenceRefusal\(/, "and so does its verse check");

const policy = readFileSync("src/features/videos/services/quran-manual-film-policy.ts", "utf8");
assert.match(policy, /export const QURAN_AYAH_FILM_REFUSALS/, "the table is the one place a sentence is written");
assert.doesNotMatch(policy, /@\/lib\/server|node:fs|supabase/i, "and it stays importable by the studio");

console.log(
  `quran film gate: one function answers both doors, ${Object.keys(QURAN_AYAH_FILM_REFUSALS).length} causes carry ` +
    `${Object.keys(QURAN_AYAH_FILM_REFUSALS).length} sentences and their own statuses, a verse with a measured window ` +
    `is filmable, and only a whole-chapter window is refused as the worker's film`,
);
