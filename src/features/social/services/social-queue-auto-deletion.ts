import { getLocalSocialQueueDeletionBlockers } from "./platform-availability";

/**
 * Automatic removal of stuck failed queue rows.
 *
 * The owner asked for nothing to stay stuck (47278369, 47290609), so a failed row
 * that is provably safe to delete is removed by the social worker once it has been
 * sitting for a day. Safety is exactly the rule the owner's button uses: the row
 * must be fully failed, every target platform must carry a definite failure with a
 * non-empty error and no remote id, and no platform may require reconciliation.
 * Anything partial, successful, ambiguous or missing platform data is kept.
 */
export const AUTO_DELETE_SAFE_FAILED_AFTER_HOURS = 24;
export const AUTO_DELETE_SAFE_FAILED_BATCH_LIMIT = 50;
export const AUTO_DELETE_SAFE_FAILED_SCAN_LIMIT = 200;

export type AutoDeletableQueueRow = {
  id: string;
  title?: string | null;
  status: string;
  target_platforms?: string[] | null;
  metadata?: Record<string, unknown> | null;
  updated_at?: string | null;
};

export function selectAutoDeletableSafeFailedRows<T extends AutoDeletableQueueRow>(
  rows: readonly T[] | null | undefined,
  options: { now: Date | string | number; olderThanHours?: number; limit?: number },
): T[] {
  const nowMs = new Date(options.now).getTime();
  const olderThanHours = options.olderThanHours ?? AUTO_DELETE_SAFE_FAILED_AFTER_HOURS;
  const limit = Math.max(0, options.limit ?? AUTO_DELETE_SAFE_FAILED_BATCH_LIMIT);
  if (!Number.isFinite(nowMs)) throw new Error("Automatic queue deletion needs a valid current time.");
  const cutoffMs = nowMs - olderThanHours * 60 * 60 * 1000;

  const eligible: Array<{ row: T; updatedAtMs: number }> = [];
  for (const row of rows ?? []) {
    if (getLocalSocialQueueDeletionBlockers(row as never).length > 0) continue;
    const updatedAtMs = typeof row.updated_at === "string" ? Date.parse(row.updated_at) : Number.NaN;
    // A row without a readable version cannot be deleted with an optimistic check.
    if (!Number.isFinite(updatedAtMs) || updatedAtMs > cutoffMs) continue;
    eligible.push({ row, updatedAtMs });
  }
  eligible.sort((left, right) => left.updatedAtMs - right.updatedAtMs);
  return eligible.slice(0, limit).map((entry) => entry.row);
}
