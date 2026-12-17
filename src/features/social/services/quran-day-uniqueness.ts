import { cairoWallClockToUtc } from "./video-publishing-schedule";

/**
 * One Cairo day publishes one film of a surah.
 *
 * Two paths film the same surah and both are legitimate: the worker's own bundled recitation catalogue,
 * and a manual per-ayah film from the studio. Two films of one surah may both exist. What the channel
 * cannot have is both of them publishing on the same day - the evening slot is for a different surah, not
 * a second cut of the morning one - so the second film moves to the next day instead of going out twice.
 *
 * The decision is here rather than in the enqueue path so it can be tested without a database, and so the
 * reason a film moved is one string a log line and a report can print verbatim.
 */

/** The Cairo calendar day an instant falls on, as yyyy-mm-dd, or null when the value is not a date. */
export function cairoDayKey(value: string | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const at = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(at.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const year = pick("year");
  const month = pick("month");
  const day = pick("day");
  return year && month && day ? `${year}-${month}-${day}` : null;
}

/** A queue row as far as this rule needs it: its id, when it publishes, and which surah it films. */
export type QuranQueueRow = {
  id: string;
  scheduled_at: string | null;
  surahId: number | null;
};

/**
 * The row that already publishes this surah on this Cairo day, or null.
 *
 * `scheduled_at` decides the day, not `created_at`: a row made tonight for tomorrow publishes tomorrow,
 * and tomorrow is the day it competes for.
 */
export function conflictingQuranRow(
  rows: readonly QuranQueueRow[],
  surahId: number,
  dayKey: string,
): string | null {
  if (!Number.isInteger(surahId) || surahId <= 0) return null;
  for (const row of rows) {
    if (row.surahId === null || Number(row.surahId) !== surahId) continue;
    if (cairoDayKey(row.scheduled_at) === dayKey) return row.id;
  }
  return null;
}

/**
 * The first instant of the Cairo day after `dayKey`, as the `now` a re-reservation should use.
 *
 * Returning this instead of a hand-built offset means the move obeys the same wall-clock conversion as
 * every other publish time, including Egypt's daylight saving.
 */
export function nextCairoDayStart(dayKey: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return cairoWallClockToUtc({
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
    hour: 0,
    minute: 0,
  }).toISOString();
}
