import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const retriever = readFileSync("src/features/spiritual-ai/services/retriever.ts", "utf8");

assert.match(
  retriever,
  /authority: SpiritualSource\["authority"\] = kind === "quran" \|\| kind === "hadith" \? "primary" : "site"/,
  "Quran verses and hadith retain primary-source classification by default",
);
assert.match(
  retriever,
  /contentKeys,\s*urlBuilder\?\.\(row\),\s*authority/,
  "queryRows must propagate the selected source authority",
);
assert.match(
  retriever,
  /quran_tafsir: \{ kind: 'quran', label: 'تفسير قرآني متاح في ZIKR'[\s\S]*?authority: 'site' \}/,
  "tafsir must be classified as scholarly commentary rather than primary Quran text",
);

// The prophet-sections ilike lookup went with the rest of the ilike paths: every library table is
// read through public.search_library, which is where a section's published parent is enforced.
assert.match(retriever, /searchLibrary\(question\)/, "every library source is read through the ranked search");
assert.doesNotMatch(retriever, /\/rest\/v1\/prophet_sections\?/, "prophet sections are not read by an ilike lookup");


// The regression list from the companion build, as shape rules rather than per-kind patches.
assert.doesNotMatch(
  retriever,
  /retrieveFallbackQuran/,
  "no path may run because another path found nothing: a missing source means a refusal",
);
assert.doesNotMatch(
  retriever,
  /BIOGRAPHY_KINDS/,
  "one subject gate for every kind, not a rule per source kind",
);
assert.match(
  retriever,
  /function subjectMatch\(source: SpiritualSource, tokens: string\[\], weights: LexemeWeight\[\]\): boolean/,
  "the subject gate must take the question's own content words",
);
assert.match(
  retriever,
  /\.filter\(source => source\.curated \|\| subjectMatch\(source, tokens, weights\)\)/,
  "every retrieved source passes the same subject gate",
);
assert.match(
  retriever,
  /retrieveLibrary\(question\)/,
  "retrieval asks the library with the question as written, not one derived term",
);
// The hadith path used to take one hand-picked word from the question and order the result by
// hadith_number, which is how a purification hadith arrived under a biography question. Hadiths
// now rank with every other table.
assert.doesNotMatch(retriever, /searchHadith\(/, "hadiths are ranked by the library, not by a single-word lookup");
assert.match(retriever, /hadiths: \{ kind: 'hadith'/, "the hadith table is part of the ranked library map");

const comfort = readFileSync("src/features/spiritual-ai/services/comfort.ts", "utf8");
assert.match(
  comfort,
  /words\.has\(k\)/,
  "comfort keywords match whole words: «أهم دروسها» must not carry the «هم» sadness state",
);
assert.doesNotMatch(
  comfort,
  /normalized\.includes\(keyword/,
  "a substring match on the raw question is how a battle question arrived with verses about grief",
);

// --- Pins: four behaviours that each took a debugging round. They are asserted as shape
// rules, the same way the rest of this file pins behaviour, so a later edit cannot quietly
// undo one while every other test stays green.

// 1. The ayah resolver reads a reference by surah and ayah number, in either digit set, and a
// reference the Quran does not hold resolves to nothing rather than to the nearest verse.
const verseReferences = readFileSync("src/features/spiritual-ai/services/verse-references.ts", "utf8");
assert.ok(verseReferences.includes("const MAX_VERSES = 3;"), "an answer never shows more than three verse cards");
assert.ok(
  verseReferences.includes("\\u0660-\\u0669"),
  "Arabic-Indic digits in a reference are folded before the reference is read",
);
assert.ok(
  verseReferences.includes("sort((a, b) => b.length - a.length)"),
  "the longest surah name wins, so «آل عمران» is not read as a shorter name inside it",
);
assert.ok(
  verseReferences.includes("if (surah < 1 || surah > 114 || ayah < 1 || ayah > 286) return;"),
  "a reference outside the Mushaf is dropped, never clamped to a real verse",
);
assert.ok(
  verseReferences.includes("for (const segment of segments) {"),
  "a bare «الناس 3» in prose is not a reference: the name form is only read inside parentheses or after a dash",
);
assert.ok(
  verseReferences.includes("Boolean(item.row)"),
  "a reference the Quran does not hold resolves to nothing, so the card block stays empty instead of showing a neighbour",
);
assert.ok(
  verseReferences.includes("surah_id=eq.${reference.surah}&ayah_number=eq.${reference.ayah}&limit=1"),
  "the verse is read by its own numbers, not by a text search that could return another verse",
);

// 2. «الدليل» follows the answer's own order, and shows nothing the answer did not use.
const spiritualActions = readFileSync("src/app/(ar)/spiritual-ai/actions.ts", "utf8");
assert.ok(
  spiritualActions.includes("return ranked.sort((a, b) => a.at - b.at).map(entry => entry.item);"),
  "«الدليل» follows the order the answer names its evidence in, not the retrieval score",
);
assert.ok(
  spiritualActions.includes("at: Number.MAX_SAFE_INTEGER"),
  "the site method note is listed last: it is a statement of policy, not the first piece of evidence",
);
assert.ok(
  spiritualActions.includes("if (!text) return [];"),
  "a refusal shows no evidence, because nothing the answer did not use may sit under it",
);
assert.ok(
  spiritualActions.includes("retrieved.filter(verse => !named.has(verse.reference))].slice(0, 3)"),
  "the verse cards are the resolved verses plus the retrieved ones, without duplicates, capped at three",
);

// 3. بدر, أحد and عثمان name a subject, so they are never treated as topic vocabulary.
const genericTokens = retriever.match(/const GENERIC_TOPIC_TOKENS = new Set\(\[([\s\S]*?)\]\);/)?.[1] ?? "";
assert.ok(genericTokens.length > 0, "the generic topic vocabulary list must exist for the subject gate to read");
for (const subject of ["بدر", "أحد", "عثمان"]) {
  assert.ok(
    !genericTokens.includes(`'${subject}'`),
    `«${subject}» names a subject, so it must not be counted as topic vocabulary: a question about it has to reach the record itself`,
  );
}
assert.ok(
  retriever.includes("const distinctive = tokens.filter(token => !GENERIC_TOPIC_TOKENS.has(token));"),
  "the subject gate separates the question's distinctive words from its topic words",
);
assert.ok(
  retriever.includes("if (distinctive.length === 0) return covers(tokens) === tokens.length;"),
  "a topic-only question needs every one of its words, which is why a story that merely says «المصحف» no longer answers a question about manners of recitation",
);
assert.ok(
  retriever.includes("if (weights.length > 0) return carriesSubjectOfQuestion(source, tokens, weights);"),
  "when the library has statistics, they decide whether a row is on the question's subject",
);
assert.ok(
  retriever.includes("return covers(distinctive) >= 1;"),
  "without them, one distinctive word is the test: a second required word refused a source that was exactly on subject",
);

// 4. The Quran path is wired: the companion asks it with the question as written, on every
// content word, against the canonical corpus.
assert.ok(
  retriever.includes("async function retrieveQuranByQuestion(question: string): Promise<SpiritualSource[]> {"),
  "the Quran path is a real function, not a comment about one",
);
assert.ok(
  retriever.includes("retrieveQuranByQuestion(question).catch("),
  "the companion actually asks the Quran path, and a failure there cannot take the answer down with it",
);
assert.ok(
  retriever.includes("const terms = questionTokens(question).slice(0, 5);"),
  "the Quran path searches every content word of the question, not one derived term",
);
assert.ok(
  retriever.includes("/rest/v1/quran_ayahs?select=surah_id,ayah_number,text_ar,text_uthmani&searchable_normalized=fts."),
  "the Quran path reads the canonical quran_ayahs table on its normalized search column",
);

console.log("Spiritual AI source authority, evidence order and Quran wiring contracts passed.");
