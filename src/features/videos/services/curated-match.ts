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
 * So a match needs three things: the phrase is present, the row's grade is sound, and the phrase sits in
 * the matn rather than in the chain of narrators or a passing mention. Anything else returns null, and
 * null means the entry stays refused and goes on the list for a human.
 *
 * The third condition was first written as a length cap, and that was wrong: a hadith's text includes its
 * isnad, so length separates short narrations from long ones, not the dhikr from a chapter. Measured, it
 * refused Bukhari 843 - the canonical post-prayer tasbih - at 672 characters, and both «بسم الله الذي لا
 * يضر» rows at 461 and 504. What actually distinguishes them is position: the phrase has to come after the
 * point where the narration attributes the words to the Prophet.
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

/** Where a narration stops reporting its chain and starts reporting what was said. */
const ATTRIBUTION_MARKERS = ["صلى الله عليه وسلم", "عن النبي", "عن رسول الله"] as const;

/**
 * The part of a hadith that reports the words, with the chain of narrators cut off in front of it.
 *
 * Everything before the last attribution marker is the isnad: "حدثنا فلان عن فلان عن أبي هريرة". The matn
 * begins where the narration turns to the Prophet. If no marker is found the whole text is returned, so a
 * hadith written without a chain is judged on all of it rather than silently refused.
 */
export function matnOf(text: string): string {
  const bare = normalizeArabic(text);
  let cut = -1;
  for (const marker of ATTRIBUTION_MARKERS) {
    const at = bare.lastIndexOf(normalizeArabic(marker));
    if (at > cut) cut = at;
  }
  if (cut === -1) return bare;
  const marker = ATTRIBUTION_MARKERS.map(normalizeArabic).find((candidate) => bare.slice(cut).startsWith(candidate)) ?? "";
  return bare.slice(cut + marker.length).trim();
}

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

  // The phrase has to be in the words that were said, not in the chain that reports them.
  const inMatn = sound.filter((candidate) => matnOf(candidate.textAr).includes(wanted));
  if (!inMatn.length) {
    return {
      ok: false,
      reasonAr: `الأحاديث التي تحتوي «${phrase}» تذكرها في السند أو عرضًا، لا في المتن.`,
      rejected: sound.length,
    };
  }

  const best = inMatn.reduce((a, b) => (normalizeArabic(a.textAr).length <= normalizeArabic(b.textAr).length ? a : b));
  return {
    ok: true,
    id: best.id,
    why: `حديث صحيح يذكر العبارة في المتن (${inMatn.length} مطابقة من أصل ${containing.length}).`,
  };
}
