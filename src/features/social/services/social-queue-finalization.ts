/**
 * When a queued row has already published, and what the queue should say about it.
 *
 * Row 76fb0d14 uploaded to YouTube on 10 December (remoteId rNWieog81o8) and stayed `status: queued` for
 * weeks. Nothing was wrong with the upload: every target platform had a confirmed delivery. The row was
 * stuck because the publisher's candidate filter drops a row whose platforms have all succeeded - there is
 * nothing left to attempt - so the recovery branch that marks such a row published could never be reached.
 * A queued row that has published reserves quota for work that already happened, and every later job that
 * trusts the queue pays for it again.
 *
 * So the sweep looks for exactly that state and closes it. The rule is deliberately narrow: every target
 * platform must carry a confirmed remote id. One platform pending, one ambiguous, one failed - all of those
 * are still work, and closing them would hide a real publish that has not happened.
 */

export type DeliveredPlatformResult = { ok?: unknown; remoteId?: unknown };

export type FinalizableQueueRow = {
  id: string;
  status: string | null | undefined;
  published_at?: string | null;
  target_platforms?: readonly string[] | null;
  metadata?: Record<string, unknown> | null;
};

export type QueueFinalization = {
  /** The instant the row should record as its publish time. */
  publishedAt: string;
  /** The platforms that were already delivered, for the record. */
  platforms: string[];
};

function deliveredRemoteId(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const result = value as DeliveredPlatformResult;
  if (result.ok !== true) return null;
  const remoteId = typeof result.remoteId === "string" ? result.remoteId.trim() : "";
  return remoteId.length > 0 ? remoteId : null;
}

/**
 * The publish record for a queued row that has already published on every target, or null.
 *
 * A row with no `platformResults` at all is left alone: an empty record is not evidence of a delivery.
 */
export function deliveredQueueFinalization(
  row: FinalizableQueueRow,
  now: Date = new Date(),
): QueueFinalization | null {
  if (String(row.status ?? "") !== "queued") return null;
  const targets = Array.isArray(row.target_platforms)
    ? row.target_platforms.filter((platform): platform is string => typeof platform === "string" && platform.trim().length > 0)
    : [];
  if (targets.length === 0) return null;
  const results = row.metadata?.platformResults;
  if (!results || typeof results !== "object" || Array.isArray(results)) return null;
  const record = results as Record<string, unknown>;
  const delivered = targets.filter((platform) => deliveredRemoteId(record[platform]) !== null);
  if (delivered.length !== targets.length) return null;
  const existing = typeof row.published_at === "string" && Number.isFinite(Date.parse(row.published_at))
    ? row.published_at
    : now.toISOString();
  return { publishedAt: existing, platforms: delivered };
}
