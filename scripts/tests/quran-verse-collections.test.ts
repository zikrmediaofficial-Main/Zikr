import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  QURAN_COLLECTIONS,
  QURAN_COLLECTION_GROUPS,
  QURAN_COLLECTION_SURAH_NAMES,
  quranAyahLabel,
  recommendedPick,
} from "../../src/features/videos/data/curated-quran-collections";

/**
 * The picker lets an operator publish a verse without typing a surah number, so
 * a wrong reference here reaches a real video. Every reference is checked
 * against the mushaf the app already ships: a surah outside 1..114, an ayah
 * beyond that surah's count, or a surah name that disagrees with the bundle
 * fails this test instead of shipping.
 */
const bundle = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../content/mushaf/bundle.json", import.meta.url)), "utf8"),
) as { index: { surahs: Array<{ id: number; name: string; ayahs: number }> } };

const ayahCount = new Map<number, number>();
const surahName = new Map<number, string>();
for (const surah of bundle.index.surahs) {
  ayahCount.set(surah.id, surah.ayahs);
  surahName.set(surah.id, surah.name);
}

assert.equal(ayahCount.size, 114, "the mushaf bundle must describe all 114 surahs");

const groupIds = new Set(QURAN_COLLECTION_GROUPS.map((group) => group.id));
assert.deepEqual(
  [...groupIds].sort(),
  ["feeling", "situation", "time", "topic"],
  "the picker offers exactly the four groups the studio shows as tabs",
);

const collectionIds = new Set<string>();
const usedSurahs = new Set<number>();
let pickCount = 0;

for (const group of QURAN_COLLECTION_GROUPS) {
  const inGroup = QURAN_COLLECTIONS.filter((collection) => collection.group === group.id);
  assert.ok(
    inGroup.length >= 3,
    `group ${group.id} needs at least three collections to be worth a tab, found ${inGroup.length}`,
  );
  assert.ok(group.title.trim().length > 0, `group ${group.id} needs a label`);
  assert.ok(group.question.trim().length > 0, `group ${group.id} needs the question it answers`);
}

for (const collection of QURAN_COLLECTIONS) {
  assert.ok(!collectionIds.has(collection.id), `duplicate collection id: ${collection.id}`);
  collectionIds.add(collection.id);
  assert.ok(groupIds.has(collection.group), `${collection.id} is in an unknown group`);
  assert.ok(collection.title.trim().length >= 3, `${collection.id} needs a shelf title`);
  assert.ok(collection.hint.trim().length >= 10, `${collection.id} needs a hint that says who it is for`);
  assert.ok(collection.picks.length >= 1, `${collection.id} has no verses`);

  const recommended = collection.picks.filter((pick) => pick.recommended);
  assert.equal(recommended.length, 1, `${collection.id} must mark exactly one recommended verse`);
  assert.equal(
    recommendedPick(collection),
    recommended[0],
    `${collection.id} must recommend the verse it marks`,
  );

  const seen = new Set<string>();
  for (const pick of collection.picks) {
    const key = `${pick.surahId}:${pick.ayahNumber}`;
    assert.ok(!seen.has(key), `${collection.id} lists ${key} twice`);
    seen.add(key);
    pickCount += 1;
    usedSurahs.add(pick.surahId);

    assert.ok(
      Number.isInteger(pick.surahId) && pick.surahId >= 1 && pick.surahId <= 114,
      `${collection.id} has surah outside 1..114: ${pick.surahId}`,
    );
    const total = ayahCount.get(pick.surahId);
    assert.ok(total !== undefined, `${collection.id} names a surah the mushaf does not have: ${pick.surahId}`);
    assert.ok(
      Number.isInteger(pick.ayahNumber) && pick.ayahNumber >= 1 && pick.ayahNumber <= total,
      `${collection.id} points at ${pick.surahId}:${pick.ayahNumber}, but that surah has ${total} verses`,
    );
    assert.ok(
      pick.reason.trim().length >= 25,
      `${collection.id} ${key} needs a reason an operator can read and decide on`,
    );
    assert.ok(
      quranAyahLabel(pick).includes(surahName.get(pick.surahId) ?? ""),
      `${collection.id} ${key} labels the verse with the wrong surah name`,
    );
  }
}

assert.ok(
  QURAN_COLLECTIONS.length >= 16,
  `the library should cover everyday cases, found ${QURAN_COLLECTIONS.length} collections`,
);
assert.ok(pickCount >= 35, `the library should offer real choice, found ${pickCount} verses`);

for (const [id, name] of Object.entries(QURAN_COLLECTION_SURAH_NAMES)) {
  const surahId = Number(id);
  assert.ok(usedSurahs.has(surahId), `surah name for ${id} is stale: no pick uses it`);
  assert.equal(
    name,
    surahName.get(surahId),
    `surah ${id} is labelled ${name} but the mushaf calls it ${surahName.get(surahId)}`,
  );
}
for (const surahId of usedSurahs) {
  assert.ok(
    QURAN_COLLECTION_SURAH_NAMES[surahId],
    `surah ${surahId} is used by a pick but has no label, so the picker would show a bare number`,
  );
}

console.log(
  `Quran verse collections contract passed: ${QURAN_COLLECTIONS.length} collections, ${pickCount} verses, 4 groups.`,
);
