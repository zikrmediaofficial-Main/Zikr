import assert from "node:assert/strict";
import test from "node:test";

import { normalizeArabic } from "../backfill-hadith-english";

/**
 * The backfill only writes English when the Arabic matches exactly, so the folding rules are
 * the safety net: they must ignore orthographic noise and nothing else.
 */
test("normalizeArabic folds diacritics and tatweel", () => {
  assert.equal(normalizeArabic("حَدَّثَنَا"), "حدثنا");
  assert.equal(normalizeArabic("حَـدَّثَـنَا"), "حدثنا");
});

test("normalizeArabic unifies alef, ya and ta marbuta forms", () => {
  assert.equal(normalizeArabic("أإآٱ"), "اااا");
  assert.equal(normalizeArabic("على"), "علي");
  assert.equal(normalizeArabic("صلاة"), "صلاه");
});

test("normalizeArabic drops direction marks, punctuation and digits", () => {
  assert.equal(normalizeArabic("\u200f صلاة، 5 \u200f"), "صلاه");
  assert.equal(normalizeArabic("قال: «نعم»"), "قال نعم");
});

test("normalizeArabic collapses whitespace and handles empty input", () => {
  assert.equal(normalizeArabic("  قال   رسول   الله  "), "قال رسول الله");
  assert.equal(normalizeArabic(null), "");
  assert.equal(normalizeArabic(undefined), "");
  assert.equal(normalizeArabic(""), "");
});

test("normalizeArabic keeps Latin letters out of the key", () => {
  assert.equal(normalizeArabic("صلاة abc"), "صلاه");
});
