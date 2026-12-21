/**
 * One answer to one question: is the database there?
 *
 * On 2026-12-21 the project was restricted, and the public search path asked the database twice per
 * cold query - once for the content index and once inside the Quran's own verse search. Each read
 * pays its own failure, so skipping one and paying the other buys much less than it looks. This
 * module holds the single condition both reads check, so the flag and the breaker cannot drift apart
 * the first time somebody changes one of them.
 *
 * Two things say the database is not there:
 *
 * - the deployment says so (`SEARCH_INDEX_DISABLED`), because the restriction is known to last until
 *   the cycle resets and no read can succeed in the meantime;
 * - or a read failed recently, which the breaker remembers for a short window.
 *
 * The window is short on purpose: when the database comes back the first query after it starts trying
 * again, and the only cost of being wrong is one more timeout every thirty seconds.
 */

const FAILURE_WINDOW_MS = 30_000;
let unavailableUntil = 0;

/** True when a database read cannot succeed and should not be attempted. */
export function databaseReadsDisabled(): boolean {
  if (process.env.SEARCH_INDEX_DISABLED === "true") return true;
  return Date.now() < unavailableUntil;
}

/** Remember that a read failed, so the next one inside the window is not attempted. */
export function markDatabaseUnavailable(windowMs: number = FAILURE_WINDOW_MS): void {
  unavailableUntil = Date.now() + windowMs;
}

/** Clear the window. Exported for the test that proves a remembered failure skips the read. */
export function resetDatabaseAvailability(): void {
  unavailableUntil = 0;
}
