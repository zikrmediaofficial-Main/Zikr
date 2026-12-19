/**
 * Which set of sitemap entries to serve, decided from counts alone.
 *
 * Pure and separate from the builder so it can be asserted without a database, a React renderer or a
 * Worker: the decision is the part that must never be wrong, and it is the part a test can pin.
 *
 * The artefact is a FLOOR, not a replacement. While the live build is healthy it wins, so a page
 * unpublished disappears from the sitemap on the next revalidate. The trade, deliberate and recorded
 * here so it is not later found as a bug: a page unpublished while the database is restricted stays in
 * the sitemap until the window ends, because the artefact cannot know it is gone. A stale URL costs a
 * crawler one 404; a missing one costs the page.
 */

/**
 * How much shorter a live build may be than the artefact before the artefact is served instead.
 *
 * Not an equality test: the two are taken at different times, so a handful of pages published after
 * the last bake is normal and must not flip the route onto the artefact. A collapse - an empty read, or
 * a restricted database answering with only the rows it may show - is what this catches.
 */
export const SITEMAP_FLOOR_RATIO = 0.9;

export type SitemapSource = "live" | "baked" | "none";

export type SitemapChoice = {
  source: SitemapSource;
  /** The count the live build had to reach to be served. Zero when there is no artefact. */
  floor: number;
  /** Why this source was chosen, in words the log can carry unchanged. */
  reason: string;
};

export function chooseSitemapSource(input: { liveCount: number | null; bakedCount: number | null }): SitemapChoice {
  const { liveCount, bakedCount } = input;
  const hasBaked = typeof bakedCount === "number" && bakedCount > 0;

  if (liveCount === null) {
    return hasBaked
      ? { source: "baked", floor: 0, reason: `the live build threw or was unreadable; serving the baked artefact (${bakedCount} entries)` }
      : { source: "none", floor: 0, reason: "the live build threw and there is no baked artefact" };
  }

  if (!hasBaked) {
    return { source: "live", floor: 0, reason: `no baked artefact; serving the live build (${liveCount} entries)` };
  }

  const floor = Math.floor(bakedCount * SITEMAP_FLOOR_RATIO);
  if (liveCount < floor) {
    return {
      source: "baked",
      floor,
      reason: `the live build returned ${liveCount} entries, below the floor of ${floor} set by the baked artefact (${bakedCount}); serving the artefact`,
    };
  }
  return { source: "live", floor, reason: `the live build returned ${liveCount} entries, at or above the floor of ${floor}; serving it` };
}
