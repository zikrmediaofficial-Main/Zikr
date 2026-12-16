import assert from "node:assert/strict";
import { ADHKAR_EDITORIAL_BRIEFS } from "../../src/features/videos/data/adhkar-editorial-briefs";
import { CURATED_ADHKAR_SOURCES } from "../../src/features/videos/data/curated-content";
import {
  adhkarShingleOverlap,
  assertNotEditorialAdhkarSource,
  dropEditorialAdhkarSources,
  editorialAdhkarTopicIdFor,
  normalizeAdhkarComparableText,
} from "../../src/features/videos/services/adhkar-source-eligibility";

/**
 * The card on W5JzlXoFCns (published 2026-12-16T00:13:04Z) carried the paragraph below, cut
 * mid-sentence at «…غير». It was not drawn from the curated list - that list excludes the topics
 * on purpose - it was drawn from a database row. So the refusal is by data, not by phrasing, and
 * the test that matters is the row that shipped.
 */
const SHIPPED_TOPIC_ID = "brief/curated-adhkar-dhikr-without-exaggeration";
const shippedTopic = ADHKAR_EDITORIAL_BRIEFS.find((topic) => topic.id === SHIPPED_TOPIC_ID);
assert.ok(shippedTopic, "the topic that shipped must still be in ADHKAR_EDITORIAL_BRIEFS");

// The row that shipped: a database id, not the curated id, and the paragraph as its text.
assert.equal(
  editorialAdhkarTopicIdFor({ id: "5f3d2a1c-0b7e-4c2d-9a10-7e6d5c4b3a29", text: shippedTopic.text }, ADHKAR_EDITORIAL_BRIEFS),
  SHIPPED_TOPIC_ID,
);
assert.throws(
  () => assertNotEditorialAdhkarSource({ id: "row-1", text: shippedTopic.text }, ADHKAR_EDITORIAL_BRIEFS, "adhkar:16:2"),
  /editorial adhkar topic \(brief\/curated-adhkar-dhikr-without-exaggeration\)/,
);

// Every one of the six is refused by id alone, whatever its text says.
for (const topic of ADHKAR_EDITORIAL_BRIEFS) {
  assert.equal(editorialAdhkarTopicIdFor({ id: topic.id, text: "" }, ADHKAR_EDITORIAL_BRIEFS), topic.id);
  assert.throws(() => assertNotEditorialAdhkarSource({ id: topic.id }, ADHKAR_EDITORIAL_BRIEFS, "seed"), /editorial adhkar topic/);
  assert.throws(() => assertNotEditorialAdhkarSource({ text: topic.text }, ADHKAR_EDITORIAL_BRIEFS, "seed"), /editorial adhkar topic/);
}

// The same paragraph stored with different marks and spacing is the same paragraph.
const reformatted = shippedTopic.text.replace(/،/gu, " , ").replace(/ /gu, "   ") + "  ";
assert.equal(editorialAdhkarTopicIdFor({ text: reformatted }, ADHKAR_EDITORIAL_BRIEFS), SHIPPED_TOPIC_ID);

// A copy trimmed on the way into the table is still caught: the card that shipped shows the cut.
const cutOnTheCard = shippedTopic.text.slice(0, shippedTopic.text.indexOf("غير منسوب") + 3);
assert.ok(cutOnTheCard.length > 40);
assert.equal(editorialAdhkarTopicIdFor({ text: cutOnTheCard }, ADHKAR_EDITORIAL_BRIEFS), SHIPPED_TOPIC_ID);

// The card exactly as it was drawn on W5JzlXoFCns, read off the image: it opens mid-paragraph,
// has a word inserted, and stops mid-sentence. Equality and containment both call this innocent,
// which is why the overlap test exists - it is the only one of the three that refuses it.
const shippedCard = "شيء آخر. كل بطاقة في ذكر يجب أن تذكر المصدر أو أن تصف نفسها صراحة بأنها دعاء عام غير";
assert.ok(adhkarShingleOverlap(shippedCard, shippedTopic.text) >= 0.5);
assert.equal(editorialAdhkarTopicIdFor({ text: shippedCard }, ADHKAR_EDITORIAL_BRIEFS), SHIPPED_TOPIC_ID);
assert.throws(() => assertNotEditorialAdhkarSource({ text: shippedCard }, ADHKAR_EDITORIAL_BRIEFS, "render"), /editorial adhkar topic/);

// The other card that shipped, from J6NJbY5Svzg, and its full entry.
const j6Card = "فيديو تجميعي يشرح فكرة ورد الصباح والمساء ويقسمه إلى وحدات: التوحيد، الاستعاذة، التسبيح، والاستغفار.";
assert.equal(editorialAdhkarTopicIdFor({ text: j6Card }, ADHKAR_EDITORIAL_BRIEFS), "brief/curated-adhkar-morning-evening");

// And the separation holds the other way: no renderable dhikr is read as a brief.
//
// The raw overlap is not the test here, and `curated-adhkar-two-light-words` is why: its dhikr is
// the phrase the brief about it opens with, so every four-word run of a six-word dhikr sits inside
// the brief. The refusal is the decision function, which does not run the overlap test on a text
// that short - a short candidate is compared by equality and containment only.
for (const source of CURATED_ADHKAR_SOURCES) {
  assert.equal(
    editorialAdhkarTopicIdFor({ id: source.id, text: source.text }, ADHKAR_EDITORIAL_BRIEFS),
    null,
    "renderable source " + source.id + " must not be read as an editorial brief",
  );
  assert.doesNotThrow(() => assertNotEditorialAdhkarSource({ id: source.id, text: source.text }, ADHKAR_EDITORIAL_BRIEFS, "pool"));
}

// A real dhikr is not a topic, and a short phrase is never matched by containment.
assert.equal(editorialAdhkarTopicIdFor({ text: "سبحان الله وبحمده، سبحان الله العظيم" }, ADHKAR_EDITORIAL_BRIEFS), null);
for (const source of CURATED_ADHKAR_SOURCES) {
  assert.equal(
    editorialAdhkarTopicIdFor({ id: source.id, text: source.text }, ADHKAR_EDITORIAL_BRIEFS),
    null,
    "renderable adhkar source " + source.id + " must not be read as an editorial topic",
  );
}

// The pool keeps the dhikr and drops the article, naming what it dropped.
const dhikrRow = { id: "row-dhikr", text: "بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم." };
const kept = dropEditorialAdhkarSources(
  [dhikrRow, { id: "row-brief", text: shippedTopic.text }, { id: "row-topic-id", text: "" }],
  ADHKAR_EDITORIAL_BRIEFS.map((topic) => ({ id: topic.id, text: topic.text })).slice(0, 1),
  "pool",
);
assert.equal(kept.length, 3, "a topic list of one entry only drops that one");

const allKept = dropEditorialAdhkarSources([dhikrRow, { id: SHIPPED_TOPIC_ID, text: "" }], ADHKAR_EDITORIAL_BRIEFS, "pool");
assert.deepEqual(allKept, [dhikrRow]);

// Normalisation is only a comparison: it strips marks, not letters.
assert.equal(normalizeAdhkarComparableText("  سبحان  اللهِ  "), normalizeAdhkarComparableText("سبحان الله"));
assert.notEqual(normalizeAdhkarComparableText("سبحان"), normalizeAdhkarComparableText("بحمد"));
