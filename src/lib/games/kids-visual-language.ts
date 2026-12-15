/**
 * One visual and control language for the kids games.
 *
 * The games each grew their own look: five rotating "clay" palettes, five stage themes,
 * flasks in one game and stars in another, and tap targets of whatever size the markup
 * happened to produce. This file is the single place those decisions live, so the
 * reference game can be judged as a product and the other twelve can adopt the same
 * language instead of inventing a thirteenth.
 *
 * Nothing here renders. It is the vocabulary: surfaces, radii, motion, and the tap
 * target floor that a child's finger needs.
 */

export const kidsInk = "#07171f";
export const kidsSurface = "rgba(255,255,255,0.045)";
export const kidsSurfaceStrong = "rgba(255,255,255,0.075)";
export const kidsLine = "rgba(255,255,255,0.10)";
export const kidsCream = "#f6efdd";
export const kidsGold = "#f3c969";
export const kidsEmerald = "#5fd1a6";
export const kidsRose = "#f28d9b";

export const kidsRadius = {
  card: "1.75rem",
  tile: "1.25rem",
  pill: "999px",
} as const;

export const kidsMotion = {
  /** A finger press has to answer immediately or the child presses again. */
  press: "120ms",
  /** Correct and incorrect states, long enough to be seen, short enough not to stall. */
  verdict: "320ms",
  /** The letter itself arriving. */
  reveal: "420ms",
  easing: "cubic-bezier(0.22, 0.61, 0.36, 1)",
} as const;

/** Apple's floor is 44px and a child aims worse than an adult; 64 is the honest number. */
export const KIDS_TAP_MIN_PX = 64;
export const KIDS_TAP_GAP_PX = 12;

/**
 * How a letter's distinguishing mark is drawn.
 *
 * The catalogue says in words which mark separates a letter from its neighbours
 * ("نقطة تحت السطر", "ثلاث نقاط فوق"). A child who cannot yet read the sentence still has
 * to see the difference, so the mark is drawn: this is the structured form of the same
 * fact, and it is what the plate renders.
 */
export type LetterCue = { dots: 0 | 1 | 2 | 3; where: "above" | "below" | "inside" | "none" };

export const LETTER_CUE: Record<string, LetterCue> = {
  "ا": { dots: 0, where: "none" },
  "ب": { dots: 1, where: "below" },
  "ت": { dots: 2, where: "above" },
  "ث": { dots: 3, where: "above" },
  "ج": { dots: 1, where: "inside" },
  "ح": { dots: 0, where: "none" },
  "خ": { dots: 1, where: "above" },
  "د": { dots: 0, where: "none" },
  "ذ": { dots: 1, where: "above" },
  "ر": { dots: 0, where: "none" },
  "ز": { dots: 1, where: "above" },
  "س": { dots: 0, where: "none" },
  "ش": { dots: 3, where: "above" },
  "ص": { dots: 0, where: "none" },
  "ض": { dots: 1, where: "above" },
  "ط": { dots: 0, where: "none" },
  "ظ": { dots: 1, where: "above" },
  "ع": { dots: 0, where: "none" },
  "غ": { dots: 1, where: "above" },
  "ف": { dots: 1, where: "above" },
  "ق": { dots: 2, where: "above" },
  "ك": { dots: 0, where: "none" },
  "ل": { dots: 0, where: "none" },
  "م": { dots: 0, where: "none" },
  "ن": { dots: 1, where: "inside" },
  "ه": { dots: 0, where: "none" },
  "و": { dots: 0, where: "none" },
  "ي": { dots: 2, where: "below" },
};

export function letterCue(letter: string): LetterCue {
  return LETTER_CUE[letter] ?? { dots: 0, where: "none" };
}
