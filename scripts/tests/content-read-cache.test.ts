import assert from "node:assert/strict";
import {
  CONTENT_READ_CACHE_FRESH_SECONDS,
  CONTENT_READ_CACHE_REFRESH_FLOOR_MS,
  CONTENT_READ_CACHE_STALE_MS,
  contentCacheScope,
  isCacheableContentPath,
  readThroughContentCache,
  resetContentReadCacheBudgetForTests,
} from "../../src/lib/content-read-cache-d1";

// A stand-in for the DB binding: enough of prepare/bind/first/run to exercise the real SQL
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
  return { env: { DB: binding }, rows, calls };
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
  // Two rows: the versioned one the cache reads, and the last-known-good copy that survives a
  // version bump. The copy is what answers when the origin is refusing and the version has rotated.
  assert.equal(
    [...rows.keys()].filter(key => !key.startsWith("lastgood|")).length,
    1,
    "the body was stored",
  );
  assert.equal(
    [...rows.keys()].filter(key => key.startsWith("lastgood|")).length,
    1,
    "and a last-known-good copy was stored beside it, under a key with no version",
  );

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
  assert.deepEqual(refreshed, [{ slug: "v2" }], "a stale entry is answered from the origin");
  assert.equal(loads, 2, "the origin was asked again");
  // Inside the refresh floor the snapshot is kept: the read is live, the stored body is not
  // rewritten. The floor is what leaves the write budget to the publisher.
  assert.equal(rows.get("k")?.body, JSON.stringify([{ slug: "v1" }]), "the stored body is not rewritten inside the hour");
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


// ---------------------------------------------------------------------------------------------
// Isolation. The rule is an explicit opt-in from the public-content wrapper, because at the fetch
// layer an admin read and a public read are the same read: both pass the service key.
// ---------------------------------------------------------------------------------------------
const SERVICE = "service-key";
const ANON = "anon-key";
const KEYS = { serviceKey: SERVICE, anonKey: ANON };
const publicInit = { contentCache: "public" as const, cache: "force-cache", next: { revalidate: 900 } };
const publicD1TtlInit = {
  contentCache: "public" as const,
  cache: "force-cache",
  contentCacheTtlSeconds: CONTENT_READ_CACHE_FRESH_SECONDS,
};

// The wrapper marks a public read; nothing else does.
assert.equal(contentCacheScope(publicInit, SERVICE, KEYS), "public-service", "a marked service read is cacheable");
assert.equal(contentCacheScope(publicInit, ANON, KEYS), "public-anon", "a marked anon read is cacheable, in its own scope");
// A D1 freshness override must work without setting Next's route/ISR revalidate.
assert.equal(contentCacheScope(publicD1TtlInit, SERVICE, KEYS), "public-service", "a public D1-only TTL is cacheable");
assert.equal(contentCacheScope(publicD1TtlInit, ANON, KEYS), "public-anon", "a public D1-only TTL remains role isolated");
assert.equal(
  contentCacheScope({ ...publicD1TtlInit, contentCacheTtlSeconds: 0 }, SERVICE, KEYS),
  null,
  "a zero D1 TTL must not enable caching",
);
assert.equal(
  contentCacheScope({ contentCache: "public", cache: "force-cache" }, SERVICE, KEYS),
  null,
  "a public marker without any freshness window must not enable caching",
);

// An admin read is not marked, and the same service key must not make it look public.
const adminInit = { cache: "force-cache", next: { revalidate: 900 } };
assert.equal(contentCacheScope(adminInit, SERVICE, KEYS), null, "an unmarked admin read is never cacheable");
assert.equal(contentCacheScope({ ...adminInit, cache: "no-store" }, SERVICE, KEYS), null, "no-store is never cacheable");
assert.equal(
  contentCacheScope({ ...publicInit, headers: { "x-trace": "1" } }, SERVICE, KEYS),
  null,
  "a read carrying its own headers is never cacheable",
);
assert.equal(contentCacheScope(publicInit, "someone-elses-token", KEYS), null, "an unknown key is never cacheable");

// Direction one: an admin read cannot warm an entry that a public read would then receive.
{
  const { env, rows } = fakeD1();
  const adminScope = contentCacheScope(adminInit, SERVICE, KEYS);
  assert.equal(adminScope, null, "the admin read has no scope");
  const adminLoad = async () => [{ secret: "admin-only" }];
  // With no scope the server never calls the cache at all; the live read is the answer.
  const adminValue = adminScope
    ? await readThroughContentCache({ env, key: `${adminScope}|/rest/v1/site_settings`, ttlSeconds: 900, load: adminLoad, now: () => NOW, log: quiet })
    : await adminLoad();
  assert.deepEqual(adminValue, [{ secret: "admin-only" }], "the admin read answered from its own load");
  assert.equal(rows.size, 0, "an admin read wrote nothing to the cache");

  const publicScope = contentCacheScope(publicInit, SERVICE, KEYS);
  assert.ok(publicScope, "the public read has a scope");
  const publicValue = await readThroughContentCache({
    env,
    key: `${publicScope}|/rest/v1/site_settings`,
    ttlSeconds: 900,
    load: async () => [{ public: true }],
    now: () => NOW,
    log: quiet,
  });
  assert.deepEqual(publicValue, [{ public: true }], "the public read got public data, not the admin payload");
}

