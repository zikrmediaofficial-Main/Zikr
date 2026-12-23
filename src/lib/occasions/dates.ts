/**
 * Occasion dates.
 *
 * An occasion is either a one-off Gregorian date or a recurring Hijri month/day. Both need
 * to resolve to the next Gregorian date so a reminder can be scheduled. The conversion uses
 * the runtime's own Umm al-Qura calendar (`islamic-umalqura` in Intl) rather than a table of
 * month lengths, so the Hijri side follows the same calendar the rest of the platform shows.
 */

const HIJRI_FORMATTER = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", {
  timeZone: "UTC",
  day: "numeric",
  month: "numeric",
  year: "numeric",
});

export type OccasionDate =
  | { kind: "gregorian"; date: string }
  | { kind: "gregorian_annual"; month: number; day: number }
  | { kind: "weekly"; weekday: number }
  | { kind: "hijri"; hijriMonth: number; hijriDay: number | null }
  | { kind: "hijri_range"; dayStart: number; dayEnd: number }
  | { kind: "coptic_easter"; offsetDays: number };

export type DateConfidence = "fixed" | "calculated" | "announced";

/** A date a body announced, and the Hijri year it belongs to so last year's answer cannot answer this year. */
export type OccasionAnnouncement = {
  date: string;
  hijriYear: number | null;
};

