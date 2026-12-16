/**
 * A counter that reports zero must also report what it looked at.
 *
 * On 2026-12-14 the health surface reported `snapshotFallbacks: 0` through a real fallback:
 * `/api/search?q=أبو هريرة` answered from the bundled snapshot at 8.2 s while the counter read
 * clean, because the only caller of `recordHadithSnapshotFallback` was the book-listing read and
 * the search path never called it. A zero with no denominator is not evidence of health; it is
 * evidence that nothing was counted. It cost most of a morning.
 *
 * So this module reports three things together: how many reads were attempted, how many fell
 * back, and which paths the counter actually covers. `attempts: 0, snapshotFallbacks: 0` reads
 * as "nothing ran", which is the truth, instead of "everything is fine", which is not.
 *
 * The rule, for the next instrument: a check that can report clean must report what it looked
 * at. A counter that can report zero must report its denominator.
 */
type HadithSnapshotFallback = { at: string; book: string; reason: string };

let attempts = 0;
let snapshotFallbacks = 0;
let lastSnapshotFallback: HadithSnapshotFallback | null = null;

/** What this counter covers. Named so the health surface cannot imply more than it counts. */
const COVERS = [
  "the book-listing read (getHadithBook)",
  "the hadith search (searchHadith): database read and snapshot fallback",
].join("; ");

export function recordHadithReadAttempt(): void {
  attempts += 1;
}

export function recordHadithSnapshotFallback(book: string, reason: string): void {
  snapshotFallbacks += 1;
  lastSnapshotFallback = { at: new Date().toISOString(), book, reason };
}

export function hadithFallbackHealth(): {
  attempts: number;
  snapshotFallbacks: number;
  lastSnapshotFallback: HadithSnapshotFallback | null;
  covers: string;
} {
  return { attempts, snapshotFallbacks, lastSnapshotFallback, covers: COVERS };
}

/** Tests only: the counter is process state and must not leak between cases. */
export function resetHadithFallbackHealth(): void {
  attempts = 0;
  snapshotFallbacks = 0;
  lastSnapshotFallback = null;
}
