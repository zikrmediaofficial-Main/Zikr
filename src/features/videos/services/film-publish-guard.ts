/**
 * One film, one publish, per platform.
 *
 * The queue row carries two records of what has already gone out: the
 * `completed_platforms` column, and `metadata.platformResults`, which the publisher writes per
 * platform with `ok` and, when the provider returns one, a `remoteId`.
 *
 * `completed_platforms` is derived from `platformResults` - and until this module existed the
 * derivation demanded a non-empty `remoteId` as well as `ok === true`. A platform that answered
 * "published" without handing back an id was therefore not counted as published, the row stayed
 * eligible, and the next pass uploaded the same film again. Layl episode 4 went to YouTube on
 * three consecutive days this way: one request row, one queue row, three uploads.
 *
 * The rule here is the one the rest of the factory already follows: when the evidence says a film
 * went out, it went out. A result with `ok: true` and no id is still a result - an upload we cannot
 * name is not an upload we may repeat, because repeating it is the failure the owner sees and the
 * unnamed upload is only a bookkeeping gap.
 *
 * The refusal is never silent: `filmPublishRefusal` names the row that blocks it, so the queue can
 * record why a platform was skipped instead of looking like a row that never ran.
 */

export type PlatformResult = Record<string, unknown> & { ok?: unknown };

export type QueueRowPublishState = {
  /** The queue row's id, used in every refusal sentence so a reader can open the row. */
  id?: string | null;
  status?: string | null;
  target_platforms?: readonly string[] | null;
  /** Derived by the caller from the same metadata, when it has already done that work. */
  completed_platforms?: readonly string[] | null;
  metadata?: Record<string, unknown> | null;
};

/** The platforms this queue row knows how to publish to. Anything else is not a target. */
export const PUBLISH_PLATFORMS = ["youtube", "facebook_reels", "facebook", "tiktok"] as const;

export function platformResultsOf(row: Pick<QueueRowPublishState, "metadata">): Record<string, PlatformResult> {
  const results = row.metadata?.platformResults;
  if (!results || typeof results !== "object" || Array.isArray(results)) return {};
  return results as Record<string, PlatformResult>;
}

/**
 * Every platform this row has already published to.
 *
 * The union of the two records, never one of them: the column is derived from the metadata and can
 * be absent on a row written before the derivation existed, and the metadata can be absent on a row
 * whose column was set by an older writer.
 *
 * `ok === true` is the test. The remote id is recorded when the provider returns one and is not
 * required here, which is the difference that closes the repeat-upload path.
 */
export function publishedPlatforms(row: QueueRowPublishState): string[] {
  const published = new Set<string>();
  for (const platform of row.completed_platforms ?? []) {
    const value = typeof platform === "string" ? platform.trim() : "";
    if (value) published.add(value);
  }
  for (const [platform, result] of Object.entries(platformResultsOf(row))) {
    if (!(PUBLISH_PLATFORMS as readonly string[]).includes(platform)) continue;
    if (!result || typeof result !== "object" || Array.isArray(result)) continue;
    if (result.ok === true) published.add(platform);
  }
  return [...published];
}

/**
 * The platforms still owed by this row, in the row's own order.
 *
 * Empty means the row has nothing left to do and must not be offered to a publisher again.
 */
export function pendingPlatforms(row: QueueRowPublishState): string[] {
  const published = new Set(publishedPlatforms(row));
  const targets = (row.target_platforms ?? [])
    .map((platform) => (typeof platform === "string" ? platform.trim() : ""))
    .filter(Boolean);
  return [...new Set(targets)].filter((platform) => !published.has(platform));
}

/** True when the row has at least one target and every one of them has already published. */
export function isFullyPublished(row: QueueRowPublishState): boolean {
  const targets = (row.target_platforms ?? []).filter(Boolean);
  return targets.length > 0 && pendingPlatforms(row).length === 0;
}

/**
 * The sentence a refusal carries, or null when there is nothing to refuse.
 *
 * It names the row, because "already published" on its own sends the next reader looking for which
 * upload it means - and the row is where the platform id lives.
 */
export function filmPublishRefusal(row: QueueRowPublishState, platform: string): string | null {
  const wanted = String(platform ?? "").trim();
  if (!wanted) return null;
  if (!publishedPlatforms(row).includes(wanted)) return null;
  const where = row.id ? `queue row ${row.id}` : "a queue row with no id";
  return `${wanted} was already published by ${where}; the film is not uploaded a second time.`;
}

/**
 * The platforms whose publish is recorded only as `ok: true` with no remote id.
 *
 * This is the set that used to be re-uploaded. It is reported rather than acted on, because the
 * answer is to stop repeating the upload, not to repair the row by publishing again.
 */
export function platformsPublishedWithoutId(row: QueueRowPublishState): string[] {
  return Object.entries(platformResultsOf(row))
    .filter(([platform, result]) => {
      if (!(PUBLISH_PLATFORMS as readonly string[]).includes(platform)) return false;
      if (!result || typeof result !== "object" || Array.isArray(result)) return false;
      if (result.ok !== true) return false;
      return !(typeof result.remoteId === "string" && result.remoteId.trim().length > 0);
    })
    .map(([platform]) => platform);
}
