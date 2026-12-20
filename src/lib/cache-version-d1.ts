/**
 * The cache version token, read from D1.
 *
 * The token rides in the Worker's cache key, so a bump is what makes a change visible: a new value
 * changes every key and the next request renders fresh. Reading it from Supabase makes the only
 * thing that invalidates the cache depend on the one service that can stop answering - and a 402 on
 * that read leaves the Worker on the static token, where a bump changes nothing and the TTL is the
 * only invalidation left. D1 is not restricted, and the read is one row.
 *
 * READ ONLY. The publisher owns the bump. Two writers of a version token is a cache that
 * invalidates itself unpredictably, so this module reads and never writes, and the binding it uses
 * exists for this read alone.
 */

export type D1LikeBinding = {
  prepare?: (sql: string) => { first?: () => Promise<unknown> } | undefined;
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
  env: Record<string, unknown>,
  log: (message: string) => void = message => console.error(message),
): Promise<string | null> {
  const binding = env.CACHE_DB as D1LikeBinding | undefined;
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
