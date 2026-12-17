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
