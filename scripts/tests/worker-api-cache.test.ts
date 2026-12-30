import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  PUBLIC_API_CACHE_SCOPE_HEADER,
  PUBLIC_API_CACHE_SCOPE_PUBLIC,
  PUBLIC_SEARCH_CACHE_TTL_SECONDS,
  canStorePublicApiResponse,
  preparePublicSearchCacheResponse,
  publicSearchCacheKey,
  stripPublicApiCacheScope,
} from "../../src/lib/worker-api-cache";

function jsonResponse(headers: Record<string, string>, status = 200): Response {
  return new Response(JSON.stringify([{ ok: true }]), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

// The class this file exists for. Production answered `x-zikr-api-cache: miss` on every
// /api/search request because the framework rewrote the route's `public` Cache-Control to
// `no-cache, no-store` before the Worker saw it, so a test that read Cache-Control could
// never pass. The scope mark is what decides now: a response that says no-store but carries
// the mark is stored, and one that says public without the mark is not.
assert.equal(
  canStorePublicApiResponse(
    jsonResponse({ "cache-control": "no-cache, no-store, must-revalidate", [PUBLIC_API_CACHE_SCOPE_HEADER]: PUBLIC_API_CACHE_SCOPE_PUBLIC }),
  ),
  true,
  "a rewritten Cache-Control must not disarm the cache when the route marked the response",
);

assert.equal(
  canStorePublicApiResponse(jsonResponse({ "cache-control": "public, max-age=60" })),
  false,
  "a public Cache-Control with no mark must not be stored: that is the signal that never worked",
);

assert.equal(
  canStorePublicApiResponse(
    jsonResponse({ "cache-control": "no-cache, no-store, must-revalidate", [PUBLIC_API_CACHE_SCOPE_HEADER]: "private" }),
  ),
  false,
  "only the public mark permits storage",
);

// The two cases the search lane settled with us, named because the difference between them is
// the whole reason this cache is safe to switch on.
const mark = { [PUBLIC_API_CACHE_SCOPE_HEADER]: PUBLIC_API_CACHE_SCOPE_PUBLIC };

// A corpus-load failure answers 503 with x-zikr-search-source: unavailable. A non-200 is never
// stored, so the failure cannot be cached even though the route still carries the mark: the mark
// is an opt-in, never an override.
assert.equal(
  canStorePublicApiResponse(
    jsonResponse({ ...mark, "x-zikr-search-source": "unavailable" }, 503),
  ),
  false,
  "a corpus-load failure must never be stored",
);

// A genuine no-match answers 200 with an empty array, and that IS a real answer. It has to be
// stored: treating it as a failure would make every no-match a miss and send it back to the
// search work this cache exists to avoid, which is the opposite of the fix.
assert.equal(
  canStorePublicApiResponse(
    new Response("[]", { status: 200, headers: { "content-type": "application/json", ...mark } }),
  ),
  true,
  "an empty answer with a 200 is a real no-match and is stored",
);

// The rest of the contract is unchanged: nothing that a reader could make differ, and
// nothing that failed.
assert.equal(canStorePublicApiResponse(jsonResponse(mark, 502)), false);
assert.equal(canStorePublicApiResponse(jsonResponse({ ...mark, "set-cookie": "a=b" })), false);
assert.equal(canStorePublicApiResponse(jsonResponse({ ...mark, vary: "cookie" })), false);
assert.equal(canStorePublicApiResponse(jsonResponse({ ...mark, vary: "authorization" })), false);
assert.equal(canStorePublicApiResponse(jsonResponse({ ...mark, vary: "*" })), false);
assert.equal(
  canStorePublicApiResponse(
    new Response("<!doctype html>", {
      headers: { "content-type": "text/html", ...mark },
    }),
  ),
  false,
);

// The mark is stripped from what a reader receives, and from what is stored, while the stored
// copy reports the lifetime the cache contract names rather than the route's own header.
const prepared = preparePublicSearchCacheResponse(
  jsonResponse({ "cache-control": "no-cache, no-store, must-revalidate", age: "12", ...mark }),
);
assert.equal(prepared.headers.get(PUBLIC_API_CACHE_SCOPE_HEADER), null);
assert.equal(prepared.headers.get("age"), null);
const storedControl = prepared.headers.get("cache-control") ?? "";
assert.match(storedControl, /public/);
assert.match(storedControl, new RegExp(`s-maxage=${PUBLIC_SEARCH_CACHE_TTL_SECONDS}`));

assert.equal(prepared.headers.get("content-type"), "application/json; charset=utf-8");
assert.equal(await prepared.text(), '[{"ok":true}]');

const stripped = stripPublicApiCacheScope(jsonResponse(mark));
assert.equal(stripped.headers.get(PUBLIC_API_CACHE_SCOPE_HEADER), null);

// A response that never carried the mark is returned as it was, so the strip costs nothing on
// the paths that were never cacheable.
const plain = jsonResponse({ "cache-control": "no-store" });
assert.equal(stripPublicApiCacheScope(plain), plain);

// The key is unchanged: one path, two inputs, and no entry for a request that identifies a
// reader or that is not a GET.
function keyFor(path: string, init: RequestInit = {}, carriesReaderIdentity = false): Request | null {
  return publicSearchCacheKey(new Request(`https://zikr.example${path}`, init), carriesReaderIdentity);
}

const key = keyFor("/api/search?q=zakat&locale=fr&utm=1");
assert.ok(key);
const keyUrl = new URL(key.url);
assert.equal(keyUrl.pathname, "/api/search");
assert.equal(keyUrl.searchParams.get("q"), "zakat");
assert.equal(keyUrl.searchParams.get("locale"), "ar");
assert.equal(keyUrl.searchParams.get("utm"), null);

assert.equal(keyFor("/api/search?q=a"), null, "a one-character query is not cached");
assert.equal(keyFor("/api/search?q=zakat", { method: "POST" }), null);
assert.equal(keyFor("/api/search?q=zakat", { headers: { authorization: "Bearer x" } }), null);
assert.equal(keyFor("/api/search?q=zakat", {}, true), null);
assert.equal(keyFor("/api/kids/social-posts"), null, "the search key never covers another path");

// The policy has to be wired into the Worker fetch path, not only exported: a cache module that
// nothing calls is the state this file was written to catch.
const workerSource = readFileSync("worker.ts", "utf8");
assert.match(
  workerSource,
  /url\.pathname === ["']\/api\/search["']\) return finish\(await servePublicSearchApiWithCache/,
  "the public API cache policy must be wired into the Worker fetch path",
);

console.log("worker-api-cache: ok");
