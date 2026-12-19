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
