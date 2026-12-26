import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CACHEABLE_HUBS, cacheTtlSeconds, cacheablePublicPath } from "../../src/lib/worker-cache-policy";

/**
 * The section directory, cached - and the line either side of it.
 *
 * /sections is a hub: it reads searchParams, the locale and the chrome settings row, and renders the
 * same page for every reader, so it belongs in the allowlist beside /hadith and /stories. Its group
 * landings are the other side of that line: they are prerendered at build time, the Worker never
 * renders them, and admitting them here would put a shape in this cache that it has nothing to store.
 *
 * The allowlist is the part worth asserting rather than reading: a list that quietly widens is a
 * page served to the wrong reader, and nothing in the source says which paths it admits.
 */

for (const path of ["/sections", "/en/sections"]) {
  assert.ok(CACHEABLE_HUBS.includes(path), `${path} must be a cached hub: it renders for every visitor and is identical for all of them`);
  assert.equal(cacheablePublicPath(path), true, `${path} must be admitted by the allowlist`);
  assert.equal(cacheablePublicPath(`${path}/`), true, `a trailing slash must not fall out of the allowlist: ${path}/`);
  assert.equal(cacheTtlSeconds(path), 86_400, `${path} changes only when something publishes or a section save retires the token, so it keeps the day`);
}

// The group landings stay out. They are force-static with revalidate=false, so they are files in the
// build and never a Worker render; a cache entry for one would be an entry nothing ever fills.
for (const path of ["/sections/read", "/en/sections/read", "/sections/quran", "/en/sections/quran"]) {
  assert.equal(cacheablePublicPath(path), false, `${path} must stay out of the cache: the group landings are prerendered files, not Worker renders`);
}

const landing = readFileSync("src/app/(ar)/sections/[group]/page.tsx", "utf8");
assert.match(landing, /export const dynamic = "force-static"/, "the group landing must stay prerendered, which is why it is not in the allowlist");
assert.match(landing, /export const revalidate = false/, "the group landing must stay frozen, which is why it is not in the allowlist");
assert.match(landing, /generateStaticParams/, "the group landings are one prerendered page per catalogue group");

// And the hub itself must stay dynamic: a page that declared force-static would be a build artifact,
// and caching it would be a decision about the wrong thing.
const hub = readFileSync("src/app/(ar)/sections/page.tsx", "utf8");
assert.doesNotMatch(hub, /force-static/, "the section directory must stay a Worker render, or the cache has nothing to hold");
assert.match(hub, /getChromeSettings/, "the section directory reads the chrome settings on every render, which is the cost the cache removes");

console.log("Section hub cache: the directory is admitted, its prerendered group landings are not, and both stay that way.");
