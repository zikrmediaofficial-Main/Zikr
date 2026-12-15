import assert from "node:assert/strict";
import {
  CURATED_ADHKAR_SOURCES,
  CURATED_ADHKAR_TOPICS,
  pickAdhkarSlotIndex,
} from "../../src/features/videos/data/curated-content";
import {
  assertAdhkarCardText,
  findAdhkarCardTextProblem,
} from "../../src/features/videos/services/adhkar-card-text";

/**
 * On 15 Dec 2026 two adhkar renders passed the caption mark gate and drew a production brief on
 * the card, cut off mid-sentence:
 *
 *   5216f6df adhkar-morning:11  «من أذكار المساء المشهورة الثابتة: أعوذ بكلمات الله التامات من شر
 *                               ما خلق. يقدم الفيديو العبارة مع عدد التكرار والمرجع بوضوح، مع تجنب
 *                               تحويل الفضائل الواردة في الحديث إلى وعود دنيوية عامة.»
 *   a425852f adhkar-evening:11  «من أذكار التوحيد التي وردت في السنة قول: لا إله إلا الله وحده لا
 *                               شريك له... يذكر الفيديو العدد المروي في المصدر، ويعرض الفضل بصياغة
 *                               منضبطة من الحديث نفسه.»
 *
 * The mark gate was right to pass them: it measures where marks are drawn, not whether the words
 * are the dhikr. These tests are the other half.
 */

const RENDERED_BRIEF_MORNING =
  "من أذكار المساء المشهورة الثابتة: أعوذ بكلمات الله التامات من شر ما خلق. يقدم الفيديو العبارة مع عدد التكرار والمرجع بوضوح، مع تجنب تحويل الفضائل الواردة في الحديث إلى وعود دنيوية عامة.";

const RENDERED_BRIEF_EVENING =
  "من أذكار التوحيد التي وردت في السنة قول: لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير. يذكر الفيديو العدد المروي في المصدر، ويعرض الفضل بصياغة منضبطة من الحديث نفسه.";

/** The exact strings the two videos drew, as they appeared on the card. */
const DRAWN_MORNING =
  "من أذكار المساء المشهورة التابعة: أعوذ بكلمات الله التامات من شر ما خلق. يقدم";
const DRAWN_EVENING =
  "الفيديو العبارة مع عدد التكرار والمرجع بوضوح، مع تجنب تحويل الفضائل الواردة في الحديث إلى";

// The two requests that shipped a brief are refused.
for (const [label, text] of [
  ["5216f6df content.text", RENDERED_BRIEF_MORNING],
  ["a425852f content.text", RENDERED_BRIEF_EVENING],
  ["5216f6df drawn frame", DRAWN_MORNING],
  ["a425852f drawn frame", DRAWN_EVENING],
] as const) {
  assert.notEqual(
    findAdhkarCardTextProblem(text),
    null,
    label + " must be refused: it is a brief, not a dhikr",
  );
  assert.throws(
    () => assertAdhkarCardText(text, label),
    /adhkar card text:/,
    label + " must throw at the render",
  );
}

// Each shape the guard names is caught on its own, so a future writer cannot slip one past.
for (const [code, text] of [
  ["refers_to_video", "ذكر مأثور. يقدم الفيديو العبارة."],
  ["refers_to_video", "يمكن تحويل ذكر ما بعد الصلاة إلى مقطع."],
  ["instruction_to_producer", "أعوذ بكلمات الله التامات من شر ما خلق. مع تجنب الإطالة."],
  ["instruction_to_producer", "لا إله إلا الله وحده لا شريك له. لا ينبغي دمج صيغ."],
  ["unterminated_sentence", "أعوذ بكلمات الله التامات من شر ما خلق. يقدم"],
  ["empty", "   "],
] as const) {
  const problem = findAdhkarCardTextProblem(text);
  assert.equal(problem?.code, code, "expected " + code + " for: " + text);
}

// Every dhikr that can actually be seeded passes, so the guard does not block the pool.
for (const source of CURATED_ADHKAR_SOURCES) {
  assert.equal(
    findAdhkarCardTextProblem(String(source.text ?? "")),
    null,
    "curated adhkar source " + source.id + " must be drawable: " + String(source.text),
  );
}

// The renderable pool is the dhikr and nothing else: no editorial paragraph survives in it.
assert.ok(CURATED_ADHKAR_SOURCES.length > 0, "the adhkar pool must not be empty");
for (const source of CURATED_ADHKAR_SOURCES) {
  assert.ok(
    !String(source.text ?? "").includes("الفيديو"),
    "curated adhkar source " + source.id + " still talks about the video",
  );
}

// Topics are kept but are not renderable, so nothing can seed from an article.
for (const topic of CURATED_ADHKAR_TOPICS) {
  assert.equal(
    CURATED_ADHKAR_SOURCES.some((source) => source.id === topic.id),
    false,
    "topic " + topic.id + " must not also be a renderable source",
  );
}

// A morning request never gets an evening dhikr, and the other way round. This is the defect
// behind 5216f6df: a morning slot seeded from an entry that says "من أذكار المساء".
for (let day = 1; day <= 40; day += 1) {
  const morning = CURATED_ADHKAR_SOURCES[pickAdhkarSlotIndex(CURATED_ADHKAR_SOURCES, day, 1, "morning")];
  const evening = CURATED_ADHKAR_SOURCES[pickAdhkarSlotIndex(CURATED_ADHKAR_SOURCES, day, 2, "evening")];
  assert.notEqual(morning.timeOfDay, "evening", "day " + day + ": morning slot got an evening dhikr");
  assert.notEqual(evening.timeOfDay, "morning", "day " + day + ": evening slot got a morning dhikr");
}

// A slot with no eligible source fails loudly instead of falling back to an unrelated dhikr.
assert.throws(
  () => pickAdhkarSlotIndex(
    [{ timeOfDay: "evening" as const, text: "أعوذ بكلمات الله التامات من شر ما خلق." }],
    1,
    1,
    "morning",
  ),
  /No adhkar source is eligible for a morning slot/,
);

console.log("Adhkar card text guard passed.");
