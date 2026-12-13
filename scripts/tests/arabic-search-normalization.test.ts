import assert from "node:assert/strict";
import { normalizeArabicSearchText } from "../../src/lib/search/arabic-normalization";

const cases: Array<[string, string]> = [
  ["الْقُرْآنِ", "القران"],
  ["أَإِآُٱ", "اااا"],
  ["هَذَا الْحَدِيثُ", "هذا الحديث"],
  ["مُوسَى", "موسي"],
  ["السَّلَامُ عَلَيْكُمْ", "السلام عليكم"],
];

for (const [input, expected] of cases) {
  assert.equal(normalizeArabicSearchText(input), expected, input);
}

// The standalone hamza is not a distinction a reader searching for a name makes. Left in,
// the Uthmani spelling and the ordinary one normalise to different strings, which is how
// «ءادم» and «آدم» came to answer with two different sets of rows.
const same: Array<[string, string]> = [
  ["ءَادَمَ", "آدم"],
  ["ءادم", "ادم"],
  ["قرءان", "قرآن"],
  ["ٱلْأَسْمَٰٓاءَ", "الأسماء"],
  ["مَرۡيَمَ", "مريم"],
];

for (const [left, right] of same) {
  assert.equal(
    normalizeArabicSearchText(left),
    normalizeArabicSearchText(right),
    `${left} and ${right} must normalise the same`,
  );
}

// The migration that carries this into the index asserts the same equality in SQL before
// it rebuilds a single vector: supabase/migrations/20261216120000_arabic_search_hamza_fold.sql
assert.equal(normalizeArabicSearchText("ءَادَمَ"), "ادم");

console.log("Arabic search normalization tests passed.");
