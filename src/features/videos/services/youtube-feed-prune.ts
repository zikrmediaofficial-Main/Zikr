/**
 * Which cached channel rows a sync may delete, and which it must leave alone.
 *
 * The cache is an append-only mirror of the channel: the sync upserts what YouTube returned
 * and nothing ever removed a row, so a video that went private or was deleted kept its card on
 * /videos with a thumbnail that answers 404. Two of those were live on the page on 15 Dec.
 *
 * The trap is that "not in this response" is not "gone". The listing is a window (the 24 newest
 * videos from search, or the 15 the public feed carries), so every older row is missing from it
 * while being perfectly alive. And a failed call returns nothing at all, which looks exactly like
 * an empty channel. So absence from the listing only makes a row a candidate, and a candidate is
 * deleted only when YouTube answered the question about that specific video and did not return
 * it. A call that failed, timed out, was throttled, or came back without an items array is
 * cannot-tell, and cannot-tell deletes nothing: one bad afternoon must not empty the feed block.
 */

/** The Data API takes at most 50 ids per videos.list call. */
export const FEED_PRUNE_BATCH_SIZE = 50;

/** Cached rows that the fresh listing did not carry, so worth asking YouTube about. */
export function planFeedPrune(cachedIds: readonly string[], freshIds: ReadonlySet<string>): string[] {
  const seen = new Set<string>();
  const candidates: string[] = [];
  for (const id of cachedIds) {
    if (!id || freshIds.has(id) || seen.has(id)) continue;
    seen.add(id);
    candidates.push(id);
  }
  return candidates;
}

/** Split candidates into the id batches a single videos.list call can carry. */
export function batchFeedPruneCandidates(candidates: readonly string[], batchSize = FEED_PRUNE_BATCH_SIZE): string[][] {
  const size = Number.isFinite(batchSize) && batchSize > 0 ? Math.floor(batchSize) : FEED_PRUNE_BATCH_SIZE;
  const batches: string[][] = [];
  for (let index = 0; index < candidates.length; index += size) {
    batches.push(candidates.slice(index, index + size));
  }
  return batches;
}

/**
 * What a probe of one batch tells us. `availableIds` is the set of ids YouTube returned for the
 * batch; `null` means the answer was not usable (failed call, error envelope, no items array),
 * which is the same as not having asked.
 */
export type FeedPruneProbe =
  | { ok: true; availableIds: readonly string[] }
  | { ok: false; availableIds: null; reason: string };

/** The candidates from one batch that YouTube answered about and did not return. */
export function prunableFromProbe(candidates: readonly string[], probe: FeedPruneProbe): string[] {
  if (!probe.ok || probe.availableIds === null) return [];
  const available = new Set(probe.availableIds);
  return candidates.filter((id) => !available.has(id));
}

/**
 * Read the ids out of a videos.list response, or null when the body cannot be trusted to say
 * anything about the videos asked for.
 */
export function readProbeIds(body: unknown): string[] | null {
  if (!body || typeof body !== "object") return null;
  const items = (body as { items?: unknown }).items;
  if (!Array.isArray(items)) return null;
  const ids: string[] = [];
  for (const item of items) {
    const id = (item as { id?: unknown } | null)?.id;
    if (typeof id === "string" && id) ids.push(id);
  }
  return ids;
}
