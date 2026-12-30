import assert from "node:assert/strict";
import {
  assertCompletableSourceText,
  refuseEmptyResolvedSource,
} from "../../src/features/videos/services/source-locked-text";
import type { ResolveReaders } from "../../src/features/videos/services/curated-source-resolution";
import { narratableCuratedSources } from "../jobs/template-video-automation";

// A source-locked film is its source, or it is not a film.
//
// Two published failures, and each gets a red proof here:
//
//   JuOV5ssu4KA (request 2854ce9b, adhkar, published 2026-12-19): content.textAr was the empty string
//   and the narration fell back to the request's own description - the template's boilerplate.
//   Request 293dd491 (2026-12-17): a curated entry resolved through a reference that carried no body,
//   and the pool took it.
//
// The first assertion is the one that would have stopped the published film: an empty textAr on a
// source-locked row is refused even when other fields, and the description, hold words.

// RED: the 17 December shape. Empty textAr, a description in the same document, and words in a
// fallback field. Every one of those was enough to get the film made and published.
assert.throws(
  () =>
    assertCompletableSourceText(
      "adhkar",
      {
        type: "adhkar",
        textAr: "",
        text: "",
        description: "فيديو آلي لذكر مأثور مع المصدر والدرجة المسجلة في مكتبة ذِكر.",
      },
      "2854ce9b",
    ),
  /empty textAr/,
  "an empty textAr on an adhkar row must not complete, whatever else the document says",
);

// RED: whitespace is not a body either. A row written with a space would draw nothing.
assert.throws(
  () => assertCompletableSourceText("hadith", { textAr: "   " }, "spaces"),
  /empty textAr/,
  "a whitespace-only textAr is an empty one",
);

// RED: no body at all, and no textAr field either. Nothing to draw and nothing to narrate.
assert.throws(
  () => assertCompletableSourceText("quran", { type: "quran" }, "no-body"),
  /carries no body at all/,
  "a source-locked row with no body anywhere is refused",
);

// GREEN: a normal row.
assertCompletableSourceText("adhkar", { textAr: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ" }, "ok");

// GREEN: a row written before textAr was the convention, carrying its body in `text`. The field is
// absent, not empty, and that shape is not the one that failed.
assertCompletableSourceText("hadith", { text: "إنما الأعمال بالنيات" }, "legacy");

// GREEN: a category whose film is not the source itself. The guard has no opinion about it.
assertCompletableSourceText("story", { textAr: "" }, "story");
assertCompletableSourceText("other", {}, "other");

// The pool guard itself, in isolation: a resolution with no words is a refusal with a name.
assert.deepEqual(
  refuseEmptyResolvedSource("", "curated-adhkar-subhanallah-100"),
  {
    id: "curated-adhkar-subhanallah-100",
    reasonAr:
      "الصف «curated-adhkar-subhanallah-100» يُحل إلى نص فارغ: المصدر الذي يشير إليه لم يُرجع كلمات، " +
      "فلا يصلح مرشحًا لفيلم. أصلح المرجع أو اكتب النص في الصف نفسه.",
  },
  "an empty resolution is refused by name",
);
assert.equal(refuseEmptyResolvedSource("سُبْحَانَ اللَّهِ", "x"), null, "a resolved text passes");

// THE POOL, through the real function, with readers standing in for the corpus.
//
// RED: a curated entry whose reference resolves to a sentence about the video. This is the branch the
// inline assert never covered, and it is how a brief could reach the pick.
const briefReaders: ResolveReaders = {
  corpus: async () => ({
    // The marker the card-text predicate actually reads is the word «فيديو»: the first version of
    // this fixture said «مقطع توعوي» and passed the predicate, so it proved nothing about a brief
    // reaching the pool. It is the production sentence's own word now.
    text: "مقطع توعوي يشرح للمستخدم أن الذكر الثابت شيء، والعبارات المنثورة شيء آخر. الفيديو يعرض الذكر ثم يشرحه.",
    sourceLabel: null,
    sourceUrl: null,
    rowId: "morning:brief",
  }),
  hadith: async () => null,
  quran: async () => null,
  quranRange: async () => null,
  dua: async () => null,
};
const briefPool = await narratableCuratedSources("adhkar", briefReaders);
assert.ok(
  !briefPool.usable.some((entry) => entry.id === "curated-adhkar-subhanallah-100"),
  "a pointer entry that resolves to a brief must not enter the pool",
);
assert.ok(
  briefPool.refused.some((entry) => entry.id === "curated-adhkar-subhanallah-100"),
  "and it must be refused by name, so the log says which entry it was",
);

// GREEN: the same entry with the dhikr it actually points at. The guard refuses briefs, not pointers.
const dhikrReaders: ResolveReaders = {
  ...briefReaders,
  corpus: async () => ({
    text: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ",
    sourceLabel: "رياض الصالحين ١٤٥١",
    sourceUrl: null,
    rowId: "morning:subhanallah",
  }),
};
const dhikrPool = await narratableCuratedSources("adhkar", dhikrReaders);
const resolvedEntry = dhikrPool.usable.find((entry) => entry.id === "curated-adhkar-subhanallah-100");
assert.ok(resolvedEntry, "a pointer entry that resolves to the dhikr is usable");
assert.equal(
  resolvedEntry?.text,
  "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ",
  "and the pool carries the RESOLVED text, never the entry's empty stored field",
);

console.log("source-locked text: guards hold, briefs refused, pointers still usable");
