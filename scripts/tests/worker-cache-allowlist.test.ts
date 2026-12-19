// What the Worker is allowed to cache, and what it must never be.
//
// The list is the safety boundary: a path on it is served from one shared cache to every reader, so
// a page that varies by reader on it is a worse bug than the cold render it fixes. On 2026-12-19
// nine public hub roots were added because they carried 1,260 reader requests and 118 misses in the
// thirty-three minutes after a purge, and two were deliberately left out.
import assert from "node:assert/strict";

import { CACHEABLE_DETAIL_ROOTS, CACHEABLE_HUBS, cacheablePublicPath } from "../../src/lib/worker-cache-policy";

// The roots added on 2026-12-19, each admitted because it renders the same HTML for every reader.
const ADDED = ["/", "/en", "/sections", "/en/sections", "/en/contact", "/en/tawasheeh", "/en/adhkar", "/en/faq", "/en/knowledge"];
for (const root of ADDED) {
  assert.ok(CACHEABLE_HUBS.includes(root), `${root} is a declared hub`);
  assert.equal(cacheablePublicPath(root), true, `${root} must be cacheable`);
}

// /ramadan is the reader's own month: their governorate's timings, their khatmah progress, the
// station playing while they read. force-dynamic on purpose. Caching it would serve one reader's
// month to another, so it is left out and this test is the record of why.
for (const root of ["/ramadan", "/en/ramadan"]) {
  assert.equal(cacheablePublicPath(root), false, `${root} varies by reader and must never be cached`);
  assert.ok(!CACHEABLE_HUBS.includes(root), `${root} must not be declared a hub`);
}

// Per-reader pages, at any depth: a shared cache holding one of these is a session leak.
for (const path of ["/auth/login", "/profile", "/en/profile", "/admin", "/settings", "/en/settings", "/api/user/settings"]) {
  assert.equal(cacheablePublicPath(path), false, `${path} belongs to one reader`);
}

// Every declared hub has to be a path the function actually admits, or the declaration is dead
// weight that reads like coverage.
for (const hub of CACHEABLE_HUBS) {
  assert.equal(cacheablePublicPath(hub), true, `declared hub ${hub} is not admitted by cacheablePublicPath`);
}

// The detail roots still work, including the depth limit that keeps a deeper path out.
assert.equal(cacheablePublicPath("/hadith/bukhari/1"), true);
assert.equal(cacheablePublicPath("/hadith/bukhari/1/extra"), false, "deeper than any route this app serves");
assert.equal(cacheablePublicPath("/kids/parent-dashboard"), false, "a per-child page sits at the same depth as the stories");
assert.equal(cacheablePublicPath("/kids/story-honest-mistake"), true);
assert.ok(CACHEABLE_DETAIL_ROOTS.length > 0);

console.log("worker-cache-allowlist: ok - the hub roots are admitted, ramadan and per-reader pages never are");
