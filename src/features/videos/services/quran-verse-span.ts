/**
 * A Quran video's text is a span of whole ayahs, never a partial one and never a cut.
 *
 * A long ayah stands alone as a span of one. A short one is joined with the next complete ayah so
 * the narration clears the one-minute floor on its own length, and the label and description name
 * the range it covers. Two ayahs is where the join starts; three is the ceiling, and a third is
 * added only when the two-ayah span has been measured and falls short - never speculatively, never
 * to fill a quota, and never four. More scripture recited at its own pace is not a change to the
 * voice; padding, slowing the recitation or stretching a file are, and those stay forbidden.
 */

import { toArabicIndic } from "./arabic-numerals";

export const QURAN_MIN_NARRATION_SECONDS = 60;
export const QURAN_MAX_NARRATION_SECONDS = 60;
/** How wide an automatic span may grow: the join starts at two and extends to three on measured shortfall. */
export const QURAN_AUTO_MAX_SPAN_AYAHS = 3;
/** Where the join starts. Extension past this happens only when the measured span falls under the floor. */
export const QURAN_SPAN_JOIN_START_AYAHS = 2;
/**
 * How far under the floor a chapter's recitation may come and still be a film on its own: the renderer holds
 * the last frame and pads the audio with silence to reach the floor. Al-Fatiha is 58.8 seconds against a
 * minute - 1.2 short - and recording an exception on the first surah of the mushaf, the one every reader opens
 * first, is worse than holding the frame for a second.
 */
export const QURAN_FILM_TAIL_HOLD_SECONDS = 2;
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

/**
 * Validates a span. Anything the mushaf cannot express is refused rather than clamped, and a span past
 * the ceiling is refused outright: with the ceiling and the automatic limit now the same number there is
 * no "accepted longer span" path left, and a parameter that could never say yes was a promise the code
 * did not keep.
 */
export function parseQuranVerseSpan(value: unknown): QuranVerseSpan | null {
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
        `مدة التلاوة لهذا النطاق ${seconds.toFixed(1)} ثانية، وأقل من ${QURAN_MIN_NARRATION_SECONDS} ثانية، ` +
        `ولا يكفيها الامتداد إلى ${QURAN_AUTO_MAX_SPAN_AYAHS} آيات. ` +
        "لا نُبطئ التلاوة ولا نُطيلها؛ اختر المقطع الأقرب الذي يتجاوز الحد.",
    };
  }
  return { ok: true, seconds };
}

/**
 * The floor a quran film is rendered up to.
 *
 * A span is held to the minute: it exists only because it cleared the floor, and the approval gate
 * measures a span against QURAN_FILM_MIN_SECONDS.
 *
 * A chapter is not held to anything. The owner's rule, 23 December: the minute applies to the big surahs,
 * and everything else publishes at its own length rather than being tied to a duration. The gate already
 * reads it that way - durationEnvelope gives a quran chapter min 0 and gives only a span the minute - so a
 * renderer that padded every chapter to 60 was the last place still applying a rule the gate had dropped,
 * and it applied it by freezing the last frame for the difference: Al-Ikhlas is 25.4 seconds and shipped
 * as a 60-second film with thirty-four seconds of still picture.
 */
export function quranFilmFloorSeconds(isSpan: boolean): number {
  return isSpan ? QURAN_MIN_NARRATION_SECONDS : 0;
}