export type ResolvedOccasionDate = {
  /** ISO calendar date (YYYY-MM-DD) of the next occurrence, or null when it cannot be resolved. */
  date: string | null;
  /** Whole days from `from` to that date. 0 means today. */
  daysAway: number | null;
  /** How sure the date is. A caller must not print a `calculated` date as if it were settled. */
  confidence: DateConfidence;
  /** When an announcement replaced a calculation, the date the calendar would otherwise have given. */
  calculatedDate?: string | null;
};

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function startOfUtcDay(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function hijriParts(date: Date): { year: number; month: number; day: number } | null {
  const parts = HIJRI_FORMATTER.formatToParts(date);
  const pick = (type: string) => {
    const found = parts.find((part) => part.type === type);
    return found ? Number.parseInt(found.value, 10) : Number.NaN;
  };
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null;
  return { year, month, day };
}

/**
 * Next occurrence of a Hijri month/day on or after `from`. Scans at most 400 days, which
 * covers a full Hijri year plus the drift between calendars. A month with no day (for
 * example "Ramadan" without a day) resolves to the first day of that month.
 */
function nextHijriOccurrence(hijriMonth: number, hijriDay: number | null, from: Date): string | null {
  const targetDay = hijriDay ?? 1;
  const start = startOfUtcDay(from);
  for (let offset = 0; offset <= 400; offset += 1) {
    const candidate = new Date(start.getTime() + offset * 86_400_000);
    const parts = hijriParts(candidate);
    if (!parts) return null;
    if (parts.month === hijriMonth && parts.day === targetDay) return toIsoDate(candidate);
  }
  return null;
}

/** The next Gregorian date on or after `from` with this month and day. */
function nextGregorianAnnual(month: number, day: number, from: Date): string | null {
  const start = startOfUtcDay(from);
  for (let offset = 0; offset <= 400; offset += 1) {
    const candidate = new Date(start.getTime() + offset * 86_400_000);
    if (candidate.getUTCMonth() + 1 === month && candidate.getUTCDate() === day) return toIsoDate(candidate);
  }
  return null;
}

/** The next occurrence of a weekday, where 0 is Sunday. Today counts. */
function nextWeekday(weekday: number, from: Date): string | null {
  if (!Number.isInteger(weekday) || weekday < 0 || weekday > 6) return null;
  const start = startOfUtcDay(from);
  const offset = (weekday - start.getUTCDay() + 7) % 7;
  return toIsoDate(new Date(start.getTime() + offset * 86_400_000));
}

/**
 * The next day whose Hijri day-of-month falls inside [dayStart, dayEnd], which is how the
 * white days (13-15 of every Hijri month) repeat without a row per month.
 */
function nextHijriDayRange(dayStart: number, dayEnd: number, from: Date): string | null {
  const start = startOfUtcDay(from);
  for (let offset = 0; offset <= 400; offset += 1) {
    const candidate = new Date(start.getTime() + offset * 86_400_000);
    const parts = hijriParts(candidate);
    if (!parts) return null;
    if (parts.day >= dayStart && parts.day <= dayEnd) return toIsoDate(candidate);
  }
  return null;
}

/**
 * Coptic (Orthodox) Easter in the Gregorian calendar, by the Meeus Julian algorithm plus the
 * 13-day Julian-to-Gregorian offset that holds for 1900 to 2099.
 *
 * Coptic Easter and Sham el-Nessim were stored as one-off rows, so they vanished from the page the
 * day after they happened. A rule cannot go stale; a date can.
 */
function copticEaster(year: number): string | null {
  if (!Number.isInteger(year) || year < 1900 || year > 2099) return null;
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  return toIsoDate(new Date(Date.UTC(year, month - 1, day) + 13 * 86_400_000));
}

function nextCopticEaster(offsetDays: number, from: Date): string | null {
  const year = from.getUTCFullYear();
  for (const candidateYear of [year, year + 1]) {
    const easter = copticEaster(candidateYear);
    if (!easter) return null;
    const shifted = toIsoDate(new Date(new Date(`${easter}T00:00:00Z`).getTime() + offsetDays * 86_400_000));
    if (new Date(`${shifted}T00:00:00Z`).getTime() >= startOfUtcDay(from).getTime()) return shifted;
  }
  return null;
}

function daysFrom(target: string, today: Date): number {
  return Math.round((new Date(`${target}T00:00:00Z`).getTime() - today.getTime()) / 86_400_000);
}

function hijriYearOf(isoDate: string): number | null {
  const parts = hijriParts(new Date(`${isoDate}T00:00:00Z`));
  return parts ? parts.year : null;
}

/** The calculated answer, before any announcement is considered. */
function resolveCalculated(occasion: OccasionDate, today: Date): ResolvedOccasionDate {
  if (occasion.kind === "gregorian") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(occasion.date)) return { date: null, daysAway: null, confidence: "fixed" };
    const target = new Date(`${occasion.date}T00:00:00Z`);
    if (Number.isNaN(target.getTime())) return { date: null, daysAway: null, confidence: "fixed" };
    const iso = toIsoDate(target);
    return { date: iso, daysAway: daysFrom(iso, today), confidence: "fixed" };
  }

  if (occasion.kind === "gregorian_annual") {
    if (!Number.isInteger(occasion.month) || !Number.isInteger(occasion.day)) return { date: null, daysAway: null, confidence: "fixed" };
    const annual = nextGregorianAnnual(occasion.month, occasion.day, today);
    if (!annual) return { date: null, daysAway: null, confidence: "fixed" };
    return { date: annual, daysAway: daysFrom(annual, today), confidence: "fixed" };
  }

  if (occasion.kind === "weekly") {
    const weekly = nextWeekday(occasion.weekday, today);
    if (!weekly) return { date: null, daysAway: null, confidence: "fixed" };
    return { date: weekly, daysAway: daysFrom(weekly, today), confidence: "fixed" };
  }

  if (occasion.kind === "coptic_easter") {
    const offset = Number.isInteger(occasion.offsetDays) ? occasion.offsetDays : 0;
    const date = nextCopticEaster(offset, today);
    if (!date) return { date: null, daysAway: null, confidence: "calculated" };
    return { date, daysAway: daysFrom(date, today), confidence: "calculated" };
  }

  if (occasion.kind === "hijri_range") {
    if (!Number.isInteger(occasion.dayStart) || !Number.isInteger(occasion.dayEnd)) return { date: null, daysAway: null, confidence: "calculated" };
    const ranged = nextHijriDayRange(occasion.dayStart, occasion.dayEnd, today);
    if (!ranged) return { date: null, daysAway: null, confidence: "calculated" };
    return { date: ranged, daysAway: daysFrom(ranged, today), confidence: "calculated" };
  }

  const date = nextHijriOccurrence(occasion.hijriMonth, occasion.hijriDay, today);
  if (!date) return { date: null, daysAway: null, confidence: "calculated" };
  return { date, daysAway: daysFrom(date, today), confidence: "calculated" };
}

