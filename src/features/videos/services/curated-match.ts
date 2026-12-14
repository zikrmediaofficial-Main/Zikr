/**
 * Which corpus row a curated entry's dhikr belongs to.
 *
 * Two ways to get this wrong were tried against the production corpus tonight, and both are worth naming
 * because the next person will reach for them:
 * - Full-text search on the entry's brief returns nothing, because the brief is a description and the
 *   corpus is the dhikr itself.
 * - Full-text search on the dhikr's words matched only four of nine entries and ranked them low
 *   (0.014 to 0.314), so "take the best" would have assigned by luck.
 *
 * What does work is exact matching on the text with the diacritics stripped: every dhikr entry found
 * candidates (3 to 89 each). But the corpus has a hadith that mentions most dhikr more than once, so the
 * choice among candidates still needs a rule, and the rule has to be able to say no. Measured on the nine
 * adhkar entries, picking the shortest match chose a narration graded **ضعيف** for «أصبحنا وأصبح الملك لله».
 * A weak hadith narrated as a daily dhikr with a clean-looking source is worse than no video.
 *
 * So a match needs all three: the phrase is present in the row's text, the row's grade is sound, and the
 * row is short enough to be the dhikr rather than a chapter that quotes it. Anything else returns null,
 * and null means the entry stays refused and goes on the list for a human.
 */

const DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;
const ALEF_FORMS = /[\u0622\u0623\u0625\u0671]/g;

/** Strip the marks that make two copies of the same dhikr compare as different strings. */
export function normalizeArabic(text: string): string {
  return (text ?? "")
    .replace(DIACRITICS, "")
    .replace(ALEF_FORMS, "ا")
    .replace(/\u0649/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

/** A grade is sound when it says صحيح or حسن and does not say ضعيف. */
export function isSoundGrade(grade: string | null | undefined): boolean {
  const value = normalizeArabic(grade ?? "");
  if (!value) return false;
  if (value.includes("ضعيف")) return false;
  return value.includes("صحيح") || value.includes("حسن");
}

export type CuratedCandidate = { id: string; textAr: string; gradeAr?: string | null };

/** A dhikr is a sentence or two. A row four times this long is a chapter quoting it, not the dhikr. */
const MAX_DHIKR_LENGTH = 400;

export type CuratedMatch =
  | { ok: true; id: string; why: string }
  | { ok: false; reasonAr: string; rejected: number };

export function chooseCuratedMatch(phrase: string, candidates: readonly CuratedCandidate[]): CuratedMatch {
  const wanted = normalizeArabic(phrase);
  if (!wanted) return { ok: false, reasonAr: "لا توجد عبارة للبحث عنها.", rejected: 0 };

  const containing = candidates.filter((candidate) => normalizeArabic(candidate.textAr).includes(wanted));
  if (!containing.length) {
    return { ok: false, reasonAr: `لا يوجد حديث منشور يحتوي «${phrase}».`, rejected: candidates.length };
  }

  const sound = containing.filter((candidate) => isSoundGrade(candidate.gradeAr));
  if (!sound.length) {
    return {
      ok: false,
      reasonAr: `كل الأحاديث التي تحتوي «${phrase}» درجتها غير سليمة (ضعيف أو بلا درجة).`,
      rejected: containing.length,
    };
  }

  const short = sound.filter((candidate) => normalizeArabic(candidate.textAr).length <= MAX_DHIKR_LENGTH);
  if (!short.length) {
    return {
      ok: false,
      reasonAr: `أقرب الأحاديث التي تحتوي «${phrase}» فصل طويل يقتبس الذكر، وليس الذكر نفسه.`,
      rejected: sound.length,
    };
  }

  const best = short.reduce((a, b) => (normalizeArabic(a.textAr).length <= normalizeArabic(b.textAr).length ? a : b));
  return {
    ok: true,
    id: best.id,
    why: `أقصر حديث صحيح يحتوي العبارة (${normalizeArabic(best.textAr).length} حرفًا من أصل ${containing.length} مطابقة).`,
  };
}
