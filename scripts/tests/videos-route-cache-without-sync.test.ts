/**
 * /videos used to do the YouTube network fetch inside a visitor's page view, so a
 * request that hit the sync window cost 2s more than a plain one and the route had
 * to stay dynamic. The refresh now runs after the response, the route carries a
 * revalidation window, and the cooldown/lock/fallback are unchanged.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync(new URL("../../src/app/(ar)/videos/page.tsx", import.meta.url), "utf8");
const youtube = readFileSync(new URL("../../src/features/videos/integrations/youtube.ts", import.meta.url), "utf8");

// 1. The route is cacheable again, and it is not force-dynamic.
assert.match(page, /export const revalidate = 300;/, "/videos must carry a revalidation window");
assert.doesNotMatch(page, /export const dynamic = ["']force-dynamic["'];/, "/videos must not stay force-dynamic");

// 2. The refresh runs after the response instead of inside the render.
assert.match(youtube, /import \{ after \} from 'next\/server';/, "the deferred sync needs after()");
assert.match(youtube, /after\(\(\) => syncYoutubeFeed\(maxResults\)\.catch\(\(\) => undefined\)\)/, "the sync must be deferred to after()");
assert.match(
  youtube,
  /if \(videos\.length === 0\) return await syncYoutubeFeed\(maxResults\);/,
  "an empty cache still fills inline, because an empty block is worse than a slow one",
);
assert.match(
  youtube,
  /if \(nextAllowed <= Date\.now\(\)\) scheduleYoutubeFeedSync\(maxResults\);/,
  "a populated cache must never block the render on the feed",
);
assert.doesNotMatch(
  youtube,
  /if \(videos\.length === 0 \|\| nextAllowed <= Date\.now\(\)\) return await syncYoutubeFeed\(maxResults\);/,
  "the old inline-every-window call must be gone",
);

// 3. The lock, the cooldown and the cached fallback are unchanged: a failing feed
//    must not be able to hammer YouTube.
assert.match(youtube, /const SYNC_LOCK_MS = 10 \* 60 \* 1000;/, "the sync lock must stay");
assert.match(youtube, /const CACHE_TTL_MS = 15 \* 60 \* 1000;/, "the feed must refresh inside the page window");
assert.match(youtube, /const ERROR_COOLDOWN_MS = 15 \* 60 \* 1000;/, "the failure cooldown must stay");
assert.match(youtube, /const QUOTA_COOLDOWN_MS = 6 \* 60 \* 60 \* 1000;/, "the quota cooldown must stay");
assert.match(
  youtube,
  /next_allowed_sync_at: new Date\(Date\.now\(\) \+ ERROR_COOLDOWN_MS\)\.toISOString\(\)/,
  "a failed sync must still park the next attempt",
);
assert.match(
  youtube,
  /stale: true/,
  "a cooldown or in-flight sync must still serve the cached rows with a stale marker",
);

console.log("videos-route-cache-without-sync: ok");
