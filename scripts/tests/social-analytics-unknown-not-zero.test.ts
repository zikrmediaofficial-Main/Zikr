import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { emptyCounters, publishablePlatformAnalytics } from "../../src/features/social/services/social-analytics-buckets";

const none = { youtube: false, facebook: false, facebook_reels: false };
const all = { youtube: true, facebook: true, facebook_reels: true };

// Nothing known at all: unknown, not zero. The analytics face says unavailable
// numbers are not shown as zeros, so a bucket with no measurement is null.
{
  const analytics = publishablePlatformAnalytics(
    { youtube: emptyCounters(), facebook: emptyCounters(), facebook_reels: emptyCounters() },
    none,
  );
  assert.equal(analytics.facebook, null, "an unconnected platform with no posts is unknown");
  assert.equal(analytics.facebook_reels, null, "an unconnected platform with no posts is unknown");
  assert.equal(analytics.youtube, null, "an unconnected platform with no posts is unknown");
}

// Connected and empty is a real zero, and must still read as zero.
{
  const analytics = publishablePlatformAnalytics({ youtube: emptyCounters() }, all);
  assert.deepEqual(analytics.youtube, { posts: 0, views: 0, likes: 0, comments: 0, shares: 0 });
}

// History outlives the connection: posts that were delivered are still measured.
{
  const counters = { ...emptyCounters(), facebook_reels: { posts: 12, views: 4300, likes: 210, comments: 8, shares: 31 } };
  const analytics = publishablePlatformAnalytics(counters, none);
  assert.equal(analytics.facebook_reels?.posts, 12, "delivered posts keep their measured numbers after the connection drops");
  assert.equal(analytics.facebook, null, "a platform with neither connection nor posts stays unknown");
}

// The API no longer initialises every bucket to zero, and the card renders the
// unknown state instead of a number.
const route = readFileSync("src/app/api/admin/social/route.ts", "utf8");
assert.doesNotMatch(
  route,
  /const platformAnalytics = \{ youtube: \{ posts: 0/,
  "the route must not initialise every platform bucket to zero",
);
assert.match(route, /publishablePlatformAnalytics\(platformCounters/, "the route publishes only measured buckets");
const client = readFileSync("src/app/(ar)/admin/social/social-client.tsx", "utf8");
assert.match(client, /const stats = socialAnalytics\.platform\[platform\] \?\? null;/, "the card must not fall back to a zero object");
assert.match(client, /if \(!stats\) \{/, "the card must render an unknown state when there is nothing measured");
assert.match(client, /غير متاح — لا يوجد اتصال/, "the unknown state says why");

console.log("social analytics unknown-not-zero tests passed");
