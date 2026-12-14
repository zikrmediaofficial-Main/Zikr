/**
 * A fallback that fires silently will fire forever.
 *
 * On 2026-12-14 /hadith/abudawud?page=1 was served from the bundled snapshot instead of the
 * database, and nothing anywhere said so except a wrong number in the header. The cause was
 * measured afterwards: the listing query took 1,331ms with a top-N sort over 4,041 rows,
 * because nothing indexed `(book_id, published, hadith_sort, hadith_number)`. With the index
 * it takes 27ms. A slow query was quietly becoming a content problem.
 *
 * So every snapshot fallback is counted and dated here, and the health surface reports it. The
 * counter is per isolate and resets on a cold start: that is enough to see a fallback that is
 * happening now, which is what this is for. It is not an audit log.
 */
type HadithSnapshotFallback = { at: string; book: string; reason: string };

let snapshotFallbacks = 0;
let lastSnapshotFallback: HadithSnapshotFallback | null = null;

export function recordHadithSnapshotFallback(book: string, reason: string): void {
  snapshotFallbacks += 1;
  lastSnapshotFallback = { at: new Date().toISOString(), book, reason };
}

export function hadithFallbackHealth(): { snapshotFallbacks: number; lastSnapshotFallback: HadithSnapshotFallback | null } {
  return { snapshotFallbacks, lastSnapshotFallback };
}

/** Tests only: the counter is process state and must not leak between cases. */
export function resetHadithFallbackHealth(): void {
  snapshotFallbacks = 0;
  lastSnapshotFallback = null;
}
