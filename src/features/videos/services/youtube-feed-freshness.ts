/**
 * Whether the channel feed we just read is the channel, or a copy of it.
 *
 * On 2026-12-19 the public Atom feed answered with a copy whose newest entry was from
 * 2026-11-25 while the cache held 2026-12-18, and the reader recorded it as a successful
 * sync. The site would have shown a month-old channel and called it current. A stale read
 * that looks current is worse than a failed one, so a copy older than what we already hold
 * is refused, and a copy whose newest entry is hours old is reported as stale rather than
 * as current.
 *
 * Kept free of the Supabase and fetch imports so it can be tested on its own.
 */
export type FeedEntryWithPublishedAt = { publishedAt?: string | null };

/** How long a channel may go without a new upload before the feed is reported as stale rather than current. */
export const FEED_FRESH_FOR_MS = 6 * 60 * 60 * 1000;

/** The newest publish time the feed carries, or null when it carries none. */
export function newestFeedPublishedAt(entries: readonly FeedEntryWithPublishedAt[]): number | null {
  let newest: number | null = null;
  for (const entry of entries) {
    if (!entry.publishedAt) continue;
    const at = Date.parse(entry.publishedAt);
    if (!Number.isFinite(at)) continue;
    if (newest === null || at > newest) newest = at;
  }
  return newest;
}

/** A copy older than what the cache already holds is not this channel. */
export function describeOlderThanCache(
  entries: readonly FeedEntryWithPublishedAt[],
  newestCachedAt: number | null | undefined,
): string | null {
  if (typeof newestCachedAt !== 'number' || !Number.isFinite(newestCachedAt)) return null;
  const newest = newestFeedPublishedAt(entries);
  if (newest === null || newest >= newestCachedAt) return null;
  return `its newest entry is ${new Date(newest).toISOString()} and the cache already holds ${new Date(newestCachedAt).toISOString()}`;
}

export function describeFeedFreshness(
  entries: readonly FeedEntryWithPublishedAt[],
  now: number,
  freshForMs = FEED_FRESH_FOR_MS,
): string | null {
  const newest = newestFeedPublishedAt(entries);
  if (newest === null) return 'no entry in the feed carries a publish time';
  if (now - newest <= freshForMs) return null;
  const hours = Math.round((now - newest) / 3_600_000);
  return `the newest entry in the feed is ${hours}h old (${new Date(newest).toISOString()})`;
}
