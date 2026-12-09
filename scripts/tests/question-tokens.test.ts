import assert from "node:assert/strict";
import { questionTokens } from "../../src/features/spiritual-ai/services/relevance";

// The defect this guards: the tokenizer stripped a leading «ب» as a preposition and then
// dropped anything under three letters, so «بدر» became «در» and vanished. A question
// about بدر reached the retriever with no بدر in it and the companion refused as if the
// library held nothing.
const badr = questionTokens("ما قصة غزوة بدر الكبرى؟");
assert.ok(badr.includes("بدر"), "بدر survives as written");
assert.ok(!badr.includes("در"), "the stripped form never replaces the word the reader typed");
assert.ok(badr.includes("كبرى") && badr.includes("الكبرى"), "the definite form keeps both spellings");
assert.ok(badr.includes("غزوة"), "غزوة is still found through prefix stripping");

const badrLong = questionTokens("ما قصة غزوة بدر وما أهم دروسها؟");
assert.ok(badrLong.includes("بدر"), "بدر survives in the longer phrasing too");

// Prefix stripping still has to work, or «الغيبة» stops being found.
const ghiba = questionTokens("ما حكم الغيبة والنميمة في الإسلام؟");
assert.ok(ghiba.includes("غيبة"), "الغيبة is still found through its stripped form");
assert.ok(ghiba.includes("النميمة"), "النميمة stays available");
assert.ok(ghiba.includes("إسلام"), "الإسلام is still found through its stripped form");

// Short words from the question are kept as evidence, but particles are not evidence.
const uthman = questionTokens("من هو عثمان بن عفان؟");
assert.deepEqual(uthman, ["عثمان", "عفان"], "particles carry no subject; the name does");

// The definite form of a stopword is a stopword.
const sad = questionTokens("أشعر بالحزن والضيق هذه الأيام ولا أعرف ماذا أفعل");
assert.ok(!sad.includes("الأيام"), "«الأيام» is the definite form of the stopword «أيام»");
assert.ok(sad.includes("الحزن"), "الحزن stays, so the comfort case keeps its subject");
assert.ok(!sad.includes("ولا"), "conjunctions are not tokens");
