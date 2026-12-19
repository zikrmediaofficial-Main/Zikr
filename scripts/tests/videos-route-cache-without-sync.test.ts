/**
 * /videos used to do the YouTube network fetch inside a visitor's page view, so a
 * request that hit the sync window cost 2s more than a plain one and the route had
 * to stay dynamic. The refresh now runs after the response, the route carries a
 * revalidation window, and the cooldown/lock/fallback are unchanged.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isYoutubeCacheStale, STALE_AFTER_MS } from "../../src/features/videos/integrations/youtube";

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
// The PR exists to change the interval, so pinning the literal 10 would make the change fail the
// test that describes it. The rule is a lock of at least half an hour, declared once, in minutes.
const lock = youtube.match(/const SYNC_LOCK_MS = (\d+) \* 60 \* 1000;/);
assert.ok(lock, "the sync lock must be declared once as SYNC_LOCK_MS, in minutes");
assert.ok(
  Number(lock![1]) >= 30,
  `the sync lock must be at least 30 minutes, found ${lock![1]}`,
);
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


// 4. A refresh that keeps failing behind the response must not leave the block silently
//    frozen: past the staleness window the feed reports cached data, and the note the
//    page already renders shows up. Inside the window nothing is flagged.
const now = Date.parse("2026-12-11T08:00:00Z");
assert.equal(STALE_AFTER_MS, 2 * 60 * 60 * 1000, "the staleness window is two hours");
assert.equal(isYoutubeCacheStale("2026-12-11T06:33:33.605Z", now), false, "a 1h27m old cache is not stale");
assert.equal(isYoutubeCacheStale("2026-12-11T05:59:59.999Z", now), true, "a cache just past two hours is stale");
assert.equal(isYoutubeCacheStale(null, now), true, "a channel that never synced is stale");
assert.equal(isYoutubeCacheStale("not-a-date", now), true, "an unreadable timestamp must not read as fresh");
assert.match(
  youtube,
  /const stale = isYoutubeCacheStale\(health\.lastSuccessAt\);/,
  "the served feed must derive staleness from the last successful sync",
);


// 5. The route can only revalidate if its reads are cacheable. The hub opts in and
//    every other caller keeps the uncached default (/api/home-videos and admin).
const videosService = readFileSync(new URL("../../src/features/videos/services/videos.ts", import.meta.url), "utf8");
const fbProfile = readFileSync(new URL("../../src/features/social/services/facebook-credentials.ts", import.meta.url), "utf8");
const fbPosts = readFileSync(new URL("../../src/features/social/services/facebook-public-posts.ts", import.meta.url), "utf8");

// The listing call since 2026-12-19: it returns the same rows plus whether the read failed, so the
// page can tell "unavailable" from "nothing published". The cacheable option is the thing this
// assertion is about, and it is still passed.
assert.match(page, /getInternalGeneratedVideosListing\(60, \{ cacheable: true \}\)/);
assert.match(page, /getFacebookPublicProfile\(\{ cacheable: true \}\)/);
assert.match(page, /getFacebookPublishedPosts\(6, \{ cacheable: true \}\)/);

// Inverted on 2026-12-12: the timer is the thing that was wrong. A fetch-level
// revalidate sets the route's revalidate, which makes /videos an ISR route that is
// generated on demand and can never be pre-populated at build. The cache policy
// stays opt-in (asserted below); what must not come back is the timer.
assert.doesNotMatch(
  videosService,
  /next: \{ revalidate: \d+ \}/,
  "a fetch-level revalidate makes the route ISR and keeps it off the asset layer",
);
assert.match(videosService, /options\?\.cacheable \? PUBLIC_VIDEO_CACHE : undefined/, "getVideos must stay uncached unless a caller opts in");
assert.match(fbProfile, /options\?\.cacheable \? PUBLIC_PROFILE_CACHE : undefined/);
assert.match(fbPosts, /\.\.\.\(options\?\.cacheable \? PUBLIC_POSTS_CACHE : \{\}\)/);
assert.match(videosService, /export async function getVideos\([\s\S]{0,120}options\?: \{ cacheable\?: boolean \}/, "the cache policy is opt-in, not a default");


// 6. A static render must never schedule the sync: whether the window happened to be
//    open at build time would otherwise decide whether the route prerenders.
assert.match(
  youtube,
  /if \(process\.env\.NEXT_PHASE === "phase-production-build"\) return;/,
  "the deferred sync must be skipped during the build phase",
);

// 7. The hub's kids cross-list read is part of the same render and must follow the
//    same opt-in, or Next sees a revalidate: 0 fetch and marks the route dynamic.
const videosServiceSource = videosService;
assert.match(
  videosServiceSource,
  /options\?\.cacheable \? PUBLIC_VIDEO_CACHE : \{ cache: "no-store" \}/,
  "the kids cross-list read must honour the caller's cache policy",
);
assert.match(
  videosServiceSource,
  /getKidsGeneratedVideos\(safeLimit, options\)/,
  "the hub must pass its cache policy down to the kids cross-list read",
);

console.log("videos-route-cache-without-sync: ok");
