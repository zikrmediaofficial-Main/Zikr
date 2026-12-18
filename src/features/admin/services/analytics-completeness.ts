export const ANALYTICS_ROW_LIMITS = { pageViews: 500, auditEvents: 500, videoRequests: 1000 } as const;

/** A query that returned exactly its row limit may have more rows: its totals are lower bounds. */
export function isTruncated(rowCount: number, limit: number): boolean {
  return rowCount >= limit;
}

export function partialSources(input: {
  pageViews: { ok: boolean; count: number };
  auditEvents: { ok: boolean; count: number };
  videoRequests: { ok: boolean; count: number };
  /**
   * Sources whose displayed numbers now come from an exact aggregate.
   *
   * A truncated sample only makes a number a lower bound while the number is the
   * sample's. Once the page views are counted by admin_page_views_daily, the 500
   * rows read for the shape of the chart say nothing about the total, and warning
   * "treat it as a floor" beside a number that is exact is the page contradicting
   * itself in the admin's face.
   */
  exact?: { pageViews?: boolean; videoRequests?: boolean };
}): string[] {
  const partial: string[] = [];
  if (input.pageViews.ok && !input.exact?.pageViews && isTruncated(input.pageViews.count, ANALYTICS_ROW_LIMITS.pageViews)) partial.push("زيارات لوحة التحكم");
  if (input.auditEvents.ok && isTruncated(input.auditEvents.count, ANALYTICS_ROW_LIMITS.auditEvents)) partial.push("نشاط الإدارة");
  if (input.videoRequests.ok && !input.exact?.videoRequests && isTruncated(input.videoRequests.count, ANALYTICS_ROW_LIMITS.videoRequests)) partial.push("أداء القوالب البصرية");
  return partial;
}

/**
 * The period total for the page-view tile, taken from the same aggregate the bars
 * are drawn from.
 *
 * The tile used to come from its own `count(*)` over the same predicate. Two
 * queries at two instants is one page view of daylight between them, and on
 * 18 December 2026 the admin page showed a tile of 1,675 above bars summing to
 * 1,676 - both "exact", disagreeing in the reader's face. Counting once and
 * summing that answer makes the two agree by construction.
 */
export function periodTotalFromBuckets(buckets: Map<number, number> | null): number | null {
  if (!buckets) return null;
  let total = 0;
  for (const views of buckets.values()) total += views;
  return total;
}
