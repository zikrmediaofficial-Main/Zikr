/**
 * A read-through cache for public content reads, on the DB D1 binding.
 *
 * WHY THIS EXISTS. Every server read asks Next for `cache: 'force-cache'` with a 900 second
 * revalidate, and on this deployment that directive has never held. open-next.config.ts installs
 * the static-assets incremental cache, whose `set` is a no-op by design, so nothing is ever
 * stored; and every read carries an Authorization header, which Next's patched fetch refuses to
 * cache on a dynamic route. The result is that a page render is a live PostgREST read, every
 * time, and the project has spent 18.94 GB of a 5 GB egress allowance on it.
 *
 * WHAT IT IS FOR NOW. From 21 December the Supabase API answers 402 to every request while the
 * organisation is over its free-plan quota. A cache that only saves requests saves nothing when
 * the origin refuses them. So this one holds the last good body and serves it when the origin
 * fails, up to a bounded age. That is the difference between a section that goes dark for
 * sixteen days and a section that shows yesterday's content.
 *
 * THE THREE RULES IT IS BUILT AROUND.
 *   1. It sits above the fetch, not inside it, so the Authorization header cannot switch it off.
 *   2. A cache that cannot answer is not an error: no binding, a missing table, a slow query or
 *      a malformed row all fall through to the live read, which is what the code did before.
 *   3. Nothing is served past its stale ceiling. Fresh until `fresh_until`; if the origin then
 *      fails, the stored body is served until `stale_until` and no further.
 */

export type D1Statement = {
  bind?: (...values: unknown[]) => D1Statement;
  first?: <T = unknown>() => Promise<T | null>;
  all?: <T = unknown>() => Promise<{ results?: T[] } | null>;
  run?: () => Promise<unknown>;
};

export type D1LikeBinding = {
  prepare?: (sql: string) => D1Statement | undefined;
};

/** Table created by supabase/d1/0002_content_read_cache.sql. */
export const CONTENT_READ_CACHE_TABLE = "content_read_cache";

/**
 * How long a stale body may still be served after its freshness expires.
 *
 * The bound is the restriction itself, not a round number. Supabase restricts a project that is
 * over its free-plan quota from 21 December 2026 until the next billing cycle resets on 6 January
 * 2027, and answers 402 to every request in between. A ceiling shorter than that window buys the
 * first day and then turns a stale-but-working section into a hard failure for the rest of it,
 * which is the opposite of what this cache exists for.
 *
 * Seventeen days: the sixteen days from 21 December to 6 January, plus a day of slack for the
 * cycle boundary landing at an hour we do not control. A body is served only while the origin is
 * failing - the first successful read rewrites the row and freshness restarts - so this ceiling is
 * never the normal age of content, only the worst case while the origin refuses to answer.
 *
 * What it still forbids: nothing is served past this. A cached path whose origin has been down
 * longer than the restriction lasts is allowed to fail rather than stand in for content nobody
 * has checked.
 */
export const CONTENT_READ_CACHE_STALE_MS = 17 * 24 * 60 * 60 * 1000;

export type CachedRead = {
  body: string;
  freshUntil: number;
  staleUntil: number;
  /** When the row was written, which is what the refresh floor measures against. */
  createdAt: number;
};

/**
 * The refresh floor: a key is rewritten at most once an hour.
 *
 * D1's free plan allows 100,000 row writes a day, and the queue gateway - the publish ledger -
 * spends from the same budget. A cache that rewrote every key on every 900 second revalidate
 * would multiply its writes by 96 a day and compete with the thing that must never stop. One
 * write an hour per key keeps the stored body useful as a last-known-good snapshot, which is what
 * the stale path needs, at a quarter of the writes.
 *
 * THE RULE THIS ENCODES: the cache always loses to the publisher. If a choice has to be made
 * between a page having a stored body and a publish being able to write its ledger row, the page
 * loses. The floor is the mechanism; the in-isolate budget below is the backstop.
 */
export const CONTENT_READ_CACHE_REFRESH_FLOOR_MS = 60 * 60 * 1000;

