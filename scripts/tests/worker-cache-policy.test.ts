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

console.log("worker cache policy: sitemap and static PWA metadata are cached for 15 minutes; private routes remain excluded");
