import type { QuranWindow } from "../../videos/services/quran-window-identity";
import { quranWindowId, quranWindowsOverlap } from "../../videos/services/quran-window-identity";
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

/** A queue row as far as this rule needs it: its id, when it publishes, and which passage it films. */
export type QuranQueueRow = {
  id: string;
  scheduled_at: string | null;
  surahId: number | null;
  /** The ayahs the row covers, when the row says. Absent on rows written before windows existed. */
  window?: QuranWindow | null;
};

export type QuranDayClash = {
  rowId: string;
  /** Only one rule refuses now: the same passage, twice in a day. */
  reason: "same-window";
  /** The window the row that already holds the day covers, when it says. */
  window: QuranWindow | null;
};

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

/**
 * The row that already publishes this surah on this Cairo day, or null.
 *
 * `scheduled_at` decides the day, not `created_at`: a row made tonight for tomorrow publishes tomorrow,
 * and tomorrow is the day it competes for. This is the surah-level form, kept because a caller that has no
 * window still asks a real question; the enqueue path asks the window form below.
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
 * The row that already holds this Cairo day against a film of this passage, or null.
 *
 * The unit is the window, because a chapter can be filmed in parts. What is refused is the same passage
 * twice in a day, and only that. A *different* window of the same surah on the same day is allowed: it is
 * not a duplicate, it is the next passage, and for a khatmah reading the mushaf in order it is exactly
 * what is wanted. The rule that refused it predates windows, when "the same surah twice in a day" could
 * only mean the same content published twice.
 *
 * The condition that makes that safe is not in this function: two windows that overlap publish an ayah
 * twice, and two windows that skip an ayah leave it out. Both are prevented where the window is chosen,
 * by asking the inventory for the next unfilmed window with the day's windows reserved
 * (quranNextUnfilmedWindow and its `reserved` list), rather than by a range the caller guessed.
 */
export function conflictingQuranWindowRow(
  rows: readonly QuranQueueRow[],
  target: { surahId: number; window: QuranWindow | null },
  dayKey: string,
): QuranDayClash | null {
  if (!target.window) return null;
  if (!Number.isInteger(target.surahId) || target.surahId <= 0) return null;
  for (const row of rows) {
    if (cairoDayKey(row.scheduled_at) !== dayKey) continue;
    const rowWindow = row.window ?? null;
    if (!rowWindow) continue;
    if (quranWindowsOverlap(target.window, rowWindow)) {
      return { rowId: row.id, reason: "same-window", window: rowWindow };
    }
  }
  return null;
}

/**
 * The row that already publishes this surah on this day in a *different* part, or null.
 *
 * Nothing is refused because of it. It exists so the log can say which rule was applied: the moment the
 * seed loop starts emitting windows, "two windows of one chapter went out today" is the only place anyone
 * can see that the day rule allowed it rather than missed it.
 */
export function sameSurahDifferentWindowRow(
  rows: readonly QuranQueueRow[],
  target: { surahId: number; window: QuranWindow | null },
  dayKey: string,
): QuranQueueRow | null {
  if (!Number.isInteger(target.surahId) || target.surahId <= 0) return null;
  for (const row of rows) {
    if (cairoDayKey(row.scheduled_at) !== dayKey) continue;
    const rowWindow = row.window ?? null;
    if (rowWindow && target.window && quranWindowsOverlap(target.window, rowWindow)) continue;
    if (row.surahId === target.surahId || rowWindow?.surahId === target.surahId) return row;
  }
  return null;
}

/** The windows already queued for one Cairo day, for a log line or a coverage report. */
export function quranDayWindows(rows: readonly QuranQueueRow[], dayKey: string): QuranWindow[] {
  return rows
    .filter((row) => cairoDayKey(row.scheduled_at) === dayKey && row.window)
    .map((row) => row.window as QuranWindow);
}

/** A clash as one sentence, naming the window so the log says which passage it was. */
export function describeQuranDayClash(clash: QuranDayClash): string {
  const window = clash.window ? quranWindowId(clash.window) : "an unstated passage";
  return `${window} already publishes that day`;
}
