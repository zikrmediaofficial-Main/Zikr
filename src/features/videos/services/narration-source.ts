/**
 * Whether a text is content to narrate or a note about the video.
 *
 * Eleven published adhkar videos narrate a production brief instead of a dhikr. The briefs live in
 * src/features/videos/data/curated-content.ts, whose `text` field describes what the video should
 * contain ("فيديو تجميعي يشرح فكرة ورد الصباح والمساء..."), and the worker speaks that field. The social
 * captions were correct, which is why nobody noticed from the channel feed.
 *
 * This is the crude check that would have caught it, and crude is right for this class: a short list of
 * phrases that only appear when someone is describing a video. It is deliberately not a classifier -
 * a classifier would be another thing to trust, and this list can be read and argued with.
 *
 * The structural fix is separate and still needed: curated entries should carry the script they narrate
 * and the brief that is for us, so a brief has nowhere to sit. This guard is what protects the rows that
 * already exist in the wrong shape, and any future entry written the old way.
 */

/** Phrases that describe a video rather than say the thing the video is about. */
export const PRODUCTION_BRIEF_TELLS = [
  "فيديو تجميعي",
  "فيديو آلي",
  "مقطع توعوي",
  "مقطع صوتي",
  "يمكن تقديمه في فيديو",
  "يمكن تحويل",
  "مادة قصيرة",
  "تذكير صوتي",
  "يشرح للمستخدم",
  "تعرض سورة",
  "تقدم سورة",
  "تعرض قصة",
  "تروي سورة",
  "واجهة الأذكار",
] as const;

export type BriefVerdict = { brief: false } | { brief: true; tell: string; reasonAr: string };

/**
 * A text is refused when it contains one of the tells. The returned reason is written in Arabic because
 * it is shown on the row: whoever opens that video needs to read why it was stopped, not decode a code.
 */
export function checkNarrationText(text: string): BriefVerdict {
  const value = (text ?? "").trim();
  if (!value) {
    return {
      brief: true,
      tell: "(empty)",
      reasonAr: "لا يوجد نص للتلاوة: المصدر فارغ، فلا شيء يُقرأ في الفيديو.",
    };
  }
  for (const tell of PRODUCTION_BRIEF_TELLS) {
    if (value.includes(tell)) {
      return {
        brief: true,
        tell,
        reasonAr: `النص وصف للفيديو لا محتوى له: يحتوي «${tell}». هذا ملاحظة إنتاجية وليست ذكرًا أو قصة، فلا تُقرأ في الفيديو.`,
      };
    }
  }
  return { brief: false };
}

/** Split a candidate pool into the entries that can be narrated and the ones that must not be. */
export function partitionNarratable<T extends { id: string; text: string }>(
  entries: readonly T[],
): { usable: T[]; refused: Array<{ id: string; reasonAr: string }> } {
  const usable: T[] = [];
  const refused: Array<{ id: string; reasonAr: string }> = [];
  for (const entry of entries) {
    const verdict = checkNarrationText(entry.text);
    if (verdict.brief) refused.push({ id: entry.id, reasonAr: verdict.reasonAr });
    else usable.push(entry);
  }
  return { usable, refused };
}
