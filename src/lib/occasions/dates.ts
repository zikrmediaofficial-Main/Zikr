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
  | { kind: "hijri_range"; dayStart: number; dayEnd: number };

export type ResolvedOccasionDate = {
  /** ISO calendar date (YYYY-MM-DD) of the next occurrence, or null when it cannot be resolved. */
  date: string | null;
  /** Whole days from `from` to that date. 0 means today. */
  daysAway: number | null;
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

export function resolveOccasionDate(occasion: OccasionDate, from: Date = new Date()): ResolvedOccasionDate {
  const today = startOfUtcDay(from);

  if (occasion.kind === "gregorian") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(occasion.date)) return { date: null, daysAway: null };
    const target = new Date(`${occasion.date}T00:00:00Z`);
    if (Number.isNaN(target.getTime())) return { date: null, daysAway: null };
    const daysAway = Math.round((startOfUtcDay(target).getTime() - today.getTime()) / 86_400_000);
    // A one-off date in the past is not upcoming; report it with a negative distance so the
    // caller can filter rather than showing a stale occasion as if it were ahead.
    return { date: toIsoDate(target), daysAway };
  }

  if (occasion.kind === "gregorian_annual") {
    if (!Number.isInteger(occasion.month) || !Number.isInteger(occasion.day)) return { date: null, daysAway: null };
    const annual = nextGregorianAnnual(occasion.month, occasion.day, today);
    if (!annual) return { date: null, daysAway: null };
    return { date: annual, daysAway: Math.round((new Date(`${annual}T00:00:00Z`).getTime() - today.getTime()) / 86_400_000) };
  }

  if (occasion.kind === "weekly") {
    const weekly = nextWeekday(occasion.weekday, today);
    if (!weekly) return { date: null, daysAway: null };
    return { date: weekly, daysAway: Math.round((new Date(`${weekly}T00:00:00Z`).getTime() - today.getTime()) / 86_400_000) };
  }

  if (occasion.kind === "hijri_range") {
    if (!Number.isInteger(occasion.dayStart) || !Number.isInteger(occasion.dayEnd)) return { date: null, daysAway: null };
    const ranged = nextHijriDayRange(occasion.dayStart, occasion.dayEnd, today);
    if (!ranged) return { date: null, daysAway: null };
    return { date: ranged, daysAway: Math.round((new Date(`${ranged}T00:00:00Z`).getTime() - today.getTime()) / 86_400_000) };
  }

  const date = nextHijriOccurrence(occasion.hijriMonth, occasion.hijriDay, today);
  if (!date) return { date: null, daysAway: null };
  const daysAway = Math.round((new Date(`${date}T00:00:00Z`).getTime() - today.getTime()) / 86_400_000);
  return { date, daysAway };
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
  if (recurrence === "one_off" && row.gregorian_date) {
    return { kind: "gregorian", date: row.gregorian_date };
  }
  if (row.gregorian_date && !row.hijri_month) return { kind: "gregorian", date: row.gregorian_date };
  return { kind: "hijri", hijriMonth: row.hijri_month ?? 0, hijriDay: row.hijri_day };
}
