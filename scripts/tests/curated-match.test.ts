import assert from "node:assert/strict";
import { chooseCuratedMatch, isSoundGrade, normalizeArabic } from "../../src/features/videos/services/curated-match";

// The rule that decides which corpus row a curated dhikr points at. Every case below is a real row shape
// from production, including the one that made the rule necessary: the shortest match for «أصبحنا وأصبح
// الملك لله» is graded ضعيف.

assert.equal(normalizeArabic("سُبْحَانَ اللَّهِ وَبِحَمْدِهِ"), "سبحان الله وبحمده");
assert.equal(normalizeArabic("أَصْبَحْنَا"), normalizeArabic("اصبحنا"), "hamza forms fold together");

assert.equal(isSoundGrade("صحيح — الألباني"), true);
assert.equal(isSoundGrade("حسن صحيح — شعيب الأرناؤوط"), true);
assert.equal(isSoundGrade("ضعيف — الألباني"), false, "weak is weak even beside a strong chain");
assert.equal(isSoundGrade("صحيح لغيره — سليم الهلالي"), true);
assert.equal(isSoundGrade(null), false);

const phrase = "سبحان الله وبحمده";

// The dhikr itself beats a long chapter that quotes it.
const chosen = chooseCuratedMatch(phrase, [
  { id: "long", textAr: "حَدَّثَنَا زُهَيْرٌ ".repeat(40) + "سبحان الله وبحمده", gradeAr: "صحيح — الألباني" },
  { id: "dhikr", textAr: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ.", gradeAr: "صحيح — الألباني" },
]);
assert.equal(chosen.ok, true);
assert.equal(chosen.ok ? chosen.id : "", "dhikr");

// A weak narration is refused even when it is the only short match - this is the case the corpus produced.
const weak = chooseCuratedMatch("أصبحنا وأصبح الملك لله", [
  { id: "weak-short", textAr: "أَصْبَحْنَا وَأَصْبَحَ الْمُلْكُ لِلَّهِ", gradeAr: "ضعيف — الألباني" },
]);
assert.equal(weak.ok, false);
assert.match(weak.ok ? "" : weak.reasonAr, /غير سليمة/);

// A sound but very long row is refused: it is a chapter, not the dhikr.
const longOnly = chooseCuratedMatch(phrase, [{ id: "chapter", textAr: "x ".repeat(300) + phrase, gradeAr: "صحيح" }]);
assert.equal(longOnly.ok, false);
assert.match(longOnly.ok ? "" : longOnly.reasonAr, /فصل طويل/);

// No candidate at all is its own answer, not a silent null.
const none = chooseCuratedMatch("عبارة غير موجودة", [{ id: "a", textAr: "نص آخر", gradeAr: "صحيح" }]);
assert.equal(none.ok, false);
assert.match(none.ok ? "" : none.reasonAr, /لا يوجد حديث/);

console.log("curated match: normalisation, grade filter, length rule and refusals passed.");
