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
  const reason = `${params.length} page(s) would have been prerendered from fallback data after a failed read of ${failed.join(", ")}`;
  skipped.push({ route, reason });
  console.warn(`[prerender] ${route}: not prerendering, the published read failed; ${params.length} page(s) will render on demand`);
  annotatePrerenderSkip(route, reason);
  return [];
}

/**
 * Say it where a person is looking.
 *
 * The warning above goes into a build log that runs to thousands of lines and is read only after
 * something else has already gone wrong. A GitHub annotation lands on the run summary and on the
 * pull request, so a route that stopped prerendering is visible without opening the log.
 *
 * This is the only signal there can be: a route that cannot prerender is not a failed build, so
 * nothing turns red. The annotation per route and the block at the end of the run are what make
 * the difference between a build that lost 40 pages and one that lost none.
 */
function annotatePrerenderSkip(route: string, reason: string): void {
  if (process.env.GITHUB_ACTIONS !== "true") return;
  const escape = (value: string) => value.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  console.warn(
    `::warning title=Not prerendered: ${escape(route)}::${escape(reason)}. Every request for this route is a Worker render, and on the Workers Free plan a render that needs more than 10 ms of CPU is killed as error 1102.`,
  );
}

export function prerenderSkipReport(): { skippedRoutes: number; pages: number; routes: { route: string; reason: string }[] } {
  return { skippedRoutes: skipped.length, pages: skipped.length, routes: [...skipped] };
}

/** Test seam: forget everything recorded so far. */
export function resetPrerenderSafety(): void {
  failures.length = 0;
  skipped.length = 0;
}

/**
 * The block printed once, at the end of the build.
 *
 * It names every route rather than counting them, because the count was the whole of the old
 * summary and a count of 41 tells a reader nothing they can act on: which pages, and why, is what
 * a fix needs. Pure and exported so a test can read the text without a build.
 */
export function formatPrerenderSkipSummary(): string | null {
  if (skipped.length === 0) return null;
  const routes = [...skipped].sort((a, b) => a.route.localeCompare(b.route));
  return [
    `[prerender] ===== ${skipped.length} route(s) were NOT prerendered: their published read failed =====`,
    ...routes.map((item) => `[prerender]   ${item.route}: ${item.reason}`),
    "[prerender] Every route above renders on the Worker for every request. On the Workers Free plan a render that needs more than 10 ms of CPU is killed and the reader gets error 1102, so this list is the build's own account of which pages will be expensive.",
    "[prerender] None of this fails the build, which is why it is printed here and annotated per route above.",
  ].join("\n");
}

// One block at the end of the build, so the run says which routes took the on-demand path even
// when nobody reads the per-route warnings.
// Guarded because this module is imported from the shared Supabase client, which the browser
// bundle also pulls in; there is no build to report on in a browser.
if (typeof process !== "undefined" && typeof process.once === "function") {
  process.once("exit", () => {
    const summary = formatPrerenderSkipSummary();
    if (summary) console.warn(summary);
  });
}