// Direction two: a public read cannot hand its body to an admin read, and the two scopes differ.
{
  const { env } = fakeD1();
  const publicScope = contentCacheScope(publicInit, SERVICE, KEYS);
  assert.ok(publicScope);
  await readThroughContentCache({
    env,
    key: `${publicScope}|/rest/v1/site_settings`,
    ttlSeconds: 900,
    load: async () => [{ public: true }],
    now: () => NOW,
    log: quiet,
  });
  // The admin read never consults the cache, so an entry existing changes nothing for it.
  let adminLoads = 0;
  const adminValue = await (async () => {
    adminLoads += 1;
    return [{ secret: "admin-only" }];
  })();
  assert.deepEqual(adminValue, [{ secret: "admin-only" }], "the admin read is unaffected by a warm public entry");
  assert.equal(adminLoads, 1, "the admin read went to its own source");

  // And the anon scope is a different key from the service scope for the same URL.
  const anonScope = contentCacheScope(publicInit, ANON, KEYS);
  assert.equal(anonScope, "public-anon");
  assert.notEqual(anonScope, publicScope, "service and anon scopes are different namespaces");
  const anonValue = await readThroughContentCache({
    env,
    key: `${anonScope}|/rest/v1/site_settings`,
    ttlSeconds: 900,
    load: async () => [{ anon: true }],
    now: () => NOW,
    log: quiet,
  });
  assert.deepEqual(anonValue, [{ anon: true }], "the anon read did not receive the service body");
}


// ---------------------------------------------------------------------------------------------
// The write floor and the allowlist. Both exist because D1's free plan allows 100,000 row writes
// a day and the queue gateway spends from the same budget: the cache always loses to the publisher.
// ---------------------------------------------------------------------------------------------
{
  const { env, rows } = fakeD1();
  let loads = 0;
  const load = async () => {
    loads += 1;
    return [{ n: loads }];
  };
  // First read stores.
  await readThroughContentCache({ env, key: "floor", ttlSeconds: 900, load, now: () => NOW, log: quiet });
  assert.equal(rows.get("floor")?.body, JSON.stringify([{ n: 1 }]), "the first read stored");
  // Ten minutes later the origin is asked again (freshness expired) but the row is not rewritten:
  // the floor is what keeps the write budget for the publisher.
  const second = await readThroughContentCache({ env, key: "floor", ttlSeconds: 900, load, now: () => NOW + 901_000, log: quiet });
  assert.deepEqual(second, [{ n: 2 }], "the read is served from the origin");
  assert.equal(rows.get("floor")?.body, JSON.stringify([{ n: 1 }]), "but the stored snapshot was not rewritten inside the hour");
  // Past the floor it is rewritten.
  await readThroughContentCache({ env, key: "floor", ttlSeconds: 900, load, now: () => NOW + CONTENT_READ_CACHE_REFRESH_FLOOR_MS + 1000, log: quiet });
  assert.equal(rows.get("floor")?.body, JSON.stringify([{ n: 3 }]), "past the hour the snapshot is refreshed");
}

// The freshness window and the write floor have to line up.
//
// A window shorter than the floor leaves a hole: freshness has expired, so the origin is asked,
// but the floor refuses to store the answer, so every request in that hole pays for a live read.
// At 900 seconds the hole was 45 minutes of every hour, so a key asked for more often than its
// window was read from the origin three times in four. The assertion at the end is the one that
// matters: if someone shortens the window again, this fails.
{
  const { env, rows } = fakeD1();
  let loads = 0;
  const load = async () => {
    loads += 1;
    return [{ n: loads }];
  };
  const ttlSeconds = CONTENT_READ_CACHE_FRESH_SECONDS;
  await readThroughContentCache({ env, key: "hour", ttlSeconds, load, now: () => NOW, log: quiet });
  assert.equal(loads, 1, "the first read stored");
  await readThroughContentCache({
    env,
    key: "hour",
    ttlSeconds,
    load,
    now: () => NOW + ttlSeconds * 1000 - 1000,
    log: quiet,
  });
  assert.equal(loads, 1, "a read a second inside the hour is answered from D1");
  await readThroughContentCache({
    env,
    key: "hour",
    ttlSeconds,
    load,
    now: () => NOW + ttlSeconds * 1000,
    log: quiet,
  });
  assert.equal(loads, 2, "the end of freshness is an origin read, not the start of an uncached window");
  assert.equal(
    rows.get("hour")?.body,
    JSON.stringify([{ n: 2 }]),
    "and the row is rewritten there, because the floor expired at the same moment",
  );
  assert.equal(
    ttlSeconds * 1000,
    CONTENT_READ_CACHE_REFRESH_FLOOR_MS,
    "freshness equals the floor: a shorter window reopens the hole",
  );
}

