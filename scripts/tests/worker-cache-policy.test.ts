import assert from "node:assert/strict";

import {
  cacheTtlSeconds,
  cacheablePublicPath,
} from "../../src/lib/worker-cache-policy";

// The sitemap index rebuilds its entry catalogue and newest lastmod. Its route
// explicitly declares a 15-minute public cache window; the Worker must honour it.
assert.equal(cacheablePublicPath("/sitemap-index.xml"), true);
assert.equal(cacheTtlSeconds("/sitemap-index.xml"), 900);
assert.equal(cacheablePublicPath("/manifest.webmanifest"), true);
assert.equal(cacheTtlSeconds("/manifest.webmanifest"), 900);

// Keep private and API surfaces outside the public HTML cache allowlist.
for (const path of [
  "/api/search",
  "/api/admin/health",
  "/api/prayer-times",
  "/admin/settings",
  "/profile",
  "/settings",
  "/auth/callback",
]) {
  assert.equal(cacheablePublicPath(path), false, `${path} must not enter the public page cache`);
}

// Existing public hubs and detail paths continue to be eligible.
assert.equal(cacheablePublicPath("/hadith/bukhari/1"), true);
assert.equal(cacheablePublicPath("/videos"), true);

// The pages that were still rendering on the Worker for every visitor on 2026-12-29. Each one
// answered "private, no-cache, no-store" with no cf-cache-status, and 13 to 38 percent of them died
// as error 1102 under a 16-way burst. They are public and reader-independent: seven are the English
// mirror of an Arabic page the asset layer already serves to every reader.
for (const path of [
  "/qibla",
  "/en/qibla",
  "/prayer-times",
  "/en/prayer-times",
  "/tasbeeh",
  "/en/tasbeeh",
  "/reciters",
  "/en/reciters",
  "/reciters/mishary-rashid",
  "/en/reciters/mishary-rashid",
  "/tawasheeh",
  "/en/tawasheeh",
  "/tawasheeh/poetry",
  "/faq",
  "/en/faq",
  "/contact",
  "/en/contact",
  "/en/kids",
  "/kids/videos",
  "/en/kids/videos",
  "/access-unavailable",
  "/ramadan",
  "/en/ramadan",
  "/spiritual-ai",
  "/en/spiritual-ai",
]) {
  assert.equal(cacheablePublicPath(path), true, `${path} is public and must be cacheable`);
}

// The month page counts down at render time like /occasions, so it is stored for minutes.
assert.equal(cacheTtlSeconds("/ramadan"), 900);
assert.equal(cacheTtlSeconds("/en/ramadan"), 900);

// Widening the list must not widen it into a child's own screens or a series page.
for (const path of [
  "/kids/parent-dashboard",
  "/en/kids/parent-dashboard",
  "/kids/progress",
  "/kids/videos/series-1",
  "/en/kids/videos/series-1",
  "/reciters/a/b",
  "/ramadan/x",
]) {
  assert.equal(cacheablePublicPath(path), false, `${path} must not enter the public page cache`);
}

console.log("worker cache policy: sitemap index is cached for 15 minutes; private routes remain excluded");
