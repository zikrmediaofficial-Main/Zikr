/**
 * Two numberings, one hadith.
 *
 * Our `hadiths.hadith_number` for صحيح مسلم is the continuous enumeration of the edition the corpus
 * was imported from (1..7563, one item per narration). sunnah.com displays a different numbering
 * (1..3033 with lettered variants). Both are published numberings; neither is wrong. What was wrong
 * was showing one of them with no scheme named, so a reader who checked the number on sunnah.com
 * landed on a different hadith.
 *
 * `sunnah-numbers.json` is that mapping, keyed "<book>:<stored number>" -> sunnah's number.
 * 7,202 entries. It is display data only: no row in the corpus is touched, and deleting this file
 * returns the site to exactly today's behaviour.
 */
import sunnahNumbers from "./sunnah-numbers.json";

const MAP = sunnahNumbers as Record<string, string>;

export type NumberingLocale = "ar" | "en";

export function sunnahNumberOf(book: string, storedNumber: string): string | null {
  return MAP[`${book}:${storedNumber}`] ?? null;
}

/**
 * The label. One string, one place, both numbers passed in.
 *
 * If sunnah's number is unknown for this row (240 rows have none in the edition), the label falls
 * back to naming our own scheme only, rather than inventing a second number.
 *
 * The English wording is not a translation of the Arabic one: it is the same three cases said in the
 * words an English reader is used to, and it lives here so both languages change together.
 */
export function numberingLabel(book: string, storedNumber: string, locale: NumberingLocale = "ar"): string {
  const sunnah = sunnahNumberOf(book, storedNumber);
  if (locale === "en") {
    if (!sunnah) return `Continuous numbering ${storedNumber}`;
    if (sunnah === storedNumber) return `Sahih Muslim ${storedNumber}`;
    return `Continuous numbering ${storedNumber} · sunnah.com ${sunnah}`;
  }
  if (!sunnah) return `ترقيم متصل ${storedNumber}`;
  if (sunnah === storedNumber) return `صحيح مسلم ${storedNumber}`;
  return `ترقيم متصل ${storedNumber} · sunnah.com ${sunnah}`;
}

/** Shown once per page, under the body. */
export const NUMBERING_NOTE =
  "الرقمان لحديث واحد. الأول ترقيم متصل تستخدمه نسختنا، والثاني هو الترقيم الظاهر على sunnah.com.";

export const NUMBERING_NOTE_EN =
  "Both numbers are the same hadith. The first is the continuous numbering this edition uses; the second is the numbering shown on sunnah.com, which is what is usually cited for Sahih Muslim.";

/** The note for the page's locale. One place to change it, in either language. */
export function numberingNote(locale: NumberingLocale = "ar"): string {
  return locale === "en" ? NUMBERING_NOTE_EN : NUMBERING_NOTE;
}
