/**
 * The automatic check that replaces a human reviewer, tested on the rules rather than on the network.
 *
 * The decision: nothing waits for his review. A film's text is verified against the stored source, and
 * an episode records which segments are quoted-and-verified and which are retelling with a declared
 * source. A segment resting on nothing refuses the episode - that is the gap a reviewer's silence used
 * to fill, and it is the one thing this gate will not let through.
 *
 * What the tests can hold here is the comparison rule and the segment verdict. The corpus lookup itself
 * is a query, and a query that cannot reach the database is not a fact about this code.
 */
import assert from "node:assert/strict";

import {
  corpusSearchKey,
  normaliseForMatch,
  summariseSegmentVerification,
} from "../../src/features/videos/services/source-verification";

// Two spellings of the same Arabic are the same words. If normalisation is too weak, correct films are
// refused; if it is too strong, wrong films pass. These are the differences that actually occur.
const withDiacritics = "إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ";
const withoutDiacritics = "انما الاعمال بالنيات";
assert.equal(
  normaliseForMatch(withDiacritics),
  normaliseForMatch(withoutDiacritics),
  "diacritics must not change the comparison",
);
assert.equal(
  normaliseForMatch("إنّما الأعمالُ بالنيّات"),
  normaliseForMatch("انما الاعمال بالنيات"),
  "and neither must the alef forms or the case endings",
);
assert.equal(
  normaliseForMatch("بِالنِّيَّاتِ."),
  normaliseForMatch("بالنيات"),
  "trailing punctuation is not part of the words",
);
assert.equal(
  normaliseForMatch("الأعـمال"), normaliseForMatch("الأعمال"),
  "tatweel is decoration, not a letter",
);
assert.notEqual(
  normaliseForMatch("إنما الأعمال بالنيات"),
  normaliseForMatch("إنما الأعمال بالنية"),
  "and a different word is still a different word - a loose match is the same as no match",
);

// The search key narrows the corpus; it never decides the match. It has to be long enough to use the
// trigram index and specific enough to be worth searching.
const key = corpusSearchKey("إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ وَإِنَّمَا لِكُلِّ امْرِئٍ مَا نَوَى");
assert.equal(key.split(" ").length, 5, "the key is the opening five words");
assert.ok(!/[\u064B-\u0652]/u.test(key), "and it is already normalised, or the index would never match it");

// The segment verdict, both directions: everything accounted for passes, anything resting on nothing
// refuses - and the refusal counts what it found rather than saying "invalid".
assert.deepEqual(
  summariseSegmentVerification([
    { kind: "quoted", verified: true, corpusId: "h1", ref: "صحيح البخاري 1" },
    { kind: "retelling", verified: false, sourceId: "quran:21:87" },
  ]),
  { ok: true, quoted: 1, retelling: 1 },
  "a quoted segment and a declared retelling account for the whole script",
);

const resting = summariseSegmentVerification([
  { kind: "quoted", verified: true, corpusId: "h1", ref: "صحيح البخاري 1" },
  { kind: "retelling", verified: false, sourceId: "" },
]);
assert.equal(resting.ok, false, "a retelling with no declared source refuses the episode");
assert.match(resting.reason ?? "", /1 of 2 segment\(s\) rest on nothing/);

const unverifiedQuote = summariseSegmentVerification([
  { kind: "quoted", verified: false, corpusId: "", ref: null } as never,
]);
assert.equal(unverifiedQuote.ok, false, "a quote that was not verified is not a quote");

console.log("source verification: the comparison is strict enough to refuse a different word, and a segment resting on nothing refuses the episode");