/**
 * The next occurrence, with an announcement applied when one is in hand.
 *
 * The announcement only answers for the occurrence it belongs to. A date in the past is ignored,
 * because the next occurrence has not been announced yet; and when the row carries a Hijri year,
 * that year has to match the occurrence being resolved, so last Ramadan's announcement cannot be
 * printed against next Ramadan's date.
 */
export function resolveOccasionDate(
  occasion: OccasionDate,
  from: Date = new Date(),
  announcement: OccasionAnnouncement | null = null,
): ResolvedOccasionDate {
  const today = startOfUtcDay(from);
  const calculated = resolveCalculated(occasion, today);

  if (!announcement || calculated.date === null) return calculated;
  if (occasion.kind !== "hijri") return calculated;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(announcement.date)) return calculated;

  const announced = new Date(`${announcement.date}T00:00:00Z`);
  if (Number.isNaN(announced.getTime())) return calculated;
  if (announced.getTime() < today.getTime()) return calculated;

  if (announcement.hijriYear !== null) {
    if (hijriYearOf(announcement.date) !== announcement.hijriYear) return calculated;
    const calculatedYear = hijriYearOf(calculated.date);
    if (calculatedYear !== null && calculatedYear !== announcement.hijriYear) return calculated;
  } else if (Math.abs(daysFrom(announcement.date, new Date(`${calculated.date}T00:00:00Z`))) > 2) {
    return calculated;
  }

  return {
    date: announcement.date,
    daysAway: daysFrom(announcement.date, today),
    confidence: "announced",
    calculatedDate: calculated.date,
  };
}

export type OccasionRecurrenceRow = {
  recurrence?: string | null;
  hijri_month: number | null;
  hijri_day: number | null;
  gregorian_date: string | null;
  gregorian_month?: number | null;
  gregorian_day?: number | null;
  weekday?: number | null;
  hijri_day_start?: number | null;
  hijri_day_end?: number | null;
  coptic_offset?: number | null;
};

/**
 * The one place that turns a stored occasion row into the date shape the resolver takes,
 * so the API, the admin page and the reminder planner can never disagree about which
 * column decides the date.
 */
export function occasionDateFromRow(row: OccasionRecurrenceRow): OccasionDate {
  const recurrence = row.recurrence ?? (row.gregorian_date ? "one_off" : "hijri_annual");
  if (recurrence === "gregorian_annual" && row.gregorian_month && row.gregorian_day) {
    return { kind: "gregorian_annual", month: row.gregorian_month, day: row.gregorian_day };
  }
  if (recurrence === "weekly" && row.weekday !== null && row.weekday !== undefined) {
    return { kind: "weekly", weekday: row.weekday };
  }
  if (recurrence === "monthly_hijri_range" && row.hijri_day_start && row.hijri_day_end) {
    return { kind: "hijri_range", dayStart: row.hijri_day_start, dayEnd: row.hijri_day_end };
  }
  if (recurrence === "coptic_easter") {
    return { kind: "coptic_easter", offsetDays: row.coptic_offset ?? 0 };
  }
  if (recurrence === "one_off" && row.gregorian_date) {
    return { kind: "gregorian", date: row.gregorian_date };
  }
  if (row.gregorian_date && !row.hijri_month) return { kind: "gregorian", date: row.gregorian_date };
  return { kind: "hijri", hijriMonth: row.hijri_month ?? 0, hijriDay: row.hijri_day };
}