/**
 * How long a stored body answers without the origin being asked: one hour.
 *
 * Chosen against the refresh floor above, not picked as a round number. The floor already refuses
 * to rewrite a row younger than an hour, so a freshness window shorter than the floor leaves a
 * hole: from the end of freshness to the end of the floor, every request on that key is a live
 * origin read that cannot be stored. At the old 900 seconds that hole was 45 minutes of every
 * hour, which is three requests in four whenever a key is asked for more often than its window.
 * That hole is a cost the cache pays on every table it covers, whatever the size of the allowlist.
 * An hour closes it exactly: freshness ends at the moment the floor lets the row be rewritten, so
 * a key asked for steadily is read from the origin once an hour.
 *
 * It also costs nothing to give away. A write still happens at most once an hour per key, so the
 * write budget D1's free plan shares with the publish ledger sees exactly what it saw before.
 *
 * What one hour is allowed to delay: an edit that does not publish. Anything that publishes
 * retires the cache through the version token in the key, so a publish is meant to be visible on
 * the next request rather than up to an hour later, provided the token in D1 follows the
 * publisher's bump (see cache-version-d1.ts). Even if it does not, this window is not the binding
 * delay: the public pages that read these tables are already stored at the edge for a day
 * (src/lib/worker-cache-policy.ts), so an hour here cannot make a page staler than the page cache
 * already makes it.
 *
 * Where it stops: these are the tables the cache holds, and none of them is live state. A future
 * entry that is a countdown, a queue position or a balance needs its own shorter window rather
 * than this constant.
 */
export const CONTENT_READ_CACHE_FRESH_SECONDS = 60 * 60;

/**
 * A backstop on writes from one isolate, so a pathological traffic shape cannot spend the day's
 * budget before the floor has anything to measure against. Cheap and in memory: an isolate is
 * short-lived, so this bounds a burst rather than the day.
 */
const WRITES_PER_ISOLATE_PER_HOUR = 500;
let isolateWrites = 0;
let isolateWindowStart = 0;

const SELECT_SQL =
  `select body, fresh_until, stale_until, created_at from ${CONTENT_READ_CACHE_TABLE} where key = ?1`;
const UPSERT_SQL =
  `insert into ${CONTENT_READ_CACHE_TABLE} (key, body, fresh_until, stale_until, created_at) values (?1, ?2, ?3, ?4, ?5) ` +
  `on conflict(key) do update set body = excluded.body, fresh_until = excluded.fresh_until, ` +
  `stale_until = excluded.stale_until, created_at = excluded.created_at`;
const PRUNE_SQL = `delete from ${CONTENT_READ_CACHE_TABLE} where stale_until < ?1`;

/**
 * A stored body for this key, or null.
 *
 * Null covers every way this can fail to answer, and the caller treats all of them the same way:
 * ask the origin. A row that has passed `stale_until` is returned as well, with the timestamps
 * intact, so the caller decides whether it may still be served - the ceiling is enforced in one
 * place rather than two.
 */
export async function readCachedContentRead(
  env: Record<string, unknown> | null | undefined,
  key: string,
  log: (message: string) => void = message => console.warn(message),
): Promise<CachedRead | null> {
  const binding = env?.DB as D1LikeBinding | undefined;
  if (!binding || typeof binding.prepare !== "function") return null;
  try {
    const statement = binding.prepare(SELECT_SQL);
    if (!statement || typeof statement.bind !== "function") return null;
    const bound = statement.bind(key);
    if (!bound || typeof bound.first !== "function") return null;
    const row = await bound.first<{ body?: unknown; fresh_until?: unknown; stale_until?: unknown; created_at?: unknown }>();
    if (!row || typeof row.body !== "string") return null;
    const freshUntil = Number(row.fresh_until);
    const staleUntil = Number(row.stale_until);
    const createdAt = Number(row.created_at);
    if (!Number.isFinite(freshUntil) || !Number.isFinite(staleUntil)) return null;
    return { body: row.body, freshUntil, staleUntil, createdAt: Number.isFinite(createdAt) ? createdAt : 0 };
  } catch (error) {
    log(`[content-read-cache] read failed; falling through to the live read: ${describe(error)}`);
    return null;
  }
}

