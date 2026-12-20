import assert from "node:assert/strict";
import {
  CONTENT_READ_CACHE_STALE_MS,
  readThroughContentCache,
} from "../../src/lib/content-read-cache-d1";

// A stand-in for the CACHE_DB binding: enough of prepare/bind/first/run to exercise the real SQL
// shapes without a Worker, and a switch to make it fail on demand.
function fakeD1(options: { fail?: boolean } = {}) {
  const rows = new Map<string, { body: string; fresh_until: number; stale_until: number; created_at: number }>();
  const calls: string[] = [];
  const binding = {
    prepare(sql: string) {
      const text = sql.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
      calls.push(text);
      if (options.fail) throw new Error("D1_ERROR: no such table: content_read_cache");
      const statement = {
        values: [] as unknown[],
        bind(...values: unknown[]) {
          statement.values = values;
          return statement;
        },
        async first() {
          const row = rows.get(String(statement.values[0]));
          return row ?? null;
        },
        async run() {
          if (text === "delete") {
            const cutoff = Number(statement.values[0]);
            for (const [key, row] of rows) if (row.stale_until < cutoff) rows.delete(key);
            return { success: true };
          }
          const [key, body, freshUntil, staleUntil, createdAt] = statement.values as [string, string, number, number, number];
          rows.set(key, { body, fresh_until: freshUntil, stale_until: staleUntil, created_at: createdAt });
          return { success: true };
        },
      };
      return statement;
    },
  };
  return { env: { CACHE_DB: binding }, rows, calls };
}

const quiet = () => {};
const NOW = 1_800_000_000_000;

// 1. A miss fetches, stores, and a second read inside the window does not touch the origin.
{
  const { env, rows } = fakeD1();
  let loads = 0;
  const load = async () => {
    loads += 1;
    return [{ slug: "one" }];
  };
  const first = await readThroughContentCache({ env, key: "k", ttlSeconds: 900, load, now: () => NOW, log: quiet });
  assert.deepEqual(first, [{ slug: "one" }], "a miss returns what the origin returned");
  assert.equal(loads, 1, "the origin was asked once");
  assert.equal(rows.size, 1, "the body was stored");

  const second = await readThroughContentCache({ env, key: "k", ttlSeconds: 900, load, now: () => NOW + 60_000, log: quiet });
  assert.deepEqual(second, [{ slug: "one" }], "a fresh hit returns the stored body");
  assert.equal(loads, 1, "a second render inside the window does not reach the origin");
}

// 2. Past freshness the origin is asked again, and the fresh answer replaces the stored one.
{
  const { env, rows } = fakeD1();
  let loads = 0;
  const load = async () => {
    loads += 1;
    return [{ slug: `v${loads}` }];
  };
  await readThroughContentCache({ env, key: "k", ttlSeconds: 900, load, now: () => NOW, log: quiet });
  const refreshed = await readThroughContentCache({ env, key: "k", ttlSeconds: 900, load, now: () => NOW + 901_000, log: quiet });
  assert.deepEqual(refreshed, [{ slug: "v2" }], "a stale entry is refreshed from the origin");
  assert.equal(loads, 2, "the origin was asked again");
  assert.equal(rows.get("k")?.body, JSON.stringify([{ slug: "v2" }]), "the stored body was replaced");
}

// 3. THE ONE THAT MATTERS TOMORROW: the origin fails, the stored body is served.
{
  const { env } = fakeD1();
  await readThroughContentCache({
    env,
    key: "k",
    ttlSeconds: 900,
    load: async () => [{ slug: "yesterday" }],
    now: () => NOW,
    log: quiet,
  });
  const served = await readThroughContentCache({
    env,
    key: "k",
    ttlSeconds: 900,
    load: async () => {
      throw new Error("Supabase REST 402: project is restricted");
    },
    now: () => NOW + 2 * 60 * 60 * 1000,
    log: quiet,
  });
  assert.deepEqual(served, [{ slug: "yesterday" }], "a 402 serves the last good body");
}

// 4. The stale ceiling is real: past it, the failure is the answer.
{
  const { env } = fakeD1();
  await readThroughContentCache({
    env,
    key: "k",
    ttlSeconds: 900,
    load: async () => [{ slug: "ancient" }],
    now: () => NOW,
    log: quiet,
  });
  await assert.rejects(
    readThroughContentCache({
      env,
      key: "k",
      ttlSeconds: 900,
      load: async () => {
        throw new Error("Supabase REST 402: project is restricted");
      },
      now: () => NOW + 900_000 + CONTENT_READ_CACHE_STALE_MS + 1,
      log: quiet,
    }),
    /402/,
    "past the stale ceiling the origin error is thrown, not hidden",
  );
}

// 5. A cold key with a failing origin throws: there is nothing to stand in.
{
  const { env } = fakeD1();
  await assert.rejects(
    readThroughContentCache({
      env,
      key: "cold",
      ttlSeconds: 900,
      load: async () => {
        throw new Error("Supabase REST 402: project is restricted");
      },
      now: () => NOW,
      log: quiet,
    }),
    /402/,
    "a miss with a failing origin fails, as it did before this cache existed",
  );
}

// 6. A cache that cannot answer never breaks the read: a broken binding falls through.
{
  const { env } = fakeD1({ fail: true });
  const value = await readThroughContentCache({
    env,
    key: "k",
    ttlSeconds: 900,
    load: async () => [{ slug: "live" }],
    now: () => NOW,
    log: quiet,
  });
  assert.deepEqual(value, [{ slug: "live" }], "a broken D1 falls through to the live read");
}

// 7. No binding at all (the build, a test, a Node renderer) behaves exactly as before.
{
  const value = await readThroughContentCache({
    env: null,
    key: "k",
    ttlSeconds: 900,
    load: async () => [{ slug: "live" }],
    now: () => NOW,
    log: quiet,
  });
  assert.deepEqual(value, [{ slug: "live" }], "no binding means no cache and no change");
}

// 8. Two keys are two entries: a service read cannot answer an anon read.
{
  const { env } = fakeD1();
  await readThroughContentCache({ env, key: "service|/rest/v1/videos", ttlSeconds: 900, load: async () => ["service"], now: () => NOW, log: quiet });
  const anon = await readThroughContentCache({ env, key: "anon|/rest/v1/videos", ttlSeconds: 900, load: async () => ["anon"], now: () => NOW, log: quiet });
  assert.deepEqual(anon, ["anon"], "a different key is a different entry");
}

// 9. Expired rows are pruned rather than kept for ever.
{
  const { env, rows } = fakeD1();
  await readThroughContentCache({ env, key: "old", ttlSeconds: 900, load: async () => [1], now: () => NOW, log: quiet });
  await readThroughContentCache({
    env,
    key: "new",
    ttlSeconds: 900,
    load: async () => [2],
    now: () => NOW + 900_000 + CONTENT_READ_CACHE_STALE_MS + 60_000,
    log: quiet,
  });
  assert.equal(rows.has("old"), false, "a row past its stale ceiling is deleted on the next write");
  assert.equal(rows.has("new"), true, "the row just written survives");
}

console.log("content-read-cache tests passed");
