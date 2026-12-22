/**
 * A quran row that carries the verse and not the list.
 *
 * Every quran row seeded before 2026-12-18 was written without `quranAyahs`, and `resolveQuranFilmBody`
 * refused all of them - correctly about what a film needs, wrongly about why. On 2026-12-21 row
 * 2fec6ed1, a film of al-Baqarah 2:13, was refused with "لا آيات لسورة رقم 2 في المستودع" while the
 * repository held all 6236 ayahs and the row held the verse in `textAr`. The list was the only thing
 * missing, and it can be read back out of the body.
 *
 * What these cases pin down: the reading is exact against the mushaf or it refuses; a near match names
 * the word that differs rather than passing as close enough; a body that runs past its declared span is
 * refused; a row that carries its own ayahs is untouched; and the refusal no longer blames the corpus.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildMushafCorpus, type MushafAyahRow } from "../../src/features/videos/services/verse-gate";
import { resolveQuranFilmBody } from "../../src/features/videos/services/quran-film-body";

const ROWS = JSON.parse(readFileSync("public/quran/mushaf-hafs.json", "utf8")) as MushafAyahRow[];
const corpus = buildMushafCorpus(ROWS);
const ayah213 = corpus.ayah(2, 13) ?? "";
const ayah214 = corpus.ayah(2, 14) ?? "";
assert.ok(ayah213.length > 0 && ayah214.length > 0, "the mushaf must hold al-Baqarah 2:13 and 2:14");

// 1. The row's own shape: the verse in textAr, no quranAyahs. The list is read back out of the body.
const derived = resolveQuranFilmBody({
  surahId: 2,
  cardText: "سورة البقرة — الآيات ١٣-١٣",
  bodyText: ayah213,
  ayahs: null,
  corpus,
  fromAyah: 13,
  toAyah: 13,
});
assert.equal(derived.ok, true, !derived.ok ? derived.reasonAr : "");
assert.deepEqual(derived.ok ? derived.quranAyahs : [], [{ ayahNumber: 13, text: ayah213 }]);
assert.deepEqual(derived.ok ? derived.derived : null, {
  from: "textAr",
  surahId: 2,
  matched: [13],
  corpus: "public/quran/mushaf-hafs.json",
});

// 2. With no mushaf to read it against, the row is refused - and the refusal says the ROW has no ayahs,
//    not that the repository has none, because the repository has every one of them.
const noCorpus = resolveQuranFilmBody({
  surahId: 2,
  cardText: "سورة البقرة — الآيات ١٣-١٣",
  bodyText: ayah213,
  ayahs: [],
});
assert.equal(noCorpus.ok, false);
const noCorpusReason = !noCorpus.ok ? noCorpus.reasonAr : "";
assert.match(noCorpusReason, /لا يحمل آيات/);
assert.doesNotMatch(noCorpusReason, /في المستودع/, "the refusal must not blame a corpus that has the verse");

// 3. One word changed is a refusal, and it names the word. A near match is not a match.
const words = ayah213.split(" ");
const bent = [...words.slice(0, 3), "كلمةمختلفة", ...words.slice(4)].join(" ");
const nearMiss = resolveQuranFilmBody({
  surahId: 2,
  cardText: "سورة البقرة — الآيات ١٣-١٣",
  bodyText: bent,
  ayahs: null,
  corpus,
  fromAyah: 13,
  toAyah: 13,
});
assert.equal(nearMiss.ok, false);
const nearMissReason = !nearMiss.ok ? nearMiss.reasonAr : "";
assert.match(nearMissReason, /أول اختلاف عند الكلمة/);
assert.match(nearMissReason, /كلمةمختلفة/);
assert.match(nearMissReason, /لا تُقبل المطابقة التقريبية/);

// 4. The card label is not a verse: it shares no word with the ayah, so it cannot be read as one.
const label = resolveQuranFilmBody({
  surahId: 2,
  cardText: "سورة البقرة — الآيات ١٣-١٣",
  bodyText: "سورة البقرة، الآيات ١٣",
  ayahs: null,
  corpus,
  fromAyah: 13,
  toAyah: 13,
});
assert.equal(label.ok, false, "a label must not derive an ayah");

// 5. A row that carries its own ayahs is untouched and carries no derivation record.
const carried = resolveQuranFilmBody({
  surahId: 2,
  cardText: "سورة البقرة — الآيات ١٣-١٣",
  bodyText: ayah213,
  ayahs: [{ ayahNumber: 13, text: ayah213 }],
  corpus,
  fromAyah: 13,
  toAyah: 13,
});
assert.equal(carried.ok, true);
assert.equal("derived" in carried, false, "a row that carried its ayahs must not look derived");

// 6. A body that runs past the declared span is refused, so a narrow span cannot draw more than it says.
const pastSpan = resolveQuranFilmBody({
  surahId: 2,
  cardText: "سورة البقرة — الآيات ١٣-١٣",
  bodyText: `${ayah213} ${ayah214}`,
  ayahs: null,
  corpus,
  fromAyah: 13,
  toAyah: 13,
});
assert.equal(pastSpan.ok, false);
assert.match(!pastSpan.ok ? pastSpan.reasonAr : "", /لا تقع في النافذة/);

// 7. And a span of two ayahs derives both, in order.
const twoAyahs = resolveQuranFilmBody({
  surahId: 2,
  cardText: "سورة البقرة — الآيات ١٣-١٤",
  bodyText: `${ayah213} ${ayah214}`,
  ayahs: null,
  corpus,
  fromAyah: 13,
  toAyah: 14,
});
assert.equal(twoAyahs.ok, true, !twoAyahs.ok ? twoAyahs.reasonAr : "");
assert.deepEqual(twoAyahs.ok ? twoAyahs.derived?.matched : [], [13, 14]);

console.log("quran-ayah-derivation: the ayahs are read back out of the body exactly, or refused by name");
