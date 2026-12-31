/**
 * Who counts as a promise when the YouTube quota is spent, and who may be deferred.
 *
 * A deferred YouTube leg is created with its scheduled_at ON the next quota-day boundary, and the
 * partition that decides who waits asks whether a row is due after now and BEFORE the window closes.
 * A row sitting exactly on the boundary is therefore backlog by construction and can never become a
 * promise. Only backlog is deferred, and the backlog budget is max(0, remaining - slotsStillAhead) -
 * which with five slots a day against a five-upload cap is zero every day. So the leg was pushed one
 * day at a time, for ever, while the stall guard read it as correctly deferred: a film that had
 * already waited a day lost every race to a film that had waited none.
 *
 * These two predicates are the fix, and they live together in a module with no imports so the rule can
 * be asserted without a database. Both callers - the partition below and the count that reserves the
 * uploads - ask countsTowardSlotsAhead(), so they cannot disagree about a leg again.
 */

/** Whether this row is the YouTube leg of a film whose YouTube upload was deferred. */
export function isYoutubeLeg(row: { metadata?: unknown }): boolean {
  const metadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
    ? (row.metadata as Record<string, unknown>)
    : {};
  return typeof metadata.youtubeLegOf === "string" && metadata.youtubeLegOf.trim().length > 0;
}

/**
 * Whether this row is one of the uploads the schedule has promised, so the reservation covers it.
 *
 * A leg counts even when its time is exactly the window's end, because that is where the planner put
 * it. Everything else has to fall strictly inside the window, which is the rule the reservation has
 * always used.
 */
export function countsTowardSlotsAhead(
  row: { scheduled_at: string | null; metadata?: unknown },
  now: Date,
  windowEndsAt: Date,
): boolean {
  const due = row.scheduled_at ? Date.parse(row.scheduled_at) : Number.NaN;
  if (!Number.isFinite(due) || due <= now.getTime()) return false;
  if (isYoutubeLeg(row)) return due <= windowEndsAt.getTime();
  return due < windowEndsAt.getTime();
}

/**
 * Split the rows a deferral is considering into the backlog and the slots still to come.
 *
 * Pure, so the split can be asserted without a database: a row the schedule has promised is a slot
 * and must never be deferred for quota - including a leg sitting on the window boundary, which is
 * where a deferred upload lands and where it used to starve. Everything else - no time at all, a time
 * already past, or a time inside the window - follows the ordinary rule.
 */
export function partitionYoutubeDeferralCandidates<T extends { scheduled_at: string | null; metadata?: unknown }>(
  rows: readonly T[],
  now: Date,
  quotaDayEndsAt: Date,
): { backlog: T[]; slots: T[] } {
  const backlog: T[] = [];
  const slots: T[] = [];
  for (const row of rows) {
    if (countsTowardSlotsAhead(row, now, quotaDayEndsAt)) slots.push(row);
    else backlog.push(row);
  }
  return { backlog, slots };
}
