import assert from "node:assert/strict";
import {
  chooseCoverageFirstAyah,
  countFilmsBySurah,
  quranSourceId,
  rankSurahsByCoverage,
  type CoverageAyah,
} from "../../src/features/videos/services/quran-coverage";

const ayah = (surahId: number, ayahNumber: number, textLength = 80): CoverageAyah => ({
  surahId,
  ayahNumber,
  textLength,
});

// A surah gets its first film before any surah gets its tenth.
const counts = countFilmsBySurah([
  ...Array.from({ length: 10 }, (_, i) => quranSourceId(2, i + 1)),
  ...Array.from({ length: 3 }, (_, i) => quranSourceId(3, i + 1)),
  quranSourceId(114, 1),
]);
const ranked = rankSurahsByCoverage(counts);
assert.equal(ranked.length, 114);
assert.equal(counts.get(2), 10);
assert.equal(counts.get(3), 3);
assert.equal(ranked[0], 1, "a surah with no films comes first");
assert.ok(ranked.indexOf(4) < ranked.indexOf(114), "zero-film surahs stay in mushaf order");
assert.ok(ranked.indexOf(114) < ranked.indexOf(3), "one film beats three");
assert.ok(ranked.indexOf(3) < ranked.indexOf(2), "three films beat ten");
assert.equal(ranked[ranked.length - 1], 2, "the most filmed surah is tried last");

// Within a surah the earliest unfilmed ayah wins, and filmed ayahs are skipped.
const surahTwo = [ayah(2, 1), ayah(2, 2), ayah(2, 3)];
assert.equal(chooseCoverageFirstAyah(surahTwo, [])?.ayahNumber, 1);
assert.equal(chooseCoverageFirstAyah(surahTwo, [quranSourceId(2, 1)])?.ayahNumber, 2);
assert.equal(
  chooseCoverageFirstAyah(surahTwo, [quranSourceId(2, 1), quranSourceId(2, 2)])?.ayahNumber,
  3,
);

// An ayah too long for a short video is skipped rather than truncated.
assert.equal(chooseCoverageFirstAyah([ayah(2, 255, 1200), ayah(2, 256, 90)], [])?.ayahNumber, 256);
assert.equal(chooseCoverageFirstAyah([ayah(2, 255, 1200)], []), null);

// A surah with nothing left returns null so the caller can move to the next one.
assert.equal(
  chooseCoverageFirstAyah(surahTwo, surahTwo.map((row) => quranSourceId(row.surahId, row.ayahNumber))),
  null,
);

// Empty input is not a crash and not a pick.
assert.equal(chooseCoverageFirstAyah([], []), null);
assert.equal(rankSurahsByCoverage(new Map()).length, 114);

// Malformed ids are ignored rather than counted against a surah.
const messy = countFilmsBySurah(["quran:2:1", "quran:x:1", "quran:999:1", "", "hadith:1", "quran:2"]);
assert.equal(messy.get(2), 1);
assert.equal(messy.size, 1);

console.log("Quran coverage ranking contract passed: coverage first, then chapters, then order.");
