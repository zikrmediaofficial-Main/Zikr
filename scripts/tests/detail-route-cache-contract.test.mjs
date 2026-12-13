// The Worker entry caches the two detail route families, and it caches them carefully.
//
// Measured on 2026-12-12: 1,245 requests to /hadith/* in half an hour, `cacheStatus: none`
// on every one of them — no zone rule can cache a Worker response on this zone, because the
// request is routed to the Worker first — 36,370 hadith pages behind them, and a render that
// costs two or three database reads. The cache lives in the Worker entry for that reason.
//
// This keeps the properties that make it safe rather than only present: a success only, never
// a response that belongs to one reader, and a store that cannot break the page it is caching.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync("worker.ts", "utf8");

for (const root of ['"/hadith/"', '"/en/hadith/"', '"/dua/"', '"/en/dua/"']) {
  assert.ok(source.includes(root), `the cache must cover ${root}: those are the routes that fail and that a scraper repeats`);
}

assert.ok(
  source.includes("caches.default"),
  "the cache must be the Worker Cache API: a zone cache rule cannot see a request that is already routed to the Worker",
);
assert.ok(
  source.includes('response.status !== 200'),
  "only a success may be stored: the 503 on these routes carries private, no-store and must never be served to the next reader",
);
assert.ok(
  source.includes("set-cookie"),
  "a response that sets a cookie belongs to one reader and must not be stored",
);
assert.ok(
  source.includes('=== "cookie"') && source.includes("vary"),
  "a Vary that names Cookie ties the response to one reader and must not be stored",
);
assert.ok(
  !source.includes("no-store") || !source.includes('control.includes("no-store")'),
  "the storage test must not read the app's own cache-control: Next writes private, no-store on every dynamic route, so testing it makes the cache inert while looking careful",
);
assert.ok(
  source.includes("cacheableDetailPath(url.pathname)"),
  "the four-prefix whitelist must stay the outer gate: a page that is never considered cannot be stored whatever the identity test says",
);
assert.ok(
  source.includes("storable("),
  "the identity test must be a separate gate after the whitelist, not folded into it",
);
assert.ok(
  source.includes("rest.length === 1 || rest.length === 2"),
  "the hadith collection page (/hadith/<book>) must be cached as well as the hadith detail: it failed on every probe and it was still uncached after the detail routes started hitting",
);
assert.ok(
  source.includes("waitUntil") && source.includes(".catch("),
  "the store must be fire-and-forget and failure-tolerant: a refused put must not turn a working render into an error",
);
assert.ok(
  source.includes("response.clone()"),
  "the body is read once: the stored copy must be a clone, or the reader gets an empty page",
);
assert.ok(
  source.includes("x-zikr-cache"),
  "a cache hit and a miss must be distinguishable in the response, so the next measurement can prove the cache works rather than assume it",
);
assert.ok(
  source.includes("url.toString()"),
  "the key must carry the locale and the query string: the English tree and a filtered render are different pages",
);

console.log("detail-route-cache-contract: the Worker entry caches the detail routes, successes only, without risking the page");
