import assert from "node:assert/strict";
import { bumpD1CacheVersion, readD1CacheVersion } from "../../src/lib/cache-version-d1";

/**
 * The cache version token, read from D1.
 *
 * The token rides in the cache key, so it is what makes a bump visible. Reading it from Supabase
 * means the one invalidation mechanism depends on the one service that can stop answering. These
 * assertions hold both halves: D1 answers when it can, and when it cannot the caller is told so
 * with a null rather than a made-up token that would pin the cache to a value nobody wrote.
 */

const logs: string[] = [];
const log = (message: string) => logs.push(message);

// 1. D1 answers: the row's version comes back as a string, whichever type D1 stored.
{
  const env = { CACHE_DB: { prepare: () => ({ first: async () => ({ version: 1797715901725 }) }) } };
  assert.equal(await readD1CacheVersion(env, log), "1797715901725");
  const stringEnv = { CACHE_DB: { prepare: () => ({ first: async () => ({ version: "42" }) }) } };
  assert.equal(await readD1CacheVersion(stringEnv, log), "42");
}

// 2. No binding: the Worker has not been given the database, and must behave exactly as before.
{
  assert.equal(await readD1CacheVersion({}, log), null);
  assert.equal(await readD1CacheVersion({ CACHE_DB: {} }, log), null);
  // The bump passes the env it was given straight through, so this read is reached with an absent
  // env in the same Worker. It is the same no-binding answer, not a new one.
  assert.equal(await readD1CacheVersion(null, log), null);
  assert.equal(await readD1CacheVersion(undefined, log), null);
}

// 3. A missing row is not a version. Falling through beats inventing a token.
{
  logs.length = 0;
  const env = { CACHE_DB: { prepare: () => ({ first: async () => null }) } };
  assert.equal(await readD1CacheVersion(env, log), null);
  assert.match(logs.join("\n"), /row is missing/);
}

// 4. A D1 error falls through too, and says so - an invisible failure here is a cache that quietly
//    stopped invalidating, which is the whole reason this read exists.
{
  logs.length = 0;
  const env = {
    CACHE_DB: {
      prepare: () => ({
        first: async () => {
          throw new Error("D1_ERROR: no such table: content_cache_version");
        },
      }),
    },
  };
  assert.equal(await readD1CacheVersion(env, log), null);
  assert.match(logs.join("\n"), /D1 cache-version read failed/);
}

// 5. The statement has to be the one that reads the public-pages row - a different id would return
//    another row's version and the cache would key on the wrong thing.
{
  let seen = "";
  const env = {
    CACHE_DB: {
      prepare: (sql: string) => {
        seen = sql;
        return { first: async () => ({ version: 1 }) };
      },
    },
  };
  await readD1CacheVersion(env, log);
  assert.match(seen, /content_cache_version/);
  assert.match(seen, /'public-pages'/);
  assert.match(seen, /^\s*select\s+version\s+from\s+/i);
}

// 6. The bump moves the row and reads the value back, so the caller reports the stored token rather
//    than a number it computed. This is the write the section save depends on.
{
  logs.length = 0;
  let ran = "";
  const env = {
    CACHE_DB: {
      prepare: (sql: string) => {
        if (/^\s*update/i.test(sql)) {
          ran = sql;
          return { run: async () => ({ meta: { changes: 1 } }) };
        }
        return { first: async () => ({ version: 7 }) };
      },
    },
  };
  const result = await bumpD1CacheVersion(env, log);
  assert.deepEqual(result, { bumped: true, version: "7" });
  assert.match(ran, /^\s*update\s+content_cache_version/i);
  assert.match(ran, /version\s*=\s*version\s*\+\s*1/i);
  assert.match(ran, /'public-pages'/);
}

// 7. Every way the bump can fail is reported, not swallowed. A bump that changed no row is the
//    stale-navigation bug itself: the token did not move, so nothing was retired.
{
  logs.length = 0;
  const noBinding = await bumpD1CacheVersion({}, log);
  assert.equal(noBinding.bumped, false);
  assert.match(logs.join("\n"), /no CACHE_DB binding/);

  logs.length = 0;
  const noRun = await bumpD1CacheVersion({ CACHE_DB: { prepare: () => ({ first: async () => ({ version: 1 }) }) } }, log);
  assert.equal(noRun.bumped, false);
  assert.match(logs.join("\n"), /cannot run a statement/);

  logs.length = 0;
  const zeroRows = await bumpD1CacheVersion(
    { CACHE_DB: { prepare: () => ({ run: async () => ({ meta: { changes: 0 } }) }) } },
    log,
  );
  assert.deepEqual(zeroRows, { bumped: false, version: null, reason: "no row updated" });
  assert.match(logs.join("\n"), /updated no row/);

  logs.length = 0;
  const throws = await bumpD1CacheVersion(
    {
      CACHE_DB: {
        prepare: () => ({
          run: async () => {
            throw new Error("D1_ERROR: database is locked");
          },
        }),
      },
    },
    log,
  );
  assert.equal(throws.bumped, false);
  assert.match(throws.reason ?? "", /locked/);
  assert.match(logs.join("\n"), /bump failed/);
}

console.log("Cache version from D1 passed: answers when bound, falls through with a reason when it cannot, and every failed bump says so.");
