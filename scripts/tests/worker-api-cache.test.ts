import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  PUBLIC_SEARCH_CACHE_TTL_SECONDS,
  canStorePublicSearchResponse,
  preparePublicSearchCacheResponse,
  publicSearchCacheKey,
} from "../../src/lib/worker-api-cache";

const request = (url: string, init?: RequestInit) =>
  new Request(url, { method: "GET", ...init });

// ── Only public, valid search GET requests receive a key ─────────────────────
{
  const key = publicSearchCacheKey(request(
    "https://zikrmediaofficial.dpdns.org/api/search?q=%20%D8%B0%D9%83%D8%B1%20&locale=en&unused=1",
  ));
  assert.ok(key);
  assert.equal(
    key.url,
    "https://zikrmediaofficial.dpdns.org/api/search?q=%D8%B0%D9%83%D8%B1&locale=en",
    "trim query whitespace and remove parameters the route does not read",
  );

  const arabicDefault = publicSearchCacheKey(request(
    "https://zikrmediaofficial.dpdns.org/api/search?q=hadith&locale=fr",
  ));
  assert.equal(
    arabicDefault?.url,
    "https://zikrmediaofficial.dpdns.org/api/search?q=hadith&locale=ar",
    "the route maps every non-English locale to Arabic",
  );

  const english = publicSearchCacheKey(request(
    "https://zikrmediaofficial.dpdns.org/api/search?q=hadith&locale=en",
  ));
  assert.notEqual(english?.url, arabicDefault?.url, "Arabic and English results never share a cache key");

  for (const invalid of [
    request("https://zikrmediaofficial.dpdns.org/api/search?q=x"),
    request(`https://zikrmediaofficial.dpdns.org/api/search?q=${"x".repeat(101)}`),
    request("https://zikrmediaofficial.dpdns.org/api/other?q=hadith"),
    new Request("https://zikrmediaofficial.dpdns.org/api/search?q=hadith", { method: "POST" }),
    request("https://zikrmediaofficial.dpdns.org/api/search?q=hadith", {
      headers: { authorization: "Bearer token" },
    }),
  ]) {
    assert.equal(publicSearchCacheKey(invalid), null, "invalid, private or non-search requests are not cached");
  }
  assert.equal(
    publicSearchCacheKey(request("https://zikrmediaofficial.dpdns.org/api/search?q=hadith"), true),
    null,
    "a request carrying reader identity is never cached",
  );
}

// ── Only explicitly public successful JSON responses are stored ────────────
{
  const healthy = new Response(JSON.stringify([{ title: "Hadith" }]), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=60, stale-while-revalidate=300",
    },
  });
  assert.equal(canStorePublicSearchResponse(healthy), true);

  for (const response of [
    new Response("{}", { status: 500, headers: { "content-type": "application/json", "cache-control": "public" } }),
    new Response("{}", { status: 200, headers: { "content-type": "text/plain", "cache-control": "public" } }),
    new Response("{}", { status: 200, headers: { "content-type": "application/json", "cache-control": "no-store" } }),
    new Response("{}", { status: 200, headers: { "content-type": "application/json", "cache-control": "private, no-store" } }),
    new Response("{}", { status: 200, headers: { "content-type": "application/json", "cache-control": "public", vary: "Cookie" } }),
    new Response("{}", { status: 200, headers: { "content-type": "application/json", "cache-control": "public", vary: "*" } }),
    new Response("{}", { status: 200, headers: {
      "content-type": "application/json",
      "cache-control": "public",
      "set-cookie": "session=secret",
    } }),
  ]) {
    assert.equal(canStorePublicSearchResponse(response), false, "unsafe or non-success responses are not stored");
  }

  const stored = preparePublicSearchCacheResponse(healthy.clone());
  assert.equal(
    stored.headers.get("cache-control"),
    `public, max-age=${PUBLIC_SEARCH_CACHE_TTL_SECONDS}, s-maxage=${PUBLIC_SEARCH_CACHE_TTL_SECONDS}, stale-while-revalidate=300`,
  );
  assert.equal(stored.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(await stored.text(), '[{"title":"Hadith"}]');
}


  const workerSource = readFileSync("worker.ts", "utf8");
  assert.match(
    workerSource,
    /url\.pathname === ["']\/api\/search["']\) return finish\(await servePublicSearchApiWithCache/,
    "the public API cache policy must be wired into the Worker fetch path",
  );

console.log("worker API cache: normalized public search keys and safe one-minute JSON caching");
