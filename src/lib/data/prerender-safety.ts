/**
 * A page whose build-time read failed is not prerendered; it renders on demand instead.
 *
 * The build prerenders about 1,750 pages, and each one reads published content. On 2026-12-13 the
 * runner's path to the database failed 384 times during that step and every one of those pages was
 * still written to the static output, carrying the repo's fallback data instead of the published
 * record. The deploy went green. The fallback mirrors the published rows, so no page check can see
 * the difference, and `stale-while-revalidate` lets the edge serve the frozen copy for thirty days.
 *
 * So a failed read is now a decision, not a silent substitution: the route returns no params for
 * that page, Next renders it at the Worker on first request (the Worker reaches the database; it is
 * the runner that does not), and the build says how many pages took that path.
 *
 * This module holds the counter and the report. `restRequest` in src/lib/supabase/server.ts marks a
 * failure, and a generateStaticParams takes a mark before its read and asks whether anything failed
 * after it.
 */

const failures: { path: string; at: number }[] = [];
const skipped: { route: string; reason: string }[] = [];

/** Called by the database client when a read has exhausted its attempts. */
export function notePublishedReadFailure(path: string): void {
  failures.push({ path, at: Date.now() });
}

/** Take one of these before a read, and pass it to `skipPrerenderWhenReadFailed`. */
export function readFailureMark(): number {
  return failures.length;
}

export interface PrerenderDecision<T> {
  params: T[];
  skipped: boolean;
}

/**
 * The params to prerender: all of them when the read succeeded, none when it did not.
 *
 * Returning none is the whole point. An empty list means the route has no prerendered pages, so the
 * first request renders one at the Worker, where the database is reachable. Prerendering a page
 * whose read failed is how fallback content got frozen into a build.
 */
export function skipPrerenderWhenReadFailed<T>(route: string, mark: number, params: T[]): T[] {
  if (failures.length === mark) return params;
  const failed = failures.slice(mark).map((item) => item.path).slice(0, 3);
  skipped.push({ route, reason: `${params.length} page(s) would have been prerendered from fallback data after a failed read of ${failed.join(", ")}` });
  console.warn(`[prerender] ${route}: not prerendering, the published read failed; ${params.length} page(s) will render on demand`);
  return [];
}

export function prerenderSkipReport(): { skippedRoutes: number; pages: number; routes: { route: string; reason: string }[] } {
  return { skippedRoutes: skipped.length, pages: skipped.length, routes: [...skipped] };
}

/** Test seam: forget everything recorded so far. */
export function resetPrerenderSafety(): void {
  failures.length = 0;
  skipped.length = 0;
}

// One line at the end of the build, so the run says how many routes took the on-demand path even
// when nobody reads the per-route warnings.
// Guarded because this module is imported from the shared Supabase client, which the browser
// bundle also pulls in; there is no build to report on in a browser.
if (typeof process !== "undefined" && typeof process.once === "function") {
  process.once("exit", () => {
    if (skipped.length === 0) return;
    console.warn(`[prerender] ${skipped.length} route(s) were not prerendered because their published read failed; those pages render on demand.`);
  });
}