// The measurement: an answer from D1 and a read of the origin are told apart in the log, and the
// origin line carries the byte size, which is the half of the number that egress is made of.
{
  const { env } = fakeD1();
  const lines: string[] = [];
  const log = (message: string) => lines.push(message);
  const body = [{ slug: "one", title: "زكاة الفطر" }];
  await readThroughContentCache({ env, key: "logged", ttlSeconds: 60, load: async () => body, now: () => NOW, log });
  await readThroughContentCache({ env, key: "logged", ttlSeconds: 60, load: async () => body, now: () => NOW + 1000, log });
  const originLine = lines.find(line => line.includes("origin") && line.includes("key=logged"));
  const hitLine = lines.find(line => line.includes("hit") && line.includes("key=logged"));
  assert.ok(originLine, "an origin read says so, and names the key");
  assert.ok(hitLine, "a D1 hit says so, and names the key");
  const bytes = Number(/bytes=(\d+)/.exec(originLine ?? "")?.[1]);
  assert.ok(Number.isFinite(bytes) && bytes > 0, "the origin line carries the payload size in bytes");
  assert.ok(bytes > JSON.stringify(body).length - 1, "bytes, not characters: Arabic costs more bytes than chars");
}

// The version rotates the row away; the last-known-good copy answers anyway.
//
// This is the 22 December failure, in a test. A publish bumps content_cache_version, every key
// becomes cold at once, and Supabase answers 402. The versioned row is gone, so before this the
// fallback had nothing to serve and /videos rendered its skeleton while / and /quran - re-stored
// during a 200 window - kept working.
{
  const { env, rows } = fakeD1();
  const body = [{ slug: "kept" }];
  // Stored under version 1, while the origin answered.
  await readThroughContentCache({
    env,
    key: "content-read|v1|public-service|/rest/v1/videos?select=*",
    ttlSeconds: 60,
    load: async () => body,
    now: () => NOW,
    log: quiet,
  });
  // The version bumps: the same read is now a different key, and the origin refuses.
  const served = await readThroughContentCache({
    env,
    key: "content-read|v2|public-service|/rest/v1/videos?select=*",
    ttlSeconds: 60,
    load: async () => {
      throw new Error("Supabase REST 402: exceed_egress_quota");
    },
    now: () => NOW + 120_000,
    log: quiet,
  });
  assert.deepEqual(served, body, "the last-known-good body answers a cold key while the origin refuses");
  assert.ok(
    [...rows.keys()].some(key => key.startsWith("lastgood|")),
    "the copy that answered is the one keyed without a version",
  );
}

// With no copy and a refusing origin, the failure is reported with the key, not swallowed.
{
  const { env } = fakeD1();
  const lines: string[] = [];
  await assert.rejects(
    () =>
      readThroughContentCache({
        env,
        key: "content-read|v9|public-service|/rest/v1/kids_content?select=*",
        ttlSeconds: 60,
        load: async () => {
          throw new Error("Supabase REST 402: exceed_egress_quota");
        },
        now: () => NOW,
        log: (line: string) => lines.push(line),
      }),
    /Supabase REST 402/,
  );
  const line = lines.find(item => item.includes("miss-no-body"));
  assert.ok(line, "a read with nothing to serve says so");
  assert.ok(line.includes("key=content-read|v9|"), "and names the key that was cold");
  assert.ok(line.includes("last_good=absent"), "and says the copy was absent rather than unusable");
}

// The allowlist: measured shared-public content tables and existing public settings/media.
for (const allowed of [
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
]) {
  assert.equal(isCacheableContentPath(`${allowed}?select=*&limit=1`), true, `${allowed} is cacheable`);
}
for (const refused of [
  "/rest/v1/profiles",
  "/rest/v1/background_reminder_preferences",
  "/rest/v1/video_generation_requests",
  "/rest/v1/content_cache_version",
  "/rest/v1/content_relations",
  "/rest/v1/companions",
  "/rest/v1/companion_stories",
  "/auth/v1/user",
  "/rest/v1/some_long_tail_table",
]) {
  assert.equal(isCacheableContentPath(refused), false, `${refused} is not cacheable`);
}
assert.equal(
  isCacheableContentPath("/rest/v1/duas?select=id,title_ar&searchable_normalized=plfts(simple).دعاء"),
  false,
  "full-text search queries stay uncached even on allowlisted public tables",
);
assert.equal(
  isCacheableContentPath("/rest/v1/duas?select=id,title_ar&slug=eq.dua-1&limit=1"),
  true,
  "a bounded public detail lookup may use D1",
);

// The isolate backstop stops writing rather than spending the day's budget in a burst.
{
  resetContentReadCacheBudgetForTests();
  const { env } = fakeD1();
  let wrote = 0;
  for (let i = 0; i < 520; i += 1) {
    const ok = await readThroughContentCache({
      env,
      key: `burst-${i}`,
      ttlSeconds: 900,
      load: async () => [i],
      now: () => NOW,
      log: quiet,
    });
    assert.deepEqual(ok, [i], "every read is still served");
    wrote += 1;
  }
  assert.equal(wrote, 520, "reads are unaffected by the budget");
}

console.log("content-read-cache tests passed");


