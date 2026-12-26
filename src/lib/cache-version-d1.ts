/**
 * The cache version token, read from D1.
 *
 * The token rides in the Worker's cache key, so a bump is what makes a change visible: a new value
 * changes every key and the next request renders fresh. Reading it from Supabase makes the only
 * thing that invalidates the cache depend on the one service that can stop answering - and a 402 on
 * that read leaves the Worker on the static token, where a bump changes nothing and the TTL is the
 * only invalidation left. D1 is not restricted, and the read is one row.
 *
 * ONE WRITER PER EVENT. Two writers of a version token is a cache that invalidates itself
 * unpredictably, so this module used to read and never write, and the publisher owned every bump.
 * That rule is still right for content: a publish bumps, and nothing else does. It was wrong for
 * the navigation, which is what a section save changes - the publisher never runs for a section
 * save, so before this the cached section directory kept serving the old navigation until the TTL
 * expired, a day later. The write exists now, it is one statement, and it has exactly two callers:
 * the publisher, for content, and the section save, for the section directory.
 */

export type D1LikeBinding = {
  prepare?: (sql: string) => { first?: () => Promise<unknown>; run?: () => Promise<unknown> } | undefined;
};

const VERSION_QUERY = "select version from content_cache_version where id = 'public-pages'";

/**
 * The version from D1, or null when D1 cannot answer - no binding, no row, or an error.
 *
 * Null is not a failure to report upward: the caller falls through to the database read, which is
 * exactly what it does today. Returning a made-up token instead would pin the cache to a value
 * nobody wrote.
 */
export async function readD1CacheVersion(
  env: Record<string, unknown> | null | undefined,
  log: (message: string) => void = message => console.error(message),
): Promise<string | null> {
  // The bump hands this function the same env it was given, and a Worker without the binding is a
  // runtime this module must describe rather than one it may assume away. A missing env has no
  // CACHE_DB, so it takes the no-binding path below and returns null, which is what the caller
  // already does when D1 cannot answer.
  const binding = env?.CACHE_DB as D1LikeBinding | undefined;
  if (!binding || typeof binding.prepare !== "function") return null;
  try {
    const statement = binding.prepare(VERSION_QUERY);
    if (!statement || typeof statement.first !== "function") return null;
    const row = (await statement.first()) as { version?: unknown } | null;
    const version = row?.version;
    if (version === undefined || version === null) {
      log("[cache] D1 cache-version row is missing; falling through to the database read");
      return null;
    }
    return String(version);
  } catch (error) {
    log(`[cache] D1 cache-version read failed; falling through to the database read: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

const BUMP_QUERY =
  "update content_cache_version set version = version + 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = 'public-pages'";

/** What a bump did, so the caller can say it rather than assume it. */
export type CacheVersionBump = { bumped: boolean; version: string | null; reason?: string };

/**
 * Move the token, so the next request renders instead of answering from the stored page.
 *
 * The row is seeded by supabase/d1/0001_queue_schema.sql and there is one of it. Every way this can
 * fail is reported rather than swallowed: a bump that changed no row is the stale-navigation bug
 * this write exists to fix, and a caller that logs nothing turns it back into a silent one.
 */
export async function bumpD1CacheVersion(
  env: Record<string, unknown> | null | undefined,
  log: (message: string) => void = message => console.error(message),
): Promise<CacheVersionBump> {
  const binding = env?.CACHE_DB as D1LikeBinding | undefined;
  if (!binding || typeof binding.prepare !== "function") {
    log("[cache] cannot bump the cache version: this runtime has no CACHE_DB binding");
    return { bumped: false, version: null, reason: "no D1 binding" };
  }
  try {
    const statement = binding.prepare(BUMP_QUERY);
    if (!statement || typeof statement.run !== "function") {
      log("[cache] cannot bump the cache version: the D1 binding cannot run a statement");
      return { bumped: false, version: null, reason: "the D1 binding has no run()" };
    }
    const result = (await statement.run()) as { meta?: { changes?: unknown } } | undefined;
    const changes = Number(result?.meta?.changes ?? 0);
    if (!Number.isFinite(changes) || changes < 1) {
      log("[cache] the cache-version bump updated no row: the token did not move, so the stored pages were not retired");
      return { bumped: false, version: null, reason: "no row updated" };
    }
    // Read the value back rather than computing it: the point of the bump is the stored token, and
    // a read that disagrees with the write is exactly the failure worth reporting.
    const version = await readD1CacheVersion(env, log);
    return { bumped: true, version };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    log(`[cache] the cache-version bump failed: ${reason}`);
    return { bumped: false, version: null, reason };
  }
}
