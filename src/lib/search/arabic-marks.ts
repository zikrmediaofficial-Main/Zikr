/**
 * The combining marks Arabic text carries, in one place.
 *
 * Two ranges were in use across the repo, and the shorter one lost the Quranic block:
 * with 064B-0652 alone, «مَرۡيَمَ» keeps its sukun (U+06E1) and can never equal «مريم»,
 * so a diacritised surah name failed to resolve and the verse reference pointed at
 * nothing. This is the range the search index uses, plus the end-of-ayah sign and the
 * Extended-A marks the Uthmani text uses.
 */
export const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u0640\u06D6-\u06ED\u06DD\u08D3-\u08FF]/gu;

/** Strip every combining mark, keeping the letters underneath. */
export function stripArabicMarks(value: string): string {
  return String(value ?? '').replace(ARABIC_MARKS, '');
}
