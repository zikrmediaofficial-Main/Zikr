import assert from "node:assert/strict";

import {
  RESERVED_CACHE_KEY_PARAMS,
  UNAVAILABLE_RENDER_MARKER,
  UNAVAILABLE_TTL_SECONDS,
  publicPageCacheKey,
  readStoredPage,
  storePageUnlessUnavailable,
  unavailableKeyFor,
} from "../../src/lib/worker-cache-store";

/**
 * A failure must never displace a good copy.
 *
 * Measured on 22 December on the build serving 360dd1f6: the healthy /videos entry carried
 * `public, max-age=86400`, and the card was written on that same key with a 60-second TTL. So one
 * failed origin read replaced a day-long good entry with a minute of "unavailable", and after the
 * minute expired there was no entry at all - the good copy was gone, not waiting behind the card.
 * That is not the trade the marked-TTL rule was argued for: it was supposed to bound how long a
 * card is served, not to let a single 402 destroy a working page.
 *
 * The fix is a second key. The card is stored under the page's key plus __zu, and the read checks
 * the good key first. Two properties are the point of the change, and both are driven here through
 * the same functions the Worker calls:
 *
 *   1. a failed read cannot evict or overwrite an existing good entry;
 *   2. after the good entry expires while the origin still fails, the card is served rather than
 *      the page going back to a render per visitor.
 */

type Entry = { body: string; ttlSeconds: number | null; expiresAt: number | null };

function fakeCache(now: () => number) {
  const entries = new Map<string, Entry>();
  const writes: Array<{ url: string; ttl: number | null }> = [];
  return {
    entries,
    writes,
    cache: {
      put: async (key: Request, response: Response) => {
        const cacheControl = response.headers.get("cache-control") ?? "";
        const match = /max-age=(\d+)/.exec(cacheControl);
        const ttl = match ? Number(match[1]) : null;
        entries.set(key.url, {
          body: await response.text(),
          ttlSeconds: ttl,
          expiresAt: ttl === null ? null : now() + ttl * 1000,
        });
        writes.push({ url: key.url, ttl });
      },
      match: async (key: Request) => {
        const entry = entries.get(key.url);
        if (!entry) return undefined;
        if (entry.expiresAt !== null && entry.expiresAt <= now()) {
          entries.delete(key.url);
          return undefined;
        }
        return new Response(entry.body, { status: 200, headers: { "content-type": "text/html" } });
      },
      delete: async (key: Request) => entries.delete(key.url),
    },
  };
}

const pageUrl = new URL("https://cache.example/videos");
const key = publicPageCacheKey(pageUrl, "1.test");
const prepare = (response: Response, ttlSeconds?: number) =>
  new Response(response.body, {
    status: 200,
    headers: {
      ...Object.fromEntries(response.headers),
      "cache-control": `public, max-age=${ttlSeconds ?? 86_400}`,
    },
  });

const GOOD = `<html><body><a href="/videos/one">one</a><a href="/videos/two">two</a></body></html>`;
const CARD = `<html><body><div ${UNAVAILABLE_RENDER_MARKER}>الفيديوهات غير متاحة الآن</div></body></html>`;

// 0. The two keys are different, and the card's key is derived from the page's rather than invented.
{
  const cardKey = unavailableKeyFor(key);
  assert.notEqual(cardKey.url, key.url, "the card is stored somewhere other than the page");
  assert.equal(
    new URL(cardKey.url).searchParams.get(RESERVED_CACHE_KEY_PARAMS.unavailable),
    "1",
    "the card's key is the page's key plus the documented parameter",
  );
  assert.equal(
    new URL(cardKey.url).searchParams.get(RESERVED_CACHE_KEY_PARAMS.version),
    "1.test",
    "and it keeps the version token, so a bump retires the card with everything else",
  );
}

// Reserved input cannot cross the healthy/card boundary; application queries still vary the key.
{
  const ordinary = new URL("?category=faith&tag=one&tag=two&blank=", pageUrl);
  const withReserved = new URL(ordinary);
  for (const name of Object.values(RESERVED_CACHE_KEY_PARAMS)) {
    withReserved.searchParams.append(name, "1");
    withReserved.searchParams.append(name, "1.test");
  }
  const healthy = publicPageCacheKey(ordinary, "1.test");
  const healthyWithReserved = publicPageCacheKey(withReserved, "1.test");
  const unavailable = unavailableKeyFor(healthy);
  const unavailableWithReserved = unavailableKeyFor(healthyWithReserved);
  assert.equal(healthyWithReserved.url, healthy.url);
  assert.equal(unavailableWithReserved.url, unavailable.url);
  assert.notEqual(healthyWithReserved.url, unavailable.url);
  assert.equal(publicPageCacheKey(new URL(unavailable.url), "1.test").url, healthy.url);

  const retained = new URL(healthyWithReserved.url).searchParams;
  retained.delete(RESERVED_CACHE_KEY_PARAMS.version);
  assert.deepEqual([...retained], [...ordinary.searchParams]);
  const different = new URL(ordinary);
  different.searchParams.set("category", "history");
  const otherHealthy = publicPageCacheKey(different, "1.test");
  assert.notEqual(otherHealthy.url, healthy.url);
  assert.notEqual(unavailableKeyFor(otherHealthy).url, unavailable.url);
}

