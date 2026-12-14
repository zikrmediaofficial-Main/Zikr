/**
 * Where Ramadan falls, and what the month asks of the reader on a given night.
 *
 * The dates come from the occasions catalogue when it has them, because that is
 * where the site already publishes its season dates and where a corrected sighting
 * is entered. When the catalogue is unreachable, the fallback is the Umm al-Qura
 * calendar through Intl, which is the same calendar the Ramadan page already tells
 * the reader it is following, so the fallback cannot quietly disagree with the
 * sentence on the page.
 */

export const RAMADAN_MONTH_NUMBER = 9;
export const LAST_TEN_FIRST_NIGHT = 21;

export interface RamadanSeason {
  /** ISO date of 1 Ramadan. */
  startDate: string;
  /** 29 or 30. */
  days: number;
  source: "catalogue" | "umalqura";
}

const DAY_MS = 86_400_000;

const hijriFormatter = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
  day: "numeric",
  month: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function hijriParts(isoDate: string): { day: number; month: number; year: number } | null {
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  const parts = hijriFormatter.formatToParts(parsed);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  if (!Number.isFinite(day) || !Number.isFinite(month) || !Number.isFinite(year)) return null;
  return { day, month, year };
}

function shiftIso(isoDate: string, days: number): string {
  return new Date(Date.parse(`${isoDate}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The start of the Ramadan nearest to `referenceIso`: the one containing it if it
 * is inside the month, otherwise the next one, otherwise the last one.
 */
export function umalquraRamadanStart(referenceIso: string): string {
  const today = hijriParts(referenceIso);
  if (today && today.month === RAMADAN_MONTH_NUMBER) {
    return shiftIso(referenceIso, -(today.day - 1));
  }
  for (let offset = 1; offset <= 400; offset += 1) {
    const forward = shiftIso(referenceIso, offset);
    const parts = hijriParts(forward);
    if (parts && parts.month === RAMADAN_MONTH_NUMBER && parts.day === 1) return forward;
  }
  for (let offset = -1; offset >= -400; offset -= 1) {
    const backward = shiftIso(referenceIso, offset);
    const parts = hijriParts(backward);
    if (parts && parts.month === RAMADAN_MONTH_NUMBER && parts.day === 1) return backward;
  }
  return referenceIso;
}

function monthLength(startDate: string): number {
  for (let offset = 29; offset <= 30; offset += 1) {
    const parts = hijriParts(shiftIso(startDate, offset));
    if (parts && parts.month !== RAMADAN_MONTH_NUMBER) return offset;
  }
  return 30;
}

export function ramadanSeason(referenceIso: string, catalogueStartDate?: string | null): RamadanSeason {
  if (catalogueStartDate && /^\d{4}-\d{2}-\d{2}$/.test(catalogueStartDate)) {
    return { startDate: catalogueStartDate, days: monthLength(catalogueStartDate), source: "catalogue" };
  }
  const startDate = umalquraRamadanStart(referenceIso);
  return { startDate, days: monthLength(startDate), source: "umalqura" };
}

export interface RamadanNight {
  /** Night number in the month, 21..30. */
  night: number;
  /** The Gregorian date whose sunset opens that night. */
  date: string;
  odd: boolean;
  /** The 27th, the night most reported for Laylat al-Qadr. */
  mostLikely: boolean;
}

export function lastTenNights(startDate: string, days: number = 30): RamadanNight[] {
  const nights: RamadanNight[] = [];
  const last = Math.min(days, 30);
  for (let night = LAST_TEN_FIRST_NIGHT; night <= last; night += 1) {
    nights.push({
      night,
      date: shiftIso(startDate, night - 1),
      odd: night % 2 === 1,
      mostLikely: night === 27,
    });
  }
  return nights;
}

/**
 * The du'a reported for Laylat al-Qadr: «اللهم إنك عفو تحب العفو فاعف عني»
 * (رواه الترمذي وقال حديث حسن صحيح). Named here so the section does not present
 * an unattributed supplication.
 */
export const QADR_DUA = {
  ar: "اللهم إنك عفو تحب العفو فاعف عني",
  en: "O Allah, You are Forgiving and love forgiveness, so forgive me.",
  sourceAr: "رواه الترمذي وقال: حديث حسن صحيح",
  sourceEn: "Reported by al-Tirmidhi, who graded it hasan sahih",
} as const;

/**
 * The supplication at breaking the fast: «ذهب الظمأ وابتلت العروق وثبت الأجر إن شاء الله»
 * (رواه أبو داود). It is said after eating, which is how the section labels it.
 */
export const IFTAR_DUA = {
  ar: "ذهب الظمأ وابتلت العروق وثبت الأجر إن شاء الله",
  en: "Thirst is gone, the veins are moistened, and the reward is certain, if Allah wills.",
  sourceAr: "رواه أبو داود",
  sourceEn: "Reported by Abu Dawud",
} as const;
