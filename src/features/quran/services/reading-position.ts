/**
 * Where the reader left off, kept on the device.
 *
 * The mushaf is a 604-page book, so the useful thing to remember is not a
 * setting but a place: the last page a person actually read, and the one they
 * pinned to come back to. Both live in localStorage next to the reader's
 * display preferences (type size and night paper) so a return visit opens the
 * book the way it was left.
 */

export type ReadingPosition = {
  page: number;
  juz?: number;
  surah?: string;
  at: number;
};

export type ReaderPrefs = {
  /** Multiplier on the leaf's base type size. */
  scale: number;
  /** Night paper: deep green leaf, cream ink. */
  night: boolean;
};

const POSITION_KEY = "zikr:mushaf:position";
const BOOKMARK_KEY = "zikr:mushaf:bookmark";
const PREFS_KEY = "zikr:mushaf:prefs";

const MIN_SCALE = 0.85;
const MAX_SCALE = 1.5;

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or a full quota: remembering the place is a convenience,
    // never a reason to break the page.
  }
}

function validPage(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 604;
}

export function readPosition(): ReadingPosition | null {
  const value = readJson<ReadingPosition>(POSITION_KEY);
  if (!value || !validPage(value.page)) return null;
  return value;
}

export function savePosition(position: Omit<ReadingPosition, "at">) {
  if (!validPage(position.page)) return;
  writeJson(POSITION_KEY, { ...position, at: Date.now() });
}

export function readBookmark(): ReadingPosition | null {
  const value = readJson<ReadingPosition>(BOOKMARK_KEY);
  if (!value || !validPage(value.page)) return null;
  return value;
}

export function saveBookmark(position: Omit<ReadingPosition, "at">) {
  if (!validPage(position.page)) return;
  writeJson(BOOKMARK_KEY, { ...position, at: Date.now() });
}

export function clearBookmark() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(BOOKMARK_KEY);
  } catch {
    // ignore
  }
}

export function readPrefs(): ReaderPrefs {
  const value = readJson<ReaderPrefs>(PREFS_KEY);
  const scale = typeof value?.scale === "number" && Number.isFinite(value.scale) ? value.scale : 1;
  return {
    scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale)),
    night: Boolean(value?.night),
  };
}

export function savePrefs(prefs: ReaderPrefs) {
  writeJson(PREFS_KEY, {
    scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, prefs.scale)),
    night: prefs.night,
  });
}

export const READER_SCALE_MIN = MIN_SCALE;
export const READER_SCALE_MAX = MAX_SCALE;
export const READER_SCALE_STEP = 0.08;
