import assert from "node:assert/strict";

import {
  QURAN_COLLECTIONS,
} from "../../src/features/videos/data/curated-quran-collections";
import {
  deriveRequestText,
  isConfidentMatch,
  matchQuranCollections,
  normalizeArabicForMatch,
} from "../../src/features/videos/data/quran-collection-match";

/**
 * The matcher turns what a person types into a shelf, and the studio then offers that shelf's
 * recommended verse. Two things are load-bearing here: it must never answer with a verse of its
 * own (it only ranks collections whose picks are already checked against the mushaf by
 * quran-verse-collections.test.ts), and it must not sound certain when it is not - a confident
 * wrong shelf puts a checked verse in front of the wrong moment, which is the kind of mistake
 * nobody notices until it is published.
 */

// 1. Every shelf can be reached by words, and no word points at two shelves in the same tab.
for (const collection of QURAN_COLLECTIONS) {
  assert.ok(collection.keywords.length >= 3, `${collection.id} needs at least three keywords`);
  const seen = new Set<string>();
  for (const keyword of collection.keywords) {
    const normalized = normalizeArabicForMatch(keyword);
    assert.ok(normalized.length > 0, `${collection.id} has a keyword that normalizes to nothing: ${keyword}`);
    assert.ok(!seen.has(normalized), `${collection.id} repeats the keyword ${keyword}`);
    seen.add(normalized);
  }
}

for (const collection of QURAN_COLLECTIONS) {
  for (const other of QURAN_COLLECTIONS) {
    if (other.id === collection.id || other.group !== collection.group) continue;
    const shared = collection.keywords
      .map(normalizeArabicForMatch)
      .filter((keyword) => other.keywords.map(normalizeArabicForMatch).includes(keyword));
    assert.deepEqual(
      shared,
      [],
      `${collection.id} and ${other.id} share ${shared.join(", ")} inside one tab, so the tab cannot answer`,
    );
  }
}

// 2. A situation a person would actually type lands on the shelf it means.
const clearCases: Array<[string, string]> = [
  ["هم كبير ومفيش مخرج", "situation-hardship"],
  ["فقدت أمي الشهر الماضي وحزني مش بيخلص", "situation-sadness"],
  ["أبحث عن عمل جديد والرزق ضيق", "topic-rizq"],
  ["قرب رمضان وعايز محتوى للشهر", "time-ramadan"],
  ["خطبة الجمعة الجاية", "time-friday"],
  ["قلقان على ابني ومش عارف أطمن", "feeling-anxiety"],
  ["مش قادر أكمل اليوم من الإرهاق", "feeling-exhaustion"],
  ["محتار بين شغلين ومش عارف أختار", "situation-decision"],
];

for (const [situation, expected] of clearCases) {
  const matches = matchQuranCollections(situation);
  assert.ok(matches.length > 0, `"${situation}" matched nothing`);
  assert.equal(matches[0].collection.id, expected, `"${situation}" landed on ${matches[0].collection.id}`);
  assert.ok(matches[0].matched.length > 0, "a match must say which words carried it");
}

// 3. Ambiguity is reported as ambiguity, not as an answer.
for (const ambiguous of ["عندي امتحان بكرة وخايف", "زعلان من أخويا ومحتاج أسامح"]) {
  const matches = matchQuranCollections(ambiguous);
  assert.ok(matches.length >= 2, `"${ambiguous}" should offer more than one shelf`);
  assert.equal(isConfidentMatch(matches), false, `"${ambiguous}" must not be presented as certain`);
}

// 4. An unrelated phrase returns nothing rather than the least-bad shelf.
assert.deepEqual(matchQuranCollections("مرحبا كيف الحال"), []);
assert.deepEqual(matchQuranCollections("   "), []);

// 5. The result carries shelves and picks, never verse text.
for (const match of matchQuranCollections("قلقان ومحتاج طمأنينة")) {
  assert.ok(QURAN_COLLECTIONS.some((collection) => collection.id === match.collection.id));
  assert.equal(typeof match.collection.id, "string");
  assert.ok(match.pick === null || Number.isSafeInteger(match.pick.surahId));
  assert.ok(!("text" in (match.pick ?? {})), "the matcher must not carry verse text");
}

// 6. Normalization folds the spelling a person actually types.
assert.equal(normalizeArabicForMatch("القلقُ"), "قلق");
assert.equal(normalizeArabicForMatch("إحساس"), "احساس");
assert.equal(normalizeArabicForMatch("ضِيقة"), "ضيقه");
assert.equal(normalizeArabicForMatch("والرزق"), "رزق");
assert.equal(normalizeArabicForMatch("الله"), "الله");

// 7. The request text is derived from the curated reason, and stays inside the API's limits.
for (const situation of ["قلقان على ابني", "مش قادر أنام", "هم كبير ومفيش مخرج"]) {
  const [first] = matchQuranCollections(situation);
  assert.ok(first, `"${situation}" matched nothing`);
  const text = deriveRequestText(first);
  assert.ok(text.title.length >= 3 && text.title.length <= 180, "title must satisfy the create route");
  assert.ok(text.description.length >= 5 && text.description.length <= 1000, "description must satisfy the create route");
  assert.ok(
    first.pick ? text.description.startsWith(first.pick.reason.trim()) : true,
    "the description must open with the pick's own curated reason",
  );
  assert.ok(text.title.includes(first.collection.title), "the title must name the shelf it came from");
}

console.log("quran-collection-match: shelves ranked, ambiguity admitted, no verse text");
