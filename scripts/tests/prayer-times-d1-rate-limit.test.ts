import assert from "node:assert/strict";

import {
  CONSUME_PRAYER_RATE_LIMIT_SQL,
  consumeD1PrayerTimesRateLimit,
  resetPrayerRateLimitCleanupForTests,
  type PrayerRateLimitD1Database,
  type PrayerRateLimitD1Statement,
} from "../../src/features/prayer/services/rate-limit-d1";

type StoredCounter = {
  windowStartedAt: number;
  requestCount: number;
  updatedAt: number;
};

function createMemoryD1() {
  const rows = new Map<string, StoredCounter>();
  const statements: string[] = [];
  let pruneRuns = 0;

  const database: PrayerRateLimitD1Database = {
    prepare(sql: string): PrayerRateLimitD1Statement {
      statements.push(sql);
      return {
        async first<T>() { return null as T | null; },
        bind(...values: unknown[]): PrayerRateLimitD1Statement {
          if (sql === CONSUME_PRAYER_RATE_LIMIT_SQL) {
            const [actorId, windowStartedAt, updatedAt] = values as [string, number, number];
            return {
              bind() { return this; },
              async first<T>() {
                const previous = rows.get(actorId);
                const requestCount =
                  previous?.windowStartedAt === windowStartedAt
                    ? previous.requestCount + 1
                    : 1;
                rows.set(actorId, { windowStartedAt, requestCount, updatedAt });
                return { request_count: requestCount } as unknown as T;
              },
            };
          }

          if (sql === "DELETE FROM prayer_times_rate_limits WHERE updated_at < ?1") {
            const [cutoff] = values as [number];
            return {
              bind() { return this; },
              async first<T>() { return null as T | null; },
              async run() {
                pruneRuns += 1;
                for (const [actorId, row] of rows) {
                  if (row.updatedAt < cutoff) rows.delete(actorId);
                }
              },
            };
          }

          throw new Error(`Unexpected D1 SQL: ${sql}`);
        },
      };
    },
  };

  return { database, rows, statements, get pruneRuns() { return pruneRuns; } };
}

const now = Date.UTC(2026, 11, 29, 5, 0, 0);
const minute = 60_000;
const d1 = createMemoryD1();
resetPrayerRateLimitCleanupForTests();

// ── Atomic fixed window: 30 pass, request 31 is denied ─────────────────────
{
  const decisions = [];
  for (let request = 1; request <= 31; request += 1) {
    decisions.push(
      await consumeD1PrayerTimesRateLimit(d1.database, "actor-hmac-a", now, 30, 60),
    );
  }
  assert.equal(decisions.filter(Boolean).length, 30);
  assert.equal(decisions[29], true);
  assert.equal(decisions[30], false);
  assert.equal(d1.rows.get("actor-hmac-a")?.requestCount, 31);
}

// ── New minute and a different actor have independent counters ──────────────
{
  assert.equal(
    await consumeD1PrayerTimesRateLimit(d1.database, "actor-hmac-a", now + minute, 30, 60),
    true,
  );
  assert.equal(d1.rows.get("actor-hmac-a")?.requestCount, 1);

  assert.equal(
    await consumeD1PrayerTimesRateLimit(d1.database, "actor-hmac-b", now + minute, 30, 60),
    true,
  );
  assert.equal(d1.rows.get("actor-hmac-b")?.requestCount, 1);
}

// ── Cleanup is bounded to once per hour and expires inactive identities ─────
{
  assert.equal(d1.pruneRuns, 1, "one cleanup runs on the first request in an isolate");
  await consumeD1PrayerTimesRateLimit(d1.database, "actor-hmac-b", now + minute + 1000, 30, 60);
  assert.equal(d1.pruneRuns, 1, "the next request in the same hour does not trigger another cleanup");

  const sevenDays = 7 * 24 * 60 * 60 * 1000;
  const nextHour = now + 60 * 60 * 1000 + sevenDays + 1000;
  await consumeD1PrayerTimesRateLimit(d1.database, "actor-hmac-c", nextHour, 30, 60);
  assert.equal(d1.pruneRuns, 2, "cleanup can run again in the next hour");
  assert.equal(d1.rows.has("actor-hmac-a"), false, "old actor identifiers are pruned after seven days");
  assert.equal(d1.rows.has("actor-hmac-c"), true, "the active actor remains");
}

// ── Invalid identity, configuration or D1 result fails closed ───────────────
{
  await assert.rejects(
    consumeD1PrayerTimesRateLimit(d1.database, " ", now),
    /actor ID is required/,
  );
  await assert.rejects(
    consumeD1PrayerTimesRateLimit(d1.database, "actor", now, 0, 60),
    /positive safe integer/,
  );
  await assert.rejects(
    consumeD1PrayerTimesRateLimit(d1.database, "actor", Number.NaN),
    /time is invalid/,
  );

  const broken: PrayerRateLimitD1Database = {
    prepare: () => ({
      bind() { return this; },
      async first<T>() { return null as T | null; },
    }),
  };
  await assert.rejects(
    consumeD1PrayerTimesRateLimit(broken, "actor-hmac", now),
    /invalid prayer-times rate-limit count/,
  );
}

// ── The persisted identifier is opaque and the operation is an UPSERT ───────
{
  assert.match(CONSUME_PRAYER_RATE_LIMIT_SQL, /ON CONFLICT\(actor_id\) DO UPDATE/);
  assert.match(CONSUME_PRAYER_RATE_LIMIT_SQL, /RETURNING request_count/);
  assert.doesNotMatch(CONSUME_PRAYER_RATE_LIMIT_SQL, /client_ip|ip_address|raw_ip/i);
  assert.ok(d1.statements.every(sql => /prayer_times_rate_limits/.test(sql)));
}

console.log("D1 prayer-times limiter: fixed-window atomic count, identity isolation and seven-day cleanup passed");
