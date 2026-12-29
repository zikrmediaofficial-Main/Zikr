import assert from "node:assert/strict";

import {
  PUBLIC_SEARCH_CACHE_TTL_SECONDS,
  canStorePublicApiResponse,
  preparePublicApiCacheResponse,
  publicApiCacheKey,
  publicApiCacheTtlSeconds,
} from "../../src/lib/worker-api-cache";

// The allowlist decides what may be stored at all, so the two entries and one refusal are
// asserted by name: a path that joins the table without a per-reader review is the mistake
// this file exists to make loud.
assert.equal(publicApiCacheTtlSeconds("/api/search"), PUBLIC_SEARCH_CACHE_TTL_SECONDS);
assert.equal(publicApiCacheTtlSeconds("/api/kids/social-posts"), 300);
for (const path of [
  "/api/prayer-times",
  "/api/kids/social-posts/",
  "/api/admin/data-health",
  "/api/health",
  "/admin/settings",
  "/prayer-times",
]) {
  assert.equal(publicApiCacheTtlSeconds(path), null, `${path} must not be storable`);
}

function keyFor(
  path: string,
  init: RequestInit = {},
  carriesReaderIdentity = false,
): Request | null {
  return publicApiCacheKey(new Request(`https://zikr.example${path}`, init), carriesReaderIdentity);
}

// The kids feed reads no query parameter, so one that a campaign or a stale client appends must
// not open a second entry for the same bytes.
const feedKey = keyFor("/api/kids/social-posts?utm_source=whatsapp");
assert.ok(feedKey);
assert.equal(new URL(feedKey.url).pathname, "/api/kids/social-posts");
assert.equal(new URL(feedKey.url).search, "");

// Nothing that identifies a reader may be stored, and a POST is never a cache key.
assert.equal(keyFor("/api/kids/social-posts", { headers: { authorization: "Bearer x" } }), null);
assert.equal(keyFor("/api/kids/social-posts", {}, true), null);
assert.equal(keyFor("/api/kids/social-posts", { method: "POST" }), null);
assert.equal(keyFor("/api/prayer-times?latitude=30.04&longitude=31.24"), null);

// Search keeps its own normalization: q and locale are the only two inputs that change the
// body, and every non-English locale resolves to Arabic.
const searchKey = keyFor("/api/search?q=zakat&locale=fr&utm=1");
assert.ok(searchKey);
const searchUrl = new URL(searchKey.url);
assert.equal(searchUrl.searchParams.get("q"), "zakat");
assert.equal(searchUrl.searchParams.get("locale"), "ar");

function jsonResponse(headers: Record<string, string>, status = 200): Response {
  return new Response(JSON.stringify({ ok: true }), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

assert.equal(canStorePublicApiResponse(jsonResponse({ "cache-control": "public, s-maxage=300" })), true);
assert.equal(canStorePublicApiResponse(jsonResponse({ "cache-control": "private, no-store" })), false);
assert.equal(canStorePublicApiResponse(jsonResponse({ "cache-control": "public, s-maxage=300" }, 503)), false);
assert.equal(canStorePublicApiResponse(jsonResponse({ "cache-control": "public", "set-cookie": "a=b" })), false);
assert.equal(canStorePublicApiResponse(jsonResponse({ "cache-control": "public", vary: "cookie" })), false);
assert.equal(
  canStorePublicApiResponse(
    new Response("<!doctype html>", { headers: { "content-type": "text/html", "cache-control": "public" } }),
  ),
  false,
);

// A stored copy reports the lifetime its path asked for, and never the age of the response it
// was made from.
const prepared = preparePublicApiCacheResponse(
  jsonResponse({ "cache-control": "public, max-age=60, s-maxage=300", age: "12" }),
  300,
);
assert.equal(prepared.headers.get("age"), null);
const storedControl = prepared.headers.get("cache-control") ?? "";
assert.match(storedControl, /public/);
assert.match(storedControl, /s-maxage=300/);
assert.match(storedControl, /stale-while-revalidate=/);

console.log("worker-api-cache: ok");
