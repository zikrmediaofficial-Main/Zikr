import assert from "node:assert/strict";
import {
  BASMALA_SKELETONS,
  arabicSkeleton,
  countLeadingBasmalaWords,
  stripLeadingBasmala,
} from "../../src/features/quran/utils/basmala";

// The Tanzil spelling, which is what the Uthmani text actually contains: alef wasla in two
// words and a superscript alef in the third.
const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";

// 2:1 with the Basmala prepended, the way an edition that prepends it writes it.
const ALIF_LAM_MEEM = "الٓمٓ";
const prepended = `${BASMALA} ${ALIF_LAM_MEEM}`;

// Rule: a first ayah loses a leading Basmala, and keeps its own words in order.
const stripped = stripLeadingBasmala(2, 1, prepended);
assert.equal(stripped.stripped, true, "a prepended Basmala must be removed");
assert.equal(
  stripped.arabic,
  ALIF_LAM_MEEM,
  "the ayah's own words must survive in order"
);
assert.equal(stripped.reason, undefined, "a removal carries no reason");

// Rule: the same ayah without a Basmala is untouched.
const clean = stripLeadingBasmala(2, 1, ALIF_LAM_MEEM);
assert.equal(clean.stripped, false);
assert.equal(clean.arabic, ALIF_LAM_MEEM);
assert.equal(clean.reason, "no-leading-basmala");

// Rule: Al-Fatiha keeps it, because there the Basmala is ayah 1.
const fatiha = stripLeadingBasmala(1, 1, BASMALA);
assert.equal(
  fatiha.stripped,
  false,
  "Al-Fatiha 1:1 is the Basmala and must not be emptied"
);
assert.equal(fatiha.arabic, BASMALA);
assert.equal(fatiha.reason, "fatiha");

// Rule: At-Tawbah has no Basmala, so nothing is removed from it.
const tawbah = "بَرَآءَةٌ مِّنَ ٱللَّهِ وَرَسُولِهِ";
const atTawbah = stripLeadingBasmala(9, 1, tawbah);
assert.equal(atTawbah.stripped, false);
assert.equal(atTawbah.arabic, tawbah);
assert.equal(atTawbah.reason, "at-tawbah");

// Rule: only the first ayah of a surah can carry one.
const third = stripLeadingBasmala(3, 2, `${BASMALA} ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ`);
assert.equal(third.stripped, false);
assert.equal(third.reason, "not-first-ayah");

// Rule: a verse that is nothing but the Basmala is never blanked; the reason names it instead.
const onlyBasmala = stripLeadingBasmala(2, 1, BASMALA);
assert.equal(
  onlyBasmala.stripped,
  false,
  "stripping must not produce an empty verse"
);
assert.equal(onlyBasmala.arabic, BASMALA);
assert.equal(onlyBasmala.reason, "would-empty-the-ayah");

// Rule: detection survives the spellings. Diacritics, alef wasla and superscript alef all differ
// between editions, and none of them may defeat the match.
const imlaai = "بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ";
const spelledDifferently = stripLeadingBasmala(4, 1, `${imlaai} يَٰٓأَيُّهَا ٱلنَّاسُ`);
assert.equal(
  spelledDifferently.stripped,
  true,
  "a bare-alef Basmala must still be recognised"
);
assert.equal(spelledDifferently.arabic, "يَٰٓأَيُّهَا ٱلنَّاسُ");

// Rule: surplus whitespace at either end or between words changes nothing.
const spaced = stripLeadingBasmala(
  2,
  1,
  `   ${BASMALA.replace(/ /gu, "   ")}   ${ALIF_LAM_MEEM}  `
);
assert.equal(spaced.stripped, true);
assert.equal(spaced.arabic, ALIF_LAM_MEEM);

// Rule: a near miss is not a match. One word short of the Basmala is not the Basmala.
const nearMiss = stripLeadingBasmala(2, 1, `بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ${ALIF_LAM_MEEM}`);
assert.equal(
  nearMiss.stripped,
  false,
  "three words of the Basmala must not be removed"
);
assert.equal(nearMiss.reason, "no-leading-basmala");

const wrongThird = stripLeadingBasmala(
  2,
  1,
  `بِسْمِ ٱللَّهِ ٱلرَّحِيمِ ٱلرَّحْمَٰنِ ${ALIF_LAM_MEEM}`
);
assert.equal(
  wrongThird.stripped,
  false,
  "the words must be in the Basmala's order"
);

// Rule: a transcript may spell the third word with a plain alef instead of a superscript one, and
// it is still the Basmala.
assert.equal(
  countLeadingBasmalaWords("بسم الله الرحمن الرحيم".split(" ")),
  4,
  "a transcript without the superscript alef is still the Basmala"
);

// Rule: the counter used on a transcript agrees with the stripper, and counts 4 or nothing.
assert.equal(
  countLeadingBasmalaWords(BASMALA.split(" ")),
  BASMALA_SKELETONS.length
);
assert.equal(
  countLeadingBasmalaWords([...BASMALA.split(" "), ALIF_LAM_MEEM]),
  4
);
assert.equal(countLeadingBasmalaWords(["بِسْمِ", "ٱللَّهِ"]), 0);
assert.equal(countLeadingBasmalaWords([]), 0);

// Rule: the skeleton is for comparison only, so it keeps the letters and drops the marks.
assert.equal(arabicSkeleton("اللَّهِ"), "الله");

// Rule: the superscript alef is a letter and is kept as one. Deleting it would make الكتاب and
// الكتب the same word, which is the one difference a comparison must never lose. This holds even
// though the two spellings count as one word either way.
assert.equal(arabicSkeleton("ٱلْكِتَٰبُ"), "الكتاب");
assert.equal(arabicSkeleton("ٱلْكُتُبُ"), "الكتب");
assert.notEqual(
  arabicSkeleton("ٱلْكِتَٰبُ"),
  arabicSkeleton("ٱلْكُتُبُ"),
  "the book and the books must not collapse into one skeleton"
);
assert.equal(arabicSkeleton("ٱلرَّحْمَٰنِ"), "الرحمان");

// Rule: after alef maqsura the alef is not written, so it is not added.
assert.equal(arabicSkeleton("مُوسَىٰ"), "موسى");

console.log("basmala strip: rules hold");
