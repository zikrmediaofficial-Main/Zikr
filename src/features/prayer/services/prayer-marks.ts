// The daily prayer tracker's state, kept on the device.
//
// Nothing here talks to a server: the marks are the user's own record of a private act of
// worship, so they live in local storage and nowhere else. That also means the tracker works
// with no network at all, which is the point of it being in the app rather than a web form.
//
// Everything in this file is a pure function over plain data so the streak arithmetic can be
// tested without a browser or a clock.

export const PRAYER_KEYS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
export type PrayerKey = (typeof PRAYER_KEYS)[number];

/** One entry per day the user marked anything: `{ "2026-12-10": ["fajr", "isha"] }`. */
export type PrayerMarksState = Record<string, PrayerKey[]>;

export const PRAYER_MARKS_STORAGE_KEY = "zikr.prayer-marks.v1";

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isPrayerKey(value: unknown): value is PrayerKey {
  return typeof value === "string" && (PRAYER_KEYS as readonly string[]).includes(value);
}

/**
 * Accepts whatever came out of storage and returns a clean state. A corrupted or hand-edited
 * value degrades to "nothing marked" rather than throwing, because a tracker that crashes the
 * prayer page is worse than a tracker that forgets a day.
 */
export function normalizeMarksState(value: unknown): PrayerMarksState {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const state: PrayerMarksState = {};
  for (const [day, marks] of Object.entries(value as Record<string, unknown>)) {
    if (!DAY_KEY_PATTERN.test(day) || !Array.isArray(marks)) continue;
    const unique = PRAYER_KEYS.filter((prayer) => marks.includes(prayer));
    if (unique.length) state[day] = unique;
  }
  return state;
}

/** The calendar day in the user's own timezone, as `YYYY-MM-DD`. */
export function dayKey(date: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export function marksForDay(state: PrayerMarksState, day: string): PrayerKey[] {
  return state[day] ?? [];
}

export function isMarked(state: PrayerMarksState, day: string, prayer: PrayerKey): boolean {
  return marksForDay(state, day).includes(prayer);
}

/**
 * Marks or unmarks one prayer on one day. Idempotent by construction: the day holds a set, so
 * replaying the same tap (a double click, a restored page, a second tab) cannot double-count.
 */
export function togglePrayerMark(
  state: PrayerMarksState,
  day: string,
  prayer: PrayerKey,
): PrayerMarksState {
  if (!DAY_KEY_PATTERN.test(day) || !isPrayerKey(prayer)) return state;
  const current = marksForDay(state, day);
  const next = current.includes(prayer)
    ? current.filter((entry) => entry !== prayer)
    : PRAYER_KEYS.filter((entry) => entry === prayer || current.includes(entry));
  const copy = { ...state };
  if (next.length) copy[day] = next;
  else delete copy[day];
  return copy;
}

export function shiftDay(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, date + days));
  return shifted.toISOString().slice(0, 10);
}

/**
 * Consecutive days with at least one prayer marked, counting back from today.
 *
 * A day with nothing marked simply ends the run; it does not zero the record the user built
 * before it. When today is still unmarked the run is counted from yesterday, so opening the
 * tracker in the morning does not look like the streak was lost overnight.
 */
export function computeStreak(state: PrayerMarksState, today: string): number {
  const start = marksForDay(state, today).length ? today : shiftDay(today, -1);
  let streak = 0;
  let cursor = start;
  // Bounded so a corrupted state cannot loop: ten years of marks is far beyond any real use.
  for (let guard = 0; guard < 3660; guard += 1) {
    if (!marksForDay(state, cursor).length) break;
    streak += 1;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

/** The last `count` days ending today, newest first, for the small week strip. */
export function recentDayKeys(today: string, count: number): string[] {
  const days: string[] = [];
  for (let index = 0; index < Math.max(0, count); index += 1) {
    days.push(shiftDay(today, -index));
  }
  return days;
}

/** Union of two states. Used when local and stored copies meet, so a replay cannot lose a mark. */
export function mergeMarksStates(left: PrayerMarksState, right: PrayerMarksState): PrayerMarksState {
  const merged: PrayerMarksState = {};
  for (const day of new Set([...Object.keys(left), ...Object.keys(right)])) {
    const marks = PRAYER_KEYS.filter(
      (prayer) => marksForDay(left, day).includes(prayer) || marksForDay(right, day).includes(prayer),
    );
    if (marks.length) merged[day] = marks;
  }
  return merged;
}

export function markedCountForDay(state: PrayerMarksState, day: string): number {
  return marksForDay(state, day).length;
}

// ── the file a user can save before an uninstall, and bring back after ─────────────────────
//
// The marks stay off every server, so the only way to survive an uninstall is a file the user
// keeps themselves. The export carries the marks and nothing else: no account id, no device id,
// no name. Importing it merges, so importing the same file twice cannot double-count a day.

export const PRAYER_MARKS_FILE_FORMAT = "zikr.prayer-marks";
export const PRAYER_MARKS_FILE_VERSION = 1;
/** A decade of five-a-day marks is well under this; anything larger is not one of our files. */
export const PRAYER_MARKS_FILE_MAX_BYTES = 512 * 1024;

export type PrayerMarksFile = {
  format: typeof PRAYER_MARKS_FILE_FORMAT;
  version: number;
  exportedAt: string;
  marks: PrayerMarksState;
};

export type PrayerMarksFileError = "unreadable" | "format" | "version" | "empty" | "too-large";

export function buildMarksExport(
  state: PrayerMarksState,
  exportedAt: string = new Date().toISOString(),
): PrayerMarksFile {
  return {
    format: PRAYER_MARKS_FILE_FORMAT,
    version: PRAYER_MARKS_FILE_VERSION,
    exportedAt,
    marks: normalizeMarksState(state),
  };
}

export function marksExportFileName(day: string): string {
  return `zikr-prayer-marks-${day}.json`;
}

export function parseMarksExport(
  text: string,
): { ok: true; state: PrayerMarksState; days: number } | { ok: false; error: PrayerMarksFileError } {
  if (typeof text !== "string" || text.length === 0) return { ok: false, error: "unreadable" };
  if (text.length > PRAYER_MARKS_FILE_MAX_BYTES) return { ok: false, error: "too-large" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: "unreadable" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { ok: false, error: "format" };
  const file = parsed as Partial<PrayerMarksFile>;
  if (file.format !== PRAYER_MARKS_FILE_FORMAT) return { ok: false, error: "format" };
  const version = Number(file.version);
  if (!Number.isInteger(version) || version < 1 || version > PRAYER_MARKS_FILE_VERSION) {
    return { ok: false, error: "version" };
  }
  const state = normalizeMarksState(file.marks);
  const days = Object.keys(state).length;
  if (!days) return { ok: false, error: "empty" };
  return { ok: true, state, days };
}
