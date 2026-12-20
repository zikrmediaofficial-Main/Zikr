import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { surahNameToId } from "../../src/features/quran/utils/surah-mapping";
import { getSurahName } from "../../src/features/quran/utils/surah-names";

/**
 * The surah name map, checked against the mushaf corpus rather than against two fixtures.
 *
 * Why this exists: surah-mapping.ts mapped الإخلاص to 111 and المسد to 112 - the pair is the other way
 * round - and every name shown to a reader derives from it (surah-names.ts builds its id→name list from
 * this map, and the verse gate, the admin video detail and spiritual-ai all call getSurahName). A row
 * that is المسد 111:1-2 reported itself as "سورة الإخلاص (111:1-2)", which is a wrong name on a card
 * for a correct match. Matching was never affected: it keys on surah_id.
 *
 * The corpus carries no surah names - it is ayah rows with surah_id, text and page - so the name half
 * cannot be checked against it. What it can check is coverage and shape: every surah id the corpus
 * actually contains is named by the map, the map is a bijection over 1..114 with no gaps, and no id is
 * claimed twice. The two pairs that were wrong are asserted explicitly, because that is the regression.
 */

type Ayah = { surah_id: number };

const corpus = JSON.parse(readFileSync("public/quran/mushaf-hafs.json", "utf8")) as Ayah[];

test("every surah in the mushaf corpus has a name in the map", () => {
  const ids = new Set(corpus.map((ayah) => ayah.surah_id));
  assert.equal(ids.size, 114, "the corpus must carry all 114 surahs, or this check is meaningless");
  const unnamed = [...ids].filter((id) => !getSurahName(id)).sort((left, right) => left - right);
  assert.deepEqual(unnamed, [], `surahs in the corpus with no name: ${unnamed.join(", ")}`);
});

test("the map is a bijection over 1..114", () => {
  const ids = Object.values(surahNameToId);
  assert.equal(Object.keys(surahNameToId).length, 114, "the map must carry 114 names");
  assert.equal(new Set(ids).size, 114, "two names must not claim the same surah");
  const expected = Array.from({ length: 114 }, (_unused, index) => index + 1);
  assert.deepEqual([...ids].sort((left, right) => left - right), expected, "every surah 1..114 must be named exactly once");
});

test("111 is المسد and 112 is الإخلاص", () => {
  // The pair that was reversed. Named explicitly so the regression cannot come back quietly.
  assert.equal(getSurahName(111), "المسد");
  assert.equal(getSurahName(112), "الإخلاص");
  assert.equal(surahNameToId["المسد"], 111);
  assert.equal(surahNameToId["الإخلاص"], 112);
});

test("the last four surahs are in order", () => {
  // 111-114 is where the error lived, so the neighbourhood is asserted rather than only the pair.
  assert.deepEqual(
    [getSurahName(111), getSurahName(112), getSurahName(113), getSurahName(114)],
    ["المسد", "الإخلاص", "الفلق", "الناس"],
  );
});
