import assert from "node:assert/strict";
import { checkNarrationText, partitionNarratable, PRODUCTION_BRIEF_TELLS } from "../../src/features/videos/services/narration-source";

// The guard that would have stopped eleven published adhkar videos from narrating a production brief.
// The real texts below are the ones that were published, so these cases are the defect itself.

const briefs = [
  "فيديو تجميعي يشرح فكرة ورد الصباح والمساء ويقسمه إلى وحدات: التوحيد، الاستعاذة، التسبيح.",
  "العدد في واجهة الأذكار ليس رقماً تجميلياً؛ إذا ورد في الرواية عدد محدد يظهر كما هو.",
  "مقطع توعوي يشرح للمستخدم أن الذكر الثابت شيء، والعبارات المنتشرة المنسوبة شيء آخر.",
  "مادة قصيرة عن ملازمة الاستغفار والتوبة، مع التفريق بين نصوص الاستغفار.",
  "يمكن تحويل ذكر ما بعد الصلاة إلى مقطع صوتي تعليمي يذكّر المستخدم بالتسبيح.",
  "تذكير صوتي هادئ بعد الصلاة يوجه المستخدم إلى المحافظة على الأذكار الثابتة.",
  "ذكر مأثور يمكن تقديمه في فيديو هادئ للصباح والمساء: سبحان الله وبحمده.",
];
for (const brief of briefs) {
  const verdict = checkNarrationText(brief);
  assert.equal(verdict.brief, true, `must refuse: ${brief.slice(0, 30)}`);
  assert.match(verdict.brief ? verdict.reasonAr : "", /وصف للفيديو/, "the reason is Arabic and says what is wrong");
}

// Real content passes, including text that mentions the word ذكر many times.
const real = [
  "سبحان الله وبحمده، سبحان الله العظيم.",
  "اللهم أنت ربي لا إله إلا أنت، خلقتني وأنا عبدك.",
  "كان النبي صلى الله عليه وسلم إذا أصبح قال: أصبحنا وأصبح الملك لله.",
];
for (const text of real) assert.equal(checkNarrationText(text).brief, false, `must allow: ${text.slice(0, 30)}`);

// Empty is refused with its own reason rather than being read as nothing to say.
const empty = checkNarrationText("   ");
assert.equal(empty.brief, true);
assert.match(empty.brief ? empty.reasonAr : "", /المصدر فارغ/);

// The pool split keeps the good entries and names the refused ones.
const split = partitionNarratable([
  { id: "good-1", text: "سبحان الله وبحمده" },
  { id: "curated-adhkar-morning-evening", text: "فيديو تجميعي يشرح فكرة ورد الصباح والمساء" },
  { id: "good-2", text: "اللهم صل على محمد" },
]);
assert.deepEqual(split.usable.map((entry) => entry.id), ["good-1", "good-2"]);
assert.deepEqual(split.refused.map((entry) => entry.id), ["curated-adhkar-morning-evening"]);

// The list is short enough to read, and every entry in it actually fires.
assert.ok(PRODUCTION_BRIEF_TELLS.length <= 20);
for (const tell of PRODUCTION_BRIEF_TELLS) {
  assert.equal(checkNarrationText(`نص يحتوي ${tell} هنا`).brief, true, `${tell} must fire`);
}

console.log("narration source: brief detection, real text, empty and pool split passed.");
