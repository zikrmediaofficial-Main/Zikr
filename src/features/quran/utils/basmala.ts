/**
 * The Basmala at the head of a surah's first ayah.
 *
 * Some Quran text editions prepend the Basmala to the first ayah of every surah, and some
 * recordings recite it before that ayah. When the two disagree, a word-by-word comparison of
 * text against recitation reports four words present on one side and missing from the other, and
 * that reads as a defect in the recitation when nothing is wrong with it.
 *
 * Matching has to survive the way the Basmala is actually written: alef wasla or bare alef, a
 * superscript alef or a spelled one, and any ordering of the harakat. So the comparison runs on a
 * skeleton, with combining marks and tatweel removed and the alef forms folded to one.
 *
 * The superscript alef (U+0670) is a letter, not a mark: it is the long a in الرحمن and in
 * الكتاب. Deleting it turns الكتاب into الكتب, which is a different word, so it is mapped to a
 * real alef instead. The exception is after alef maqsura, where modern orthography writes no
 * alef at all: موسى stays موسى and does not become موسيا. Counting words would not notice either
 * way, because no token in the mushaf is only a superscript alef; matching words notices on 2,701
 * of them.
 *
 * This is deliberately not src/lib/search/arabic-normalization.ts. That one folds for search and
 * carries a warning against using its value for rendered text; this one exists only to recognise
 * four words and never produces text that is shown to a reader.
 */

/**
 * The Basmala's four words, marks removed and alef folded, with every spelling that counts.
 * The third word accepts both spellings because a transcript may write الرحمن where the mushaf
 * writes it with a superscript alef.
 */
export const BASMALA_SKELETONS: readonly (readonly string[])[] = [
  ["بسم"],
  ["الله"],
  ["الرحمان", "الرحمن"],
  ["الرحيم"],
];

/** Combining marks, Quranic annotation marks, tatweel. The superscript alef is not here. */
const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u065F\u06D6-\u06ED\u0640]/gu;

/** The superscript alef, and the alef maqsura it may sit on. */
const SUPERSCRIPT_ALEF = /\u0670/gu;
const ALEF_MAQSURA_WITH_SUPERSCRIPT = /\u0649\u0670/gu;

/** آ أ إ ٱ fold to ا. */
const ALEF_FORMS = /[\u0622\u0623\u0625\u0671]/gu;

/** One word with its marks removed and its alef forms folded, for comparison only. */
export function arabicSkeleton(token: string): string {
  return token
    .replace(ALEF_MAQSURA_WITH_SUPERSCRIPT, "\u0649")
    .replace(SUPERSCRIPT_ALEF, "ا")
    .replace(ARABIC_MARKS, "")
    .replace(ALEF_FORMS, "ا");
}

/**
 * How many words at the start of `tokens` are the Basmala: 4, or 0.
 *
 * Both sides of a comparison need this. Text that carries the Basmala has to have it removed
 * before the words are matched; a recitation that opens with the Basmala has to have those four
 * words accounted for before they are counted as insertions.
 */
export function countLeadingBasmalaWords(tokens: readonly string[]): number {
  if (tokens.length < BASMALA_SKELETONS.length) return 0;
  const matches = BASMALA_SKELETONS.every((accepted, index) =>
    accepted.includes(arabicSkeleton(tokens[index]))
  );
  return matches ? BASMALA_SKELETONS.length : 0;
}

export type BasmalaStripReason =
  | "not-first-ayah"
  | "fatiha"
  | "at-tawbah"
  | "no-leading-basmala"
  | "would-empty-the-ayah";

export type BasmalaStrip = {
  /** The text without a leading Basmala, or the input unchanged. */
  arabic: string;
  /** True only when a Basmala was actually removed. */
  stripped: boolean;
  /** Why nothing was removed, when nothing was. */
  reason?: BasmalaStripReason;
};

/**
 * Remove a leading Basmala from a first ayah whose recitation does not carry one.
 *
 * Three cases are left alone on purpose, because in each the Basmala is not an extra:
 * Al-Fatiha, where the Basmala is ayah 1; At-Tawbah, which has none; and every ayah other than
 * the first. A first ayah that is nothing but the Basmala is also left alone: blanking a verse
 * would turn a text defect into a missing verse, and the reason says so instead.
 */
export function stripLeadingBasmala(
  surah: number,
  ayah: number,
  arabic: string
): BasmalaStrip {
  if (ayah !== 1) return { arabic, stripped: false, reason: "not-first-ayah" };
  if (surah === 1) return { arabic, stripped: false, reason: "fatiha" };
  if (surah === 9) return { arabic, stripped: false, reason: "at-tawbah" };

  const tokens = arabic.trim().split(/\s+/u).filter(Boolean);
  const leading = countLeadingBasmalaWords(tokens);
  if (leading === 0)
    return { arabic, stripped: false, reason: "no-leading-basmala" };
  if (tokens.length === leading) {
    return { arabic, stripped: false, reason: "would-empty-the-ayah" };
  }
  return { arabic: tokens.slice(leading).join(" "), stripped: true };
}
