/**
 * Atomic, Cloudflare D1-backed fixed-window limiter for the public prayer-times proxy.
 *
 * The actor ID is an HMAC-derived UUID from the existing rate-limit identity helper. The raw
 * client address never enters D1. A single row per actor is upserted for each minute window,
 * rather than retaining a row for every window.
 */

export type PrayerRateLimitD1Statement = {
  bind: (...values: unknown[]) => PrayerRateLimitD1Statement;
  first: <T = Record<string, unknown>>() => Promise<T | null>;
  run?: () => Promise<unknown>;
};

export type PrayerRateLimitD1Database = {
  prepare: (sql: string) => PrayerRateLimitD1Statement;
};

export const CONSUME_PRAYER_RATE_LIMIT_SQL = `
INSERT INTO prayer_times_rate_limits (
  actor_id,
  window_started_at,
  request_count,
  updated_at
)
VALUES (?1, ?2, 1, ?3)
ON CONFLICT(actor_id) DO UPDATE SET
  request_count = CASE
    WHEN prayer_times_rate_limits.window_started_at = excluded.window_started_at
      THEN prayer_times_rate_limits.request_count + 1
    ELSE 1
  END,
  window_started_at = excluded.window_started_at,
  updated_at = excluded.updated_at
RETURNING request_count
`;

const PRUNE_PRAYER_RATE_LIMIT_SQL =
  "DELETE FROM prayer_times_rate_limits WHERE updated_at < ?1";
const PRUNE_AFTER_SECONDS = 7 * 24 * 60 * 60;
const PRUNE_INTERVAL_SECONDS = 60 * 60;
let lastPruneHour = -1;

function assertPositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive safe integer`);
  }
}

/**
 * Count one request in an atomic fixed window.
 *
 * D1's UPSERT serializes competing writes on actor_id, so concurrent requests cannot all observe
 * the same old count and pass. The first 30 requests in a minute pass; later requests are denied.
 */
export async function consumeD1PrayerTimesRateLimit(
  database: PrayerRateLimitD1Database,
  actorId: string,
  nowMs = Date.now(),
  limit = 30,
  windowSeconds = 60,
): Promise<boolean> {
  if (!actorId.trim()) throw new Error("Prayer-times rate-limit actor ID is required");
  if (!Number.isFinite(nowMs) || nowMs < 0) throw new Error("Prayer-times rate-limit time is invalid");
  assertPositiveInteger(limit, "Prayer-times rate limit");
  assertPositiveInteger(windowSeconds, "Prayer-times rate-limit window");

  const nowSeconds = Math.floor(nowMs / 1000);
  const windowStartedAt = Math.floor(nowSeconds / windowSeconds) * windowSeconds;
  const row = await database
    .prepare(CONSUME_PRAYER_RATE_LIMIT_SQL)
    .bind(actorId, windowStartedAt, nowSeconds)
    .first<{ request_count?: unknown }>();

  const count = Number(row?.request_count);
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error("D1 returned an invalid prayer-times rate-limit count");
  }

  await pruneExpiredPrayerRateLimitRows(database, nowSeconds);
  return count <= limit;
}

/**
 * Retain seven days of opaque actor IDs. Pruning is best-effort and at most hourly per Worker
 * isolate; a cleanup failure never changes the rate-limit decision.
 */
async function pruneExpiredPrayerRateLimitRows(
  database: PrayerRateLimitD1Database,
  nowSeconds: number,
): Promise<void> {
  const hour = Math.floor(nowSeconds / PRUNE_INTERVAL_SECONDS);
  if (hour <= lastPruneHour) return;
  lastPruneHour = hour;

  try {
    const statement = database.prepare(PRUNE_PRAYER_RATE_LIMIT_SQL);
    const bound = statement.bind(nowSeconds - PRUNE_AFTER_SECONDS);
    if (typeof bound.run !== "function") return;
    await bound.run();
  } catch (error) {
    lastPruneHour = hour - 1;
    console.warn(
      "[prayer-times rate limit] D1 cleanup failed",
      error instanceof Error ? error.message : String(error),
    );
  }
}

/** Reset the isolate cleanup clock in unit tests. */
export function resetPrayerRateLimitCleanupForTests(): void {
  lastPruneHour = -1;
}