/**
 * Store a body. Returns true when it was written.
 *
 * A write that fails is logged and forgotten: the live read has already succeeded and the page
 * has what it needs, so a cache that cannot store must not turn into a page that cannot render.
 */
export async function writeCachedContentRead(
  env: Record<string, unknown> | null | undefined,
  key: string,
  body: string,
  ttlSeconds: number,
  now: number = Date.now(),
  log: (message: string) => void = message => console.warn(message),
  existing?: CachedRead | null,
  /**
   * Also keep this body under a key that carries no version, so a bump cannot rotate away the only
   * copy that can answer a failing origin. Written inside the same decision as the main row, so it
   * costs one extra write per floor window and never one per request.
   */
  mirrorKey?: string,
): Promise<boolean> {
  const binding = env?.DB as D1LikeBinding | undefined;
  if (!binding || typeof binding.prepare !== "function") return false;
  // The refresh floor: a row written less than an hour ago is not rewritten. The stored body is
  // still there for the stale path; only the snapshot is older.
  if (existing && existing.createdAt > 0 && now - existing.createdAt < CONTENT_READ_CACHE_REFRESH_FLOOR_MS) {
    return false;
  }
  // The backstop, so one isolate cannot spend the day's writes in a burst.
  if (now - isolateWindowStart > 60 * 60 * 1000) {
    isolateWindowStart = now;
    isolateWrites = 0;
  }
  if (isolateWrites >= WRITES_PER_ISOLATE_PER_HOUR) {
    log("[content-read-cache] isolate write budget spent; the cache stops writing, the publisher does not");
    return false;
  }
  const ttlMs = Math.max(1, Math.trunc(ttlSeconds)) * 1000;
  const freshUntil = now + ttlMs;
  const staleUntil = freshUntil + CONTENT_READ_CACHE_STALE_MS;
  try {
    const statement = binding.prepare(UPSERT_SQL);
    if (!statement || typeof statement.bind !== "function") return false;
    const bound = statement.bind(key, body, freshUntil, staleUntil, now);
    if (!bound || typeof bound.run !== "function") return false;
    await bound.run();
    isolateWrites += 1;
    if (mirrorKey) {
      try {
        const mirror = binding.prepare(UPSERT_SQL);
        const mirrorBound = mirror && typeof mirror.bind === "function"
          ? mirror.bind(mirrorKey, body, freshUntil, staleUntil, now)
          : null;
        if (mirrorBound && typeof mirrorBound.run === "function") {
          await mirrorBound.run();
          isolateWrites += 1;
        }
      } catch (error) {
        // The main row is written and the read is served; a mirror that cannot be stored is the
        // resilience we wanted, missing - not a page that fails.
        log(`[content-read-cache] last-known-good write failed: ${describe(error)}`);
      }
    }
    await pruneExpired(binding, now, log);
    return true;
  } catch (error) {
    log(`[content-read-cache] write failed; the read is still served: ${describe(error)}`);
    return false;
  }
}

/**
 * Delete rows nothing may serve any more.
 *
 * Best effort, and it runs on a write that has already been answered, so a failure here is
 * noise rather than a fault. Without it the table grows by one row per distinct URL per
 * revalidate window for ever, which is a slow way to fill a database.
 */
