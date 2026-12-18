/**
 * A Quran video's text is a span of whole ayahs, never a partial one and never a cut.
 *
 * A long ayah stands alone as a span of one. A short one is joined with the next complete
 * ayah so the narration clears the thirty-second floor on its own length, and the label and
 * description name the range it covers. Two ayahs is the ceiling: if two complete ayahs still
 * fall under the floor, the span is refused with its measured length and the nearest passage
 * that clears the floor is offered, because padding, slowing the recitation or adding a third
 * ayah would all change the text or the voice.
 */

import { toArabicIndic } from "./arabic-numerals";

export const QURAN_MIN_NARRATION_SECONDS = 30;
export const QURAN_MAX_NARRATION_SECONDS = 60;
/** The automatic extension stops at two ayahs. A third is only ever a choice the operator accepts. */
export const QURAN_AUTO_MAX_SPAN_AYAHS = 2;
export const QURAN_MAX_SPAN_AYAHS = 3;

export type QuranVerseSpan = { surahId: number; fromAyah: number; toAyah: number };

export function quranVerseSpanLength(span: QuranVerseSpan): number {
  return span.toAyah - span.fromAyah + 1;
}

export function isSingleAyahSpan(span: QuranVerseSpan): boolean {
  return span.fromAyah === span.toAyah;
}

/** `quran:94:5` for one ayah, `quran:94:5-6` for a span. Existing single-ayah ids keep working. */
export function quranSpanSourceId(span: QuranVerseSpan): string {
  return isSingleAyahSpan(span)
    ? `quran:${span.surahId}:${span.fromAyah}`
    : `quran:${span.surahId}:${span.fromAyah}-${span.toAyah}`;
}

export function parseQuranSpanSourceId(value: unknown): QuranVerseSpan | null {
  if (typeof value !== "string") return null;
  const match = /^quran:(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$/.exec(value.trim());
  if (!match) return null;
  const surahId = Number(match[1]);
  const fromAyah = Number(match[2]);
  const toAyah = match[3] ? Number(match[3]) : fromAyah;
  return parseQuranVerseSpan({ surahId, fromAyah, toAyah });
}

/** A span longer than the automatic ceiling must carry the operator's acceptance. */
export function quranSpanNeedsAcceptance(span: QuranVerseSpan): boolean {
  return quranVerseSpanLength(span) > QURAN_AUTO_MAX_SPAN_AYAHS;
}

/**
 * Validates a span. Anything the mushaf cannot express is refused rather than clamped, and a
 * span past the automatic ceiling is refused unless it was accepted, so a third ayah only
 * ever arrives because somebody chose it.
 */
export function parseQuranVerseSpan(value: unknown, options?: { acceptedLongerSpan?: boolean }): QuranVerseSpan | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const surahId = Number(record.surahId);
  const fromAyah = Number(record.fromAyah);
  const toAyah = Number(record.toAyah);
  if (!Number.isInteger(surahId) || surahId < 1 || surahId > 114) return null;
  if (!Number.isInteger(fromAyah) || fromAyah < 1) return null;
  if (!Number.isInteger(toAyah) || toAyah < fromAyah) return null;
  const length = toAyah - fromAyah + 1;
  if (length > QURAN_MAX_SPAN_AYAHS) return null;
  if (length > QURAN_AUTO_MAX_SPAN_AYAHS && options?.acceptedLongerSpan !== true) return null;
  return { surahId, fromAyah, toAyah };
}

/** The label a person reads: "الشرح 5" or "الشرح 5-6". References stay in Latin digits. */
export function quranSpanLabel(span: QuranVerseSpan, surahName: string): string {
  // A label a person reads is Arabic prose, so its numbers are Arabic-Indic. A machine reference keeps
  // Latin digits, and that is the reference field, not this one.
  return isSingleAyahSpan(span)
    ? `${surahName} ${toArabicIndic(span.fromAyah)}`
    : `${surahName} ${toArabicIndic(span.fromAyah)}-${toArabicIndic(span.toAyah)}`;
}

/** The description clause: "الآية 5" or "الآية 5 إلى 6". */
export function quranSpanAyahClause(span: QuranVerseSpan): string {
  return isSingleAyahSpan(span)
    ? `الآية ${toArabicIndic(span.fromAyah)}`
    : `الآية ${toArabicIndic(span.fromAyah)} إلى ${toArabicIndic(span.toAyah)}`;
}

export type QuranSpanFit =
  | { ok: true; seconds: number }
  | { ok: false; reason: "too-short"; seconds: number; message: string };

/**
 * Decides whether a span's measured recitation clears the floor. The caller measures; this
 * only judges, so the same rule applies to a probe at creation and to a render that measures.
 */
export function quranSpanFitsFloor(seconds: number): QuranSpanFit {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return { ok: false, reason: "too-short", seconds: 0, message: "لم تُقس مدة التلاوة لهذا النطاق." };
  }
  if (seconds < QURAN_MIN_NARRATION_SECONDS) {
    return {
      ok: false,
      reason: "too-short",
      seconds,
      message:
        `مدة التلاوة لهذا النطاق ${seconds.toFixed(1)} ثانية، وأقل من ${QURAN_MIN_NARRATION_SECONDS} ثانية. ` +
        "لا نضيف آية ثالثة ولا نُبطئ التلاوة ولا نُطيلها؛ اختر المقطع الأقرب الذي يتجاوز الحد.",
    };
  }
  return { ok: true, seconds };
}
