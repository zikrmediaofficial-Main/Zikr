import assert from "node:assert/strict";
import { chooseCuratedMatch, isSoundGrade, matnOf, normalizeArabic } from "../../src/features/videos/services/curated-match";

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

// Length is no longer the test. The canonical post-prayer tasbih is 672 characters because its chain is
// long, and it must be accepted; what is refused is a row that only mentions the phrase in its chain.
const longMatn = chooseCuratedMatch(phrase, [
  {
    id: "bukhari-843-like",
    textAr: "حدثنا محمد بن أبي بكر، قال حدثنا معتمر، عن عبيد الله، عن سمى، عن أبي صالح، عن أبي هريرة رضي الله عنه عن النبي صلى الله عليه وسلم قال " + phrase + " في يوم مائة مرة حطت خطاياه".padEnd(500, " "),
    gradeAr: "صحيح — ضمن صحيح البخاري",
  },
]);
assert.equal(longMatn.ok, true, "a long chain is not a reason to refuse the hadith");
assert.match(matnOf("حدثنا فلان عن فلان عن أبي هريرة عن النبي صلى الله عليه وسلم «" + phrase + "»"), /سبحان الله وبحمده/);
assert.ok(!matnOf("حدثنا فلان عن فلان عن أبي هريرة عن النبي صلى الله عليه وسلم «" + phrase + "»").includes("حدثنا"), "the chain is cut off");

const chainOnly = chooseCuratedMatch(phrase, [
  { id: "chain-mention", textAr: "حدثنا أحمد بن " + phrase + " عن أبيه عن النبي صلى الله عليه وسلم قال اتقوا النار", gradeAr: "صحيح" },
]);
assert.equal(chainOnly.ok, false, "a mention inside the chain is not the matn");
assert.match(chainOnly.ok ? "" : chainOnly.reasonAr, /السند أو عرضًا/);

// No candidate at all is its own answer, not a silent null.
const none = chooseCuratedMatch("عبارة غير موجودة", [{ id: "a", textAr: "نص آخر", gradeAr: "صحيح" }]);
assert.equal(none.ok, false);
assert.match(none.ok ? "" : none.reasonAr, /لا يوجد حديث/);

console.log("curated match: normalisation, grade filter, length rule and refusals passed.");