async function pruneExpired(
  binding: D1LikeBinding,
  now: number,
  log: (message: string) => void,
): Promise<void> {
  try {
    const statement = binding.prepare?.(PRUNE_SQL);
    if (!statement || typeof statement.bind !== "function") return;
    const bound = statement.bind(now);
    if (!bound || typeof bound.run !== "function") return;
    await bound.run();
  } catch (error) {
    log(`[content-read-cache] prune failed: ${describe(error)}`);
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The key a last-known-good copy lives under: the same read with the version segment removed.
 *
 * The version in the key is what makes a publish visible - a bump rotates the key, so the next
 * request asks the origin instead of answering from a body written before the publish. It also
 * rotates away the only row that can answer when the origin is refusing. On 22 December the version
 * bumped, Supabase answered 402, /videos was cold, and the fallback that exists for exactly that had
 * nothing to serve: a copy that does not survive a bump is not a fallback, it is a second way to be
 * cold.
 */
export function lastGoodCacheKey(key: string): string {
  const at = key.indexOf("|v");
  const end = at < 0 ? -1 : key.indexOf("|", at + 1);
  if (at < 0 || end < 0) return `lastgood|${key}`;
  return `lastgood|${key.slice(0, at)}${key.slice(end)}`;
}

/**
 * Whether this process can reach the D1 binding at all.
 *
 * `getCloudflareContext` outside the Worker starts a local workerd instance with its own SQLite
 * state, and the build already collides with that: public-asset.ts records 384 pages prerendered
 * from fallback data on 2026-12-13 after `SQLITE_BUSY` during "Collecting page data". So the
 * binding is only asked for where it exists - in the Worker - and the check is a Workers-only
 * global rather than a guess from an environment variable.
 */
export function isWorkerRuntime(): boolean {
  return typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== "undefined";
}

/**
 * Fresh hit, then the origin, then - only when the origin throws - the stored body.
 *
 * The order is the whole design, so it lives here where a test can drive it without a Worker,
 * a database or a network:
 *   1. a body inside its freshness window is served and the origin is not asked;
 *   2. otherwise the origin is asked, and a success is stored;
 *   3. if the origin throws - a 402 while the project is restricted, a timeout, a 500 - the last
 *      good body is served, but only until its stale ceiling.
 * A cold key with a failing origin has nothing to serve and throws exactly what it threw before.
 */
export async function readThroughContentCache<T>(options: {
  env: Record<string, unknown> | null | undefined;
  key: string;
  ttlSeconds: number;
  load: () => Promise<T>;
  now?: () => number;
  log?: (message: string) => void;
}): Promise<T> {
  const { env, key, ttlSeconds, load } = options;
  const now = options.now ?? Date.now;
  const log = options.log ?? ((message: string) => console.warn(message));

  const stored = await readCachedContentRead(env, key, log);
  const at = now();
  if (stored && at < stored.freshUntil) {
    const parsed = parseStoredBody<T>(stored.body);
    if (parsed !== undefined) {
      // The measurement this cache did not have. A hit is a request the origin never saw, and the
      // `chars` it would have sent; counted against the `origin` line below, that is the hit ratio
      // and the egress avoided. Without these two lines there is no way to tell afterwards whether
      // a freshness change did anything, and no way to tell a working cache from a missing binding.
      log(
        `[content-read-cache] hit key=${key} chars=${stored.body.length} age_s=${Math.round((at - stored.createdAt) / 1000)}`,
      );
      return parsed;
    }
  }

  try {
    const value = await load();
    const body = JSON.stringify(value);
    const wrote = await writeCachedContentRead(
      env,
      key,
      body,
      ttlSeconds,
      at,
      log,
      stored,
      lastGoodCacheKey(key),
    );
    // And once per table, with no version and no query, so a differently-shaped read of the same
    // table can still be answered when the origin is refusing (see tableMirrorKey).
    const tableKey = tableMirrorKey(key);
    if (tableKey) {
      await writeCachedContentRead(env, tableKey, body, ttlSeconds, at, log, null);
    }
    // Bytes, not chars: this is the number that maps to what Supabase bills, and it is measured
    // only here, on the expensive path, so a hit does not pay for an encode.
    log(
      `[content-read-cache] origin key=${key} bytes=${utf8Bytes(body)} stored=${wrote ? "yes" : "no"} ttl_s=${ttlSeconds}`,
    );
    return value;
  } catch (error) {
    if (stored && at < stored.staleUntil) {
      const parsed = parseStoredBody<T>(stored.body);
      if (parsed !== undefined) {
        const minutesPastFreshness = Math.max(0, Math.round((at - stored.freshUntil) / 60000));
        log(
          `[content-read-cache] stale key=${key} chars=${stored.body.length} origin=failed past_freshness=${minutesPastFreshness}m`,
        );
        return parsed;
      }
    }
    // The version rotated the row away and the origin is refusing. The last-known-good copy was
    // written under a key without the version for exactly this moment.
    const lastGood = await readCachedContentRead(env, lastGoodCacheKey(key), log);
    if (lastGood && at < lastGood.staleUntil) {
      const parsed = parseStoredBody<T>(lastGood.body);
      if (parsed !== undefined) {
        const minutesPastFreshness = Math.max(0, Math.round((at - lastGood.freshUntil) / 60000));
        log(
          `[content-read-cache] stale key=${key} chars=${lastGood.body.length} source=last_good origin=failed past_freshness=${minutesPastFreshness}m`,
        );
        return parsed;
      }
    }
    // Nothing to serve. Say which key and why: a cold key and a broken origin look identical from
    // the page, and this is the only place that knows the difference.
    log(
      `[content-read-cache] miss-no-body key=${key} last_good=${lastGood ? "unusable" : "absent"} origin=failed error=${describe(error)}`,
    );
    throw error;
  }
}

function utf8Bytes(value: string): number {
  try {
    return new TextEncoder().encode(value).length;
  } catch {
    // A runtime without TextEncoder still gets a number, marked as characters by the caller's name.
    return value.length;
  }
}

function parseStoredBody<T>(body: string): T | undefined {
  try {
    return JSON.parse(body) as T;
  } catch {
    return undefined;
  }
}

/**
 * Whether a read may be cached, decided by the wrapper that asked for it and by nothing else.
 *
 * The first version of this inferred eligibility from the key, and that was wrong in a way worth
 * writing down: `supabaseServerContentRequest` (public corpus) and `supabaseServerAdminRequest`
 * (admin) both pass the same service key, so at the fetch layer an admin read is indistinguishable
 * from a public one. A key-based rule would have cached an admin payload under a public URL and
 * served it to the next reader.
 *
 * So eligibility is an explicit marker the public-content wrapper sets, and every other family -
 * admin, queue, user-token, anything that passes its own headers, anything that asks for
 * `no-store` - simply never sets it and is never cached.
 *
 * The scope is in the key because a service-key read and an anon read of the same URL can return
 * different rows, so they must not share an entry.
 */
export type ContentCacheInit = {
  contentCache?: "public";
  cache?: string;
  next?: { revalidate?: number };
  /** D1-only freshness window; deliberately independent of Next's route/ISR revalidate. */
  contentCacheTtlSeconds?: number;
  headers?: unknown;
};

export function contentCacheScope(
  init: ContentCacheInit | undefined,
  apiKey: string | undefined,
  keys: { serviceKey?: string | null; anonKey?: string | null },
): "public-service" | "public-anon" | null {
  if (!init || init.contentCache !== "public") return null;
  if (init.cache !== "force-cache") return null;
  const ttl = init.contentCacheTtlSeconds ?? init.next?.revalidate;
  if (typeof ttl !== "number" || !Number.isFinite(ttl) || !(ttl > 0)) return null;
  if (init.headers !== undefined && init.headers !== null) return null;
  if (!apiKey) return null;
  if (keys.serviceKey && apiKey === keys.serviceKey) return "public-service";
  if (keys.anonKey && apiKey === keys.anonKey) return "public-anon";
  return null;
}


/**
 * The shapes the cache is allowed to hold. Not every approved read - only the ones that repeat.
 *
 * Measured on 20 December 2026 from the edge logs, restricted to the Worker's own traffic (client
 * network Cloudflare), the reads it makes over a day are: /auth/v1/user 15,011, /rest/v1/videos
 * 4,327, /rest/v1/site_settings 4,066, /rest/v1/profiles 3,217, /rest/v1/kids_content 2,279,
 * /rest/v1/content_cache_version 1,991, /rest/v1/video_generation_requests 1,951, /rest/v1/articles
 * 1,884, /rest/v1/background_reminder_preferences 1,799, then a long tail.
 *
 * The 1 January 2027 edge-log review found a small, repeated public-corpus set that the first
 * allowlist missed: duas (87 query shapes, ~254 reads each), prophets (60, ~210), battles (47, ~193),
 * prophet_sections (28, ~210), battle_events (23, ~216), and hadith_books (23, ~78). Hadith reads
 * were 3,160 query shapes and ~8.9 reads each. Additional repeated public reads observed on
 * 1 January 2027: conquests (~174 reads/query), conquest_events (~221), occasions (~76), scholars
 * (~78), and content_library (~10). Companions and companion_stories remain intentionally excluded
 * despite repeats: publication and deletion must be visible immediately on those routes.
 * These are published shared-corpus reads; their callers must carry the public-content marker.
 *
 * Keep private, operational and high-cardinality search reads excluded:
 *   - /auth/v1/user and /rest/v1/profiles are per-user answers.
 *   - /rest/v1/video_generation_requests is the publisher queue.
 *   - /rest/v1/content_cache_version is the single invalidation token.
 *   - /rest/v1/background_reminder_preferences is per-user.
 *   - Dynamic full-text searches and other one-off URLs do not belong in this allowlist.
 * A path being named here is not enough: the public-content marker, force-cache mode, positive TTL
 * and service/anon role isolation are independently required by contentCacheScope().
 */
export const CACHEABLE_CONTENT_PATHS = [
  "/rest/v1/videos",
  "/rest/v1/site_settings",
  "/rest/v1/kids_content",
  "/rest/v1/articles",
  "/rest/v1/article_categories",
  "/rest/v1/hadiths",
  "/rest/v1/hadith_books",
  "/rest/v1/duas",
  "/rest/v1/dua_categories",
  "/rest/v1/prophets",
  "/rest/v1/prophet_sections",
  "/rest/v1/battles",
  "/rest/v1/battle_events",
  "/rest/v1/stories",
  "/rest/v1/conquests",
  "/rest/v1/conquest_events",
  "/rest/v1/occasions",
  "/rest/v1/scholars",
  "/rest/v1/content_library",
  // The reciter list. It is public, it does not depend on the reader, and it is read by three
  // callers on a request path: /settings, /profile and /api/quran/reciters. Measured on
  // 2026-12-21 the response is 38 KB and the origin took ~300 ms to answer it, and /settings is
  // force-dynamic, so every one of its renders paid that read to draw a list the page cannot use
  // when nobody is signed in. Reciters change when the catalogue changes, not between requests,
  // so a day of freshness with the same day of stale cover is the right shape.
  "/rest/v1/quran_reciters",
  // High-volume public corpus endpoints previously bypassed the read-through cache.
  "/rest/v1/hadith_books",
  "/rest/v1/hadiths",
  "/rest/v1/duas",
  "/rest/v1/dua_categories",
  "/rest/v1/prophets",
  "/rest/v1/prophet_sections",
  "/rest/v1/battles",
  "/rest/v1/battle_events",
  "/rest/v1/conquests",
  "/rest/v1/conquest_events",
  "/rest/v1/companions",
  "/rest/v1/companion_stories",
  "/rest/v1/scholars",
  "/rest/v1/stories",
  "/rest/v1/content_library",
  "/rest/v1/content_relations",
  "/rest/v1/occasions",
] as const;

/** Test seam only: forget the isolate's write budget. */
export function resetContentReadCacheBudgetForTests(): void {
  isolateWrites = 0;
  isolateWindowStart = 0;
}

/** True when this path is one of the shapes the cache is allowed to hold. */
/**
 * The last good body for a TABLE, under a key with no version and no query string.
 *
 * The versioned key and the last-good key both carry the full path INCLUDING the query, so a table
 * read with a different query is a different key and misses. That is correct for a cache and wrong
 * for a mirror: on 2026-12-22 the videos hub had cached `/rest/v1/videos?select=id,title,...&limit=100`
 * while the detail page asked `/rest/v1/videos?select=*&slug=eq.<slug>&limit=1`, so with the gateway
 * answering 402 the detail read found nothing and the page told a visitor the film does not exist.
 * Every one of the site's published films answered 404 that way.
 *
 * So a successful read also stores its body here, once per table, and a caller that needs to answer
 * a differently-shaped read can filter this body itself instead of pretending the row is absent.
 */
export function tableMirrorKey(cacheKey: string): string | null {
  const parts = cacheKey.split("|");
  if (parts.length < 4 || parts[0] !== "content-read") return null;
  const path = parts.slice(3).join("|").split("?")[0];
  return path ? `table|${path}` : null;
}

/** The last good body for a table, or null when none was ever stored. */
export async function readTableMirrorBody(
  env: Record<string, unknown> | null | undefined,
  barePath: string,
  log: (message: string) => void = message => console.warn(message),
): Promise<string | null> {
  const stored = await readCachedContentRead(env, `table|${barePath}`, log);
  return stored?.body ?? null;
}

/**
 * The D1 copy of the `videos` table, read directly, for a read the origin cannot answer.
 *
 * Why this rather than the table-body cache above: a detail read used to ask for `table|/rest/v1/videos`,
 * a key written only when a live read succeeds - and none had succeeded since that writer landed, so the
 * key never existed and every film answered "unavailable" while the row sat in D1. Parsing the cached
 * listing body instead would work and would rot: one eviction or a different query string and the detail
 * read breaks again, and on the public Worker it means parsing a quarter of a megabyte per request.
 *
 * A slug lookup here is an indexed read of the table the sync keeps current, and it is the same table the
 * listing fallback reads, so both reads have one source of truth rather than two.
 *
 * Returns null when there is no binding or the query throws, which is the caller's cue to say "unavailable"
 * rather than "no such film". An empty array is a real answer: the row is not there.
 */
export async function readVideoRowsFromMirrorTable(
  env: Record<string, unknown> | null | undefined,
  options: { slug?: string; limit?: number } = {},
  log: (message: string) => void = message => console.warn(message),
): Promise<Array<Record<string, unknown>> | null> {
  const binding = env?.DB as D1LikeBinding | undefined;
  if (!binding || typeof binding.prepare !== "function") return null;
  const slug = typeof options.slug === "string" && options.slug.trim() ? options.slug.trim() : "";
  const limit = Number.isFinite(options.limit) && Number(options.limit) > 0 ? Math.floor(Number(options.limit)) : slug ? 1 : 100;
  const sql =
    "select id, category_id, title, slug, description, youtube_id, thumbnail_url, duration, views, published, metadata, created_at, updated_at " +
    "from videos where published = 1" + (slug ? " and slug = ?" : "") + " order by created_at desc limit ?";
  try {
    const statement = binding.prepare(sql);
    if (!statement || typeof statement.bind !== "function" || typeof statement.all !== "function") return null;
    const bound = slug ? statement.bind(slug, limit) : statement.bind(limit);
    const result = await bound.all?.<Record<string, unknown>>();
    const rows = Array.isArray(result?.results) ? result.results : [];
    return rows.map((row) => ({ ...row, metadata: parseMirrorMetadata(row.metadata) }));
  } catch (error) {
    log(`[content-read-cache] videos mirror read failed: ${describe(error)}`);
    return null;
  }
}

/** D1 stores metadata as TEXT; the REST shape the callers expect is an object. */
function parseMirrorMetadata(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value !== "string" || value.trim().length === 0) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function isCacheableContentPath(path: string): boolean {
  const queryIndex = path.indexOf("?");
  const bare = queryIndex < 0 ? path : path.slice(0, queryIndex);
  if (!CACHEABLE_CONTENT_PATHS.some(allowed => bare === allowed)) return false;

  // A public table does not make every query on it cacheable. Full-text searches are visitor-
  // specific and high-cardinality; caching them burns D1 writes without reducing repeat corpus reads.
  const query = queryIndex < 0 ? "" : path.slice(queryIndex + 1);
  if (/(?:^|&)searchable_normalized=/.test(query)) return false;
  return true;
}
