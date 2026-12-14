/**
 * Types for quran-tokenise.mjs beside it, the one word-counting rule for Quran text.
 *
 * The rule is kept as the shared .mjs file rather than transcribed into TypeScript, because the
 * recitation gate and the video pipeline have to count words the same way and two copies of a
 * counting rule is how they stop agreeing.
 */

/** Diacritics, marks and tatweel removed, alef forms folded, non-letters dropped. */
export function normalise(text: string): string;

/** The words of an ayah in order, mark-only tokens gone and a muqata'at opening joined. */
export function tokenise(text: string): string[];