// 1. A FAILED READ CANNOT EVICT OR OVERWRITE AN EXISTING GOOD ENTRY.
{
  const clock = 1_000_000;
  const { cache, entries } = fakeCache(() => clock);
  const good = new Response(GOOD, { status: 200, headers: { "content-type": "text/html" } });
  await storePageUnlessUnavailable(cache, key, good, prepare);
  const goodBefore = entries.get(key.url);
  assert.ok(goodBefore, "the good page is stored under the page's own key");

  // The origin now fails, and the page renders its card.
  const card = new Response(CARD, { status: 200, headers: { "content-type": "text/html" } });
  const outcome = await storePageUnlessUnavailable(cache, key, card, prepare);
  assert.equal(outcome, "stored-unavailable");

  const goodAfter = entries.get(key.url);
  assert.equal(goodAfter?.body, GOOD, "the good entry is untouched: a failure did not overwrite it");
  assert.equal(goodAfter?.ttlSeconds, 86_400, "and it still carries the page TTL, not the minute");
  assert.equal(
    entries.get(unavailableKeyFor(key).url)?.body,
    CARD,
    "the card went to its own key",
  );

  // And the reader still gets the good page, not the card.
  const served = await readStoredPage(cache, key);
  assert.equal(await served?.text(), GOOD, "the good entry keeps serving through the outage");
}

// 2. AFTER THE GOOD ENTRY EXPIRES WITH THE ORIGIN STILL FAILING, THE CARD IS SERVED.
//
// The card's own minute does not outlive the day, so this is not "a card waits behind the page": it
// is that the failure path still ends in a stored card. The miss re-renders once, stores the card,
// and the visitors behind it are served from it - one render per colo per minute, which is the
// cost the marked-TTL rule accepted, and not a render per visitor.
{
  let clock = 1_000_000;
  const { cache } = fakeCache(() => clock);
  await storePageUnlessUnavailable(
    cache,
    key,
    new Response(GOOD, { status: 200, headers: { "content-type": "text/html" } }),
    prepare,
  );

  // Past the page TTL with the origin still failing: nothing to serve, so the caller renders.
  clock += 86_400_000 + 1;
  assert.equal(await readStoredPage(cache, key), null, "an expired good entry is a miss, not a stale answer");

  // That render fails, and the card it produces is stored.
  const outcome = await storePageUnlessUnavailable(
    cache,
    key,
    new Response(CARD, { status: 200, headers: { "content-type": "text/html" } }),
    prepare,
  );
  assert.equal(outcome, "stored-unavailable");

  const served = await readStoredPage(cache, key);
  assert.ok(served, "the next visitor is served from the stored card rather than paying a render");
  assert.equal(await served?.text(), CARD, "and what it serves is the card, which tells the reader the truth");

  // The card is a floor on the outage, not a second cache: it is gone when its minute is.
  clock += 60_001;
  assert.equal(await readStoredPage(cache, key), null, "the card does not outlive its minute");
}

// 3. The card's minute is a floor, not a replacement: it is written with the short TTL and expires
//    on its own, and a good page stored afterwards removes it rather than leaving it to resurrect.
{
  let clock = 1_000_000;
  const { cache, entries, writes } = fakeCache(() => clock);
  await storePageUnlessUnavailable(
    cache,
    key,
    new Response(CARD, { status: 200, headers: { "content-type": "text/html" } }),
    prepare,
  );
  assert.equal(writes.at(-1)?.ttl, UNAVAILABLE_TTL_SECONDS, "the card is stored for a minute");
  assert.equal(UNAVAILABLE_TTL_SECONDS, 60);

  // The origin recovers and a good page is stored: the card must not survive to be served later.
  await storePageUnlessUnavailable(
    cache,
    key,
    new Response(GOOD, { status: 200, headers: { "content-type": "text/html" } }),
    prepare,
  );
  assert.equal(entries.get(unavailableKeyFor(key).url), undefined, "a good store clears the stale card");
  assert.equal(await (await readStoredPage(cache, key))?.text(), GOOD);

  // And with nothing stored at all, the read answers nothing so the caller renders from the origin.
  clock += 86_400_000 + 1;
  assert.equal(await readStoredPage(cache, key), null, "an empty cache is a miss, not a fabricated answer");
}

console.log("worker cache: a failure is stored on its own key, so it cannot displace a good copy");
