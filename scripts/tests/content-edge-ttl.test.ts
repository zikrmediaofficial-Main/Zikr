import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The edge caches a content page on its own clock and never reads content_cache_version. A long
// s-maxage there means a publish stays invisible for hours after the Worker's cache has retired
// its copy, so the number is pinned here rather than left to drift back up.
const config = readFileSync(new URL("../../next.config.ts", import.meta.url), "utf8");
const match = config.match(/value: 'public, s-maxage=(\d+), max-age=(\d+), stale-while-revalidate=(\d+)'/);
assert.ok(match, "the content-route cache header must exist");
const [, sMaxAge, maxAge, swr] = match.map(Number);

assert.ok(sMaxAge <= 300, `edge s-maxage must stay at or under five minutes, got ${sMaxAge}`);
assert.ok(swr <= 300, `stale-while-revalidate must not outlive a publish by more than five minutes, got ${swr}`);
assert.ok(maxAge <= 120, `browser max-age must stay short, got ${maxAge}`);

console.log(`Content edge TTL passed: s-maxage=${sMaxAge}s, max-age=${maxAge}s, swr=${swr}s.`);
