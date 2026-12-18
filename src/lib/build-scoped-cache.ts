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
 *   - it caches resolved values, never promises: a module-scope promise cache is exactly what
 *     scripts/verify-static-shell.mjs forbids, because a Worker isolate outlives the request that
 *     created the promise. A value has no such owner;
 *   - a rejected read is not stored, so one failure cannot poison the rest of the build.
 *
 * It is not a general-purpose cache and must not become one. If something needs a value to
 * survive the build, that is a different change with different questions.
 */

const BUILD_PHASE = "phase-production-build";

function isBuilding(): boolean {
  return process.env.NEXT_PHASE === BUILD_PHASE;
}

const store = new Map<string, unknown>();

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

  noteShape(key, false);
  const value = await load();
  // Only a resolved read is remembered: a failure is not a fact about the item.
  store.set(key, value);
  return value;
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
  shapes.clear();
}
