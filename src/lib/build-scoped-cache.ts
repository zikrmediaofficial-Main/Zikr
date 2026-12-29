/**
 * A memo that exists only while a production build is running.
 *
 * A prerendered detail page reads its own row, and then reads it again: the route's layout
 * fetches the title, the page fetches the whole row, metadata resolves before the page does, and
 * each locale renders the route on its own. Measured on 2026-12-17 against a corpus of 104
 * published videos, one heavy build issued about ten single-row reads per item - roughly 1,000
 * requests a build that a cache of 440 rows would have answered once each.
 *
 * `cache()` from React cannot help across those boundaries: it dedupes inside one render, and
 * these are separate renders. `unstable_cache` would help but it outlives the build and changes
 * what a route may serve, which is not a trade this file is allowed to make.
 *
 * So this is deliberately narrow:
 *   - it is inert unless `NEXT_PHASE` says a production build is running, so production code
 *     paths get exactly the behaviour they had before;
 *   - it keeps an in-flight request only until that request settles, then removes it. This
 *     collapses simultaneous prerender reads without retaining a promise across requests or
 *     changing Worker isolate lifetime;
 *   - ordinary failed reads are not stored, so a transient failure can be retried;
 *   - the one exception is Supabase REST HTTP 402: it is a non-retryable quota refusal,
 *     so the same key is remembered as a refusal for this build only. The error is still
 *     thrown to every caller; no fallback data is invented and no later build is affected.
 *
 * It is not a general-purpose cache and must not become one. If something needs a value to
 * survive the build, that is a different change with different questions.
 */

const BUILD_PHASE = "phase-production-build";

function isBuilding(): boolean {
  return process.env.NEXT_PHASE === BUILD_PHASE;
}

const store = new Map<string, unknown>();
// In-flight promises exist only during an active production build and are removed
// as soon as their load settles. The runtime path never reads or writes this map.
const inFlight = new Map<string, Promise<unknown>>();
// A quota denial is stable for the remainder of one build. Remember only its message,
// not a promise or a data value, so every matching route fails closed without re-hitting
// Supabase. This map is never consulted outside phase-production-build.
const quotaRefusals = new Map<string, string>();

/**
 * One entry per request shape, with the slug value masked, so 104 videos report as one line
 * rather than 104. This is what makes "it covers the families by construction" a fact a build
 * prints instead of a property of the matcher someone has to trust.
 */
export type BuildScopedShapeStat = {
  shape: string;
  reads: number;
  stored: number;
  hits: number;
};

const shapes = new Map<string, BuildScopedShapeStat>();
let exitReportInstalled = false;

function shapeOf(key: string): string {
  // `anon /rest/v1/videos?select=...&slug=eq.<value>&limit=1` -> `...&slug=eq.*&limit=1`
  return key.replace(/slug=eq\.[^&]*/g, "slug=eq.*");
}

function noteShape(key: string, hit: boolean): void {
  const shape = shapeOf(key);
  const stat = shapes.get(shape) ?? { shape, reads: 0, stored: 0, hits: 0 };
  stat.reads += 1;
  if (hit) stat.hits += 1;
  else stat.stored += 1;
  shapes.set(shape, stat);
}

/**
 * Print one line per shape when the build process exits. A build may run several worker
 * processes, so the line carries the pid and each process reports its own share; the shapes are
 * what matter, and a family that never appears is a family the matcher does not cover.
 */
function installExitReport(): void {
  if (exitReportInstalled) return;
  exitReportInstalled = true;
  process.once("exit", () => {
    if (process.env.ZIKR_BUILD_CACHE_REPORT === "0") return;
    const rows = buildScopedCacheReport();
    if (!rows.length) return;
    for (const row of rows) {
      console.log(
        `[build-cache] pid=${process.pid} reads=${row.reads} stored=${row.stored} hits=${row.hits} shape=${row.shape}`
      );
    }
    const reads = rows.reduce((sum, row) => sum + row.reads, 0);
    const stored = rows.reduce((sum, row) => sum + row.stored, 0);
    console.log(
      `[build-cache] pid=${process.pid} shapes=${rows.length} reads=${reads} stored=${stored} saved=${reads - stored}`
    );
  });
}

/** The per-shape summary, busiest first. Also the seam the test reads. */
export function buildScopedCacheReport(): BuildScopedShapeStat[] {
  return [...shapes.values()].sort((left, right) => right.reads - left.reads);
}

export async function buildScopedFetch<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (!isBuilding()) return load();

  installExitReport();

  if (store.has(key)) {
    noteShape(key, true);
    return store.get(key) as T;
  }

  const quotaRefusal = quotaRefusals.get(key);
  if (quotaRefusal) {
    noteShape(key, true);
    throw new Error(quotaRefusal);
  }

  const existing = inFlight.get(key);
  if (existing) {
    noteShape(key, true);
    return existing as Promise<T>;
  }

  noteShape(key, false);
  const request = Promise.resolve().then(load);
  inFlight.set(key, request);
  try {
    const value = await request;
    // Only a resolved read is remembered as data.
    store.set(key, value);
    return value;
  } catch (error) {
    // Supabase returns HTTP 402 when a project quota is exhausted. Retrying that
    // same public read for every prerendered route cannot succeed and compounds
    // the incident. Remember the rejection only for this build process.
    if (error instanceof Error && /^Supabase REST 402:/.test(error.message)) {
      quotaRefusals.set(key, error.message);
    }
    throw error;
  } finally {
    // A promise is never retained beyond its own request. A resolved value or
    // the narrow 402 refusal above is what subsequent reads observe.
    if (inFlight.get(key) === request) inFlight.delete(key);
  }
}

/**
 * The shape a prerendered detail page reads once per item: one row, selected by slug.
 *
 * Both conditions are required. `slug=eq.` alone would catch list reads filtered by slug, and
 * `limit=1` alone would catch single-row reads keyed by id, which are cheap and not the problem
 * this file exists for.
 */
export function isPerItemRead(path: string): boolean {
  return /[?&]slug=eq\./.test(path) && /[?&]limit=1(&|$)/.test(path);
}

/** Test seam only: forget everything memoised and everything counted. */
export function resetBuildScopedCacheForTests(): void {
  store.clear();
  inFlight.clear();
  quotaRefusals.clear();
  shapes.clear();
}
