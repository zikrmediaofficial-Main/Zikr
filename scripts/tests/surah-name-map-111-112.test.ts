/**
 * The name map had the last two chapters of the mu'awwidhat the wrong way round.
 *
 * getSurahName() is what the verse gate writes into its own audit line, and on 2026-12-21 two quran rows
 * carried each other's names: 30fda588 (الإخلاص, quran:112) was recorded as "سورة المسد (112:1-2)" and
 * e3a0dc5e (المسد, quran:111) as "سورة الإخلاص (111:5-5)". The message template was right; the data was
 * wrong - `surahNameToId` said الإخلاص: 111 and المسد: 112. The same map answers a name typed by a person
 * (getSurahIdFromName), so a free-text reference to الإخلاص resolved to 111 as well.
 *
 * Nothing here is recalled. 111 is the chapter that opens «تبت يدا أبي لهب» and ends «حبل من مسد», and 112
 * is the chapter that opens «قل هو الله أحد»; both are read from the mushaf this repository carries. The
 * ayah counts in the same file disagree with the swap on their own: 111 has five ayahs and 112 has four,
 * so الإخلاص cannot be 111 whatever the map says.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  getSurahIdFromName,
  surahAyahCounts,
  surahNameToId,
} from "../../src/features/quran/utils/surah-mapping";
import { getSurahName } from "../../src/features/quran/utils/surah-names";

const mushaf = JSON.parse(readFileSync("public/quran/mushaf-hafs.json", "utf8")) as Array<{
  surah_id: number;
  text_uthmani: string | null;
}>;

const HARAKAT = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u08D3-\u08FF]/g;

const strip = (text: string) => text.replace(HARAKAT, "").replace(/[ٱأإآ]/g, "ا");

const chapterText = (surahId: number) =>
  strip(
    mushaf
      .filter((ayah) => ayah.surah_id === surahId)
      .map((ayah) => ayah.text_uthmani ?? "")
      .join(" "),
  );

// Which chapter each number is, read from the chapter's own words.
assert.match(chapterText(111), /تبت يدا ابى لهب/, "surah 111 is the chapter that opens «تبت يدا أبي لهب»");
assert.match(chapterText(111), /حبل من مسد/, "surah 111 is the chapter that ends «حبل من مسد»");
assert.match(chapterText(112), /قل هو الله احد/, "surah 112 is the chapter that opens «قل هو الله أحد»");
assert.doesNotMatch(chapterText(112), /مسد/, "the palm-fibre word is in 111, not in 112");

// So each name sits on that number, in both directions.
assert.equal(getSurahIdFromName("المسد"), 111, "المسد is surah 111");
assert.equal(getSurahIdFromName("الإخلاص"), 112, "الإخلاص is surah 112");
assert.equal(getSurahName(111), "المسد", "surah 111 is named المسد");
assert.equal(getSurahName(112), "الإخلاص", "surah 112 is named الإخلاص");

// The ayah counts are the check that catches a swap without knowing either name: a name must sit on the id
// whose count is that chapter's count in the mushaf, and the name must come back from that id unchanged.
for (const [name, id] of Object.entries(surahNameToId)) {
  const counted = mushaf.filter((ayah) => ayah.surah_id === id).length;
  assert.equal(surahAyahCounts[id], counted, `surah ${id} (${name}) ayah count disagrees with the mushaf`);
  assert.equal(getSurahName(id), name, `surah ${id} is named ${name} in the map and ${getSurahName(id)} back`);
}

assert.equal(Object.keys(surahNameToId).length, 114, "every chapter has exactly one name");
assert.equal(new Set(Object.values(surahNameToId)).size, 114, "no two names share a number");
