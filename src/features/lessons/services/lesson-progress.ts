"use client";

/**
 * Which lessons a person has actually finished, kept on the device.
 *
 * The track is a ladder: every lesson builds on the one before it, so the
 * useful thing to remember is the rung, not a score. A lesson counts as done
 * when its five checks are answered, and the score is kept only so the lesson
 * can show what was missed. Nothing here is an account: the progress stays in
 * localStorage next to the reader's own preferences, and clearing the browser
 * clears it.
 */

export type LessonProgressEntry = {
  /** Correct answers out of total, from the lesson's five checks. */
  score: number;
  total: number;
  /** When the lesson was finished, epoch milliseconds. */
  at: number;
};

/** track slug → lesson slug → entry */
export type LessonProgress = Record<string, Record<string, LessonProgressEntry>>;

const STORAGE_KEY = "zikr:lessons:progress";

function isEntry(value: unknown): value is LessonProgressEntry {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.score === "number" &&
    typeof row.total === "number" &&
    typeof row.at === "number"
  );
}

export function readLessonProgress(): LessonProgress {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const clean: LessonProgress = {};
    for (const [track, lessons] of Object.entries(parsed as Record<string, unknown>)) {
      if (!lessons || typeof lessons !== "object" || Array.isArray(lessons)) continue;
      const rows: Record<string, LessonProgressEntry> = {};
      for (const [slug, entry] of Object.entries(lessons as Record<string, unknown>)) {
        if (isEntry(entry)) rows[slug] = entry;
      }
      if (Object.keys(rows).length > 0) clean[track] = rows;
    }
    return clean;
  } catch {
    return {};
  }
}

/**
 * Records a finished lesson and returns the whole updated map, so a caller can
 * update its own state from the same write instead of re-reading storage.
 */
export function markLessonComplete(
  track: string,
  slug: string,
  score: number,
  total: number,
): LessonProgress {
  const current = readLessonProgress();
  const previous = current[track]?.[slug];
  const entry: LessonProgressEntry = {
    // A later attempt only replaces the record when it is not worse, so a
    // second pass cannot quietly lower a finished lesson.
    score: previous ? Math.max(previous.score, score) : score,
    total,
    at: Date.now(),
  };
  const next: LessonProgress = {
    ...current,
    [track]: { ...(current[track] ?? {}), [slug]: entry },
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // A full or blocked storage keeps the lesson usable; progress is a bonus.
  }
  return next;
}

export function completedCount(progress: LessonProgress, track: string): number {
  return Object.keys(progress[track] ?? {}).length;
}
