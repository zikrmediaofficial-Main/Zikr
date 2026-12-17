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
  /** Which rule caught it: the same passage, or the same surah in a different part. */
  reason: "same-window" | "same-surah";
  /** The window the row that already holds the day covers, when it says. */
  window: QuranWindow | null;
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

/**
 * The row that already holds this Cairo day against a film of this passage, or null.
 *
 * The unit is now the window, because a chapter can be filmed in parts: two windows of surah 105 are two
 * different films, and the rule has to be able to say which one it is looking at. What it refuses has not
 * changed. The same passage twice in a day is the obvious clash. A *different* window of the same surah on
 * the same day is still refused, and it is refused on purpose: the day's two slots are two different
 * passages of the channel, not the morning and evening halves of one chapter. The reason is reported
 * separately so a log line, or the owner reading the control centre, can see which of the two fired.
 */
export function conflictingQuranWindowRow(
  rows: readonly QuranQueueRow[],
  target: { surahId: number; window: QuranWindow | null },
  dayKey: string,
): QuranDayClash | null {
  if (!Number.isInteger(target.surahId) || target.surahId <= 0) return null;
  let sameSurah: QuranDayClash | null = null;
  for (const row of rows) {
    if (cairoDayKey(row.scheduled_at) !== dayKey) continue;
    const rowWindow = row.window ?? null;
    if (target.window && rowWindow && quranWindowsOverlap(target.window, rowWindow)) {
      return { rowId: row.id, reason: "same-window", window: rowWindow };
    }
    const sameSurahRow = row.surahId === target.surahId || rowWindow?.surahId === target.surahId;
    if (sameSurahRow && !sameSurah) {
      sameSurah = { rowId: row.id, reason: "same-surah", window: rowWindow };
    }
  }
  return sameSurah;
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
  return clash.reason === "same-window"
    ? `${window} already publishes that day`
    : `surah ${clash.window?.surahId ?? ""} already publishes that day as ${window}`;
}
