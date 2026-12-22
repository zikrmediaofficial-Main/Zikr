/**
 * Which numbering the page is using, said out loud.
 *
 * Our `hadiths.hadith_number` for صحيح مسلم is the continuous enumeration of the edition the corpus
 * was imported from (1..7563, one item per narration). sunnah.com displays a different numbering
 * (1..3033 with lettered variants). Both are published numberings; neither is wrong. What was wrong
 * was showing one of them with no scheme named, so a reader who checked the number on sunnah.com
 * landed on a different hadith. Naming the scheme is what fixes that, and naming it needs no second
 * number.
 *
 * The page briefly printed sunnah's number beside ours, read from `sunnah-numbers.json`. That mapping
 * came out on 22 December 2026: a twenty-page sample spread across the stored range found two rows
 * whose sunnah number resolved to a different hadith - muslim 348 to 135b (a faith hadith, ours is
 * purification) and muslim 563 to 237d - with the rest agreeing on runs of 93 to 685 characters. Two
 * in twenty on a 7,202-entry file is a citation that is wrong roughly one time in ten, which is worse
 * than no citation at all: it replaces "unnamed scheme" with "confidently wrong number".
 *
 * So the label stays and the mapping does not. If it is rebuilt, it needs to be checked against the
 * hadith text rather than derived and sampled: the two failures looked shifted, not random, so the
 * same derivation will reproduce the same drift.
 */
export type NumberingLocale = "ar" | "en";

/**
 * The label: the number, and the scheme it is written in.
 *
 * `book` is kept in the signature so the call sites do not change if a per-collection scheme is ever
 * needed; today every collection names its own numbering the same way.
 */
export function numberingLabel(_book: string, storedNumber: string, locale: NumberingLocale = "ar"): string {
  return locale === "en" ? `Continuous numbering ${storedNumber}` : `ترقيم متصل ${storedNumber}`;
}

/** Shown once per page, under the body. */
export const NUMBERING_NOTE =
  "هذا هو الترقيم المتصل الذي تستخدمه نسختنا من هذا الكتاب. موقع sunnah.com يعرض ترقيمًا مختلفًا، وهو الترقيم الذي يُستشهد به عادةً.";

export const NUMBERING_NOTE_EN =
  "This is the continuous numbering this edition uses. sunnah.com displays a different numbering, which is what is usually cited for Sahih Muslim.";

/** The note for the page's locale. One place to change it, in either language. */
export function numberingNote(locale: NumberingLocale = "ar"): string {
  return locale === "en" ? NUMBERING_NOTE_EN : NUMBERING_NOTE;
}
