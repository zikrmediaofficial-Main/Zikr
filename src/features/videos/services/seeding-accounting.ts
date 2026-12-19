/**
 * The seeder's own arithmetic: what it attempted, what it produced, what it explained.
 *
 * On 2026-12-19 the morning dispatch attempted four slots - the programme maps to four modes,
 * quran, dua, quran, dua - and three films came out. The fourth left no trace anywhere: no
 * request row, and no row in video_branch_skips either, so the control centre had nothing to
 * show and the only symptom was a count that was one short. That is the failure this catches.
 *
 * The rule is not "call the skip recorder in more places". It is that a slot which ends any way
 * other than a request or a recorded reason is a hole, and the run should refuse to finish
 * quietly with a hole in it.
 */
export type SeedingAccounting = {
  /** Slots the seeder decided to attempt this run. */
  attempted: number;
  /** Requests the loop created. */
  requests: number;
  /** Skips the loop recorded, with a reason. */
  skips: number;
};

export function describeSeedingAccountingGap(accounting: SeedingAccounting): string | null {
  const attempted = Math.max(0, Math.trunc(Number(accounting.attempted) || 0));
  const requests = Math.max(0, Math.trunc(Number(accounting.requests) || 0));
  const skips = Math.max(0, Math.trunc(Number(accounting.skips) || 0));
  const accounted = requests + skips;
  if (accounted === attempted) return null;
  if (accounted > attempted) {
    return `Seeding accounting: ${attempted} slot(s) attempted but ${requests} request(s) and ${skips} skip(s) were recorded.`;
  }
  const missing = attempted - accounted;
  return `Seeding accounting: ${attempted} slot(s) attempted, ${requests} request(s) and ${skips} skip(s) recorded; ${missing} slot(s) ended without a request and without a reason.`;
}

/**
 * Whether a branch that threw failed because the world is broken or because this subject is not
 * usable today.
 *
 * The distinction decides whether the seeder records a skip and carries on, or stops. Getting it
 * wrong in the generous direction is the dangerous one: with a database outage, recording four
 * skips would satisfy the arithmetic and present a run that made nothing as a run that accounted
 * for everything.
 */
const SEEDING_INFRASTRUCTURE_FAULT =
  /(fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|network error|57014|statement timeout|HTTP 5\d\d|responded 5\d\d|\b5\d\d\b|JWT|permission denied|invalid api key|service role|supabase|rate limit|quota exceeded)/i;

export function isSeedingInfrastructureFault(error: unknown): boolean {
  const name = error instanceof Error ? error.name : "";
  if (name === "AbortError" || name === "TimeoutError") return true;
  const message = error instanceof Error ? error.message : String(error);
  return SEEDING_INFRASTRUCTURE_FAULT.test(message);
}

/**
 * A skip recorder that counts what it records.
 *
 * The count is what the arithmetic above needs, and it must not be able to call itself: the first
 * version of this was a wrapper in the worker that a find-and-replace turned into a call to itself,
 * so every recorded skip recursed until the stack died and seeding failed on the 09:20Z dispatch of
 * 2026-12-19. Written this way the wrapper has no name to call but the one it was given.
 */
export function createSkipRecorder<T>(record: (input: T) => Promise<void>) {
  let count = 0;
  const recordSkip = async (input: T): Promise<void> => {
    count += 1;
    await record(input);
  };
  return { recordSkip, skipped: () => count };
}
