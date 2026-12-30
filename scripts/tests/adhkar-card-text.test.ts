import assert from "node:assert/strict";

const PARAGRAPH_LENGTH_FOR_TEST = 160;
import {
  CURATED_ADHKAR_SOURCES,
  adhkarCorpusCategories,
  pickAdhkarSlotIndex,
  resolveAdhkarEntry,
} from "../../src/features/videos/data/curated-content";
import {
  adhkarTimeOfDayFor,
  adhkarTimeOfDayReason,
} from "../../src/features/videos/data/adhkar-time-of-day";
import {
  adhkarCardCaption,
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

// Every dhikr that can actually be seeded passes, so the guard does not block the pool. The
// text is resolved the same way the seeder resolves it, because a corpus-backed entry carries no
// text of its own until it is.
const RESOLVED_POOL = CURATED_ADHKAR_SOURCES.map((source) => resolveAdhkarEntry(source));

for (const source of RESOLVED_POOL) {
  assert.ok(
    String(source.text ?? "").trim().length > 0,
    "curated adhkar source " + source.id + " resolved to an empty card text",
  );
  assert.equal(
    findAdhkarCardTextProblem(String(source.text ?? "")),
    null,
    "curated adhkar source " + source.id + " must be drawable: " + String(source.text),
  );
  assert.ok(
    source.timeOfDay === "morning" || source.timeOfDay === "evening" || source.timeOfDay === "any",
    "curated adhkar source " + source.id + " has no usable timeOfDay",
  );
}

// The corpus is the source of truth for a corpus-backed entry, and time of day is read from
// which categories hold the phrase rather than declared by hand. «أعوذ بكلمات الله التامات» is
// in both the morning and the evening list, so it is usable at either and must not be evening-only.
const audhu = RESOLVED_POOL.find((source) => source.id === "curated-adhkar-audhu-kalimat");
assert.ok(audhu, "the audhu entry must be in the pool");
assert.equal(audhu.timeOfDay, "any", "a phrase in both morning and evening is not evening-only");
assert.deepEqual(
  adhkarCorpusCategories("بِكَلِمَاتِ اللَّهِ التَّامَّاتِ").sort(),
  ["evening", "morning"],
);

// Istighfar comes back from the corpus rather than from a writer.
const istighfar = RESOLVED_POOL.find((source) => source.id === "curated-adhkar-istighfar");
assert.ok(istighfar, "istighfar must be back in the renderable pool");
assert.ok(
  String(istighfar.text ?? "").includes("أَسْتَغْفِرُ اللَّهَ"),
  "istighfar must resolve to the corpus phrase, got: " + String(istighfar.text),
);
assert.ok(istighfar.sourceLabel, "istighfar must carry the corpus reference");

// A corpus reference that no longer matches fails loudly instead of drawing the wrong words.
assert.throws(
  () => resolveAdhkarEntry({
    id: "test-broken-ref",
    category: "adhkar" as const,
    title: "test",
    text: "",
    sourceLabel: "",
    sourceUrl: "",
    corpus: { category: "morning" as const, includes: "عبارة ليست في المدونة" },
  }),
  /adhkar corpus: no item in the morning category contains/,
);

// The renderable pool is the dhikr and nothing else: no editorial paragraph survives in it.
assert.ok(CURATED_ADHKAR_SOURCES.length > 0, "the adhkar pool must not be empty");
for (const source of CURATED_ADHKAR_SOURCES) {
  assert.ok(
    !String(source.text ?? "").includes("الفيديو"),
    "curated adhkar source " + source.id + " still talks about the video",
  );
}


// A morning request never gets an evening dhikr, and the other way round. This is the defect
// behind 5216f6df: a morning slot seeded from an entry that says "من أذكار المساء".
//
// The stored tag is not what the assertion reads, because the stored tag is the thing that was
// wrong in 5216f6df and the resolver is what decides now. So the guard asks the resolver what a
// drawn dhikr's time is, and it separately requires that a stored tag the resolver overrides
// carries a written reason: an override nobody recorded is the same defect in a new place.
for (let day = 1; day <= 40; day += 1) {
  const morning = RESOLVED_POOL[pickAdhkarSlotIndex(RESOLVED_POOL, day, 1, "morning")];
  const evening = RESOLVED_POOL[pickAdhkarSlotIndex(RESOLVED_POOL, day, 2, "evening")];
  assert.notEqual(
    adhkarTimeOfDayFor(morning),
    "evening",
    "day " + day + ": morning slot got a dhikr that belongs to the evening",
  );
  assert.notEqual(
    adhkarTimeOfDayFor(evening),
    "morning",
    "day " + day + ": evening slot got a dhikr that belongs to the morning",
  );
  for (const drawn of [morning, evening]) {
    if (adhkarTimeOfDayFor(drawn) === drawn.timeOfDay) continue;
    assert.ok(
      adhkarTimeOfDayReason(drawn),
      "curated adhkar source " + drawn.id + " is drawn as " + adhkarTimeOfDayFor(drawn) +
        " while its stored tag says " + drawn.timeOfDay + ", and no reason records the override",
    );
  }
}

// A slot with no eligible source fails loudly instead of falling back to an unrelated dhikr.
//
// The dhikr below belongs to the evening in its stored tag and in its own words, so a morning slot
// has nothing to draw. The previous fixture was «أعوذ بكلمات الله التامات من شر ما خلق», which the
// resolver reads as an any-hour form - it is said on alighting anywhere - so it was never the
// evening-only source this assertion needs, and the assertion was passing on its tag rather than
// on the pool.
assert.throws(
  () => pickAdhkarSlotIndex(
    [{ timeOfDay: "evening" as const, text: "أمسينا وأمسى الملك لله، والحمد لله." }],
    1,
    1,
    "morning",
  ),
  /No adhkar source is eligible for a morning slot/,
);

// The card under the dhikr carries the count and the reference, not the dhikr again.
assert.equal(
  adhkarCardCaption({ count: 3, reference: "حصن المسلم 97 — مع تخريج المصادر المذكورة فيه" }),
  "٣ مرات — حصن المسلم 97 — مع تخريج المصادر المذكورة فيه",
);
assert.equal(
  adhkarCardCaption({ count: 100, reference: "رياض الصالحين 1451 — رواه مسلم" }),
  "١٠٠ مرات — رياض الصالحين 1451 — رواه مسلم",
);
// A count of one prints no number: the card gives the reference alone rather than inventing a count.
assert.equal(adhkarCardCaption({ count: 1, reference: "صحيح البخاري 843" }), "صحيح البخاري 843");
assert.equal(adhkarCardCaption({ count: null, reference: "صحيح البخاري 843" }), "صحيح البخاري 843");
assert.equal(adhkarCardCaption({ count: 3, reference: "" }), "٣ مرات");
// The caption is not the dhikr and is not passed to the dhikr guard, but it must still not read
// as a brief: no sentence about the video, no instruction to whoever makes it.
for (const caption of [
  adhkarCardCaption({ count: 3, reference: "حصن المسلم 97" }),
  adhkarCardCaption({ count: 1, reference: "صحيح البخاري 843" }),
]) {
  assert.ok(!caption.includes("الفيديو"), "caption must not mention the video: " + caption);
  assert.ok(!caption.includes("مع تجنب"), "caption must not instruct the producer: " + caption);
}

console.log("Adhkar card text guard passed.");

// Identity beats shape: a dhikr the site already publishes is the content even when it is long and
// carries no closing stop. «اللّهُمَّ إِنِّي أَسْأَلُكَ العَفْوَ وَالعافِيةَ...» is 342 characters of
// Hisn al-Muslim 84 and was refused as an unterminated sentence before this, which kept the only
// long evening dhikr in the corpus out of the video pool.
const LONG_CORPUS_DHIKR = String(
  CURATED_ADHKAR_SOURCES.find((source) => source.id === "curated-adhkar-wellbeing")
    ? resolveAdhkarEntry(CURATED_ADHKAR_SOURCES.find((source) => source.id === "curated-adhkar-wellbeing")!).text
    : "",
);
assert.ok(LONG_CORPUS_DHIKR.length > PARAGRAPH_LENGTH_FOR_TEST, "the wellbeing dhikr must be long enough to trip the length rule");
assert.equal(findAdhkarCardTextProblem(LONG_CORPUS_DHIKR), null, "a verbatim corpus dhikr is the content, whatever its punctuation");

// And a paragraph of the same length that is not a corpus dhikr is still refused, so the exemption
// cannot be reached by writing something long and stopping without a full stop.
const NOT_A_DHIKR = "ذكر مأثور يذكر العبد بربه في الصباح والمساء ويذكره بفضل الذكر وأثره في القلب واللسان ".repeat(4).trim();
assert.ok(NOT_A_DHIKR.length > PARAGRAPH_LENGTH_FOR_TEST);
assert.equal(findAdhkarCardTextProblem(NOT_A_DHIKR)?.code, "unterminated_sentence", "a long non-corpus text is still refused");
