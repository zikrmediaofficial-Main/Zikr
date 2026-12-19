/**
 * A feed copy older than the cache is not the channel.
 *
 * On 2026-12-19 the public Atom feed answered with a copy whose newest entry was from
 * 2026-11-25 while the cache held 2026-12-18, and the reader recorded it as a successful
 * sync. The site would have shown a month-old channel and called it current. A stale read
 * that looks current is worse than a failed one.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  describeFeedFreshness,
  describeOlderThanCache,
  newestFeedPublishedAt,
} from "../../src/features/videos/services/youtube-feed-freshness";

type YoutubePublicFeedEntry = { videoId: string; title: string; publishedAt: string | null; thumbnailUrl: string | null };

function entry(publishedAt: string | null, id = "v1"): YoutubePublicFeedEntry {
  return { videoId: id, title: "t", publishedAt, thumbnailUrl: null };
}

const NOVEMBER = Date.parse("2026-11-25T02:43:49+00:00");
const DECEMBER = Date.parse("2026-12-18T16:03:04+00:00");

assert.equal(newestFeedPublishedAt([entry("2026-11-25T02:43:49+00:00"), entry("2026-12-18T16:03:04+00:00", "v2")]), DECEMBER);
assert.equal(newestFeedPublishedAt([entry(null), entry("not a date")]), null);

// The observed defect: a copy a month older than what we already hold.
const regression = describeOlderThanCache([entry("2026-11-25T02:43:49+00:00")], DECEMBER);
assert.ok(regression, "an older copy must be refused");
assert.ok(regression!.includes("2026-11-25"), regression!);
assert.ok(regression!.includes("2026-12-18"), regression!);

// A copy that is newer, or as new as the cache, is the channel and is not refused.
assert.equal(describeOlderThanCache([entry("2026-12-18T16:03:04+00:00")], DECEMBER), null);
assert.equal(describeOlderThanCache([entry("2026-12-19T04:30:00+00:00")], DECEMBER), null);
// Nothing cached yet means nothing to compare against.
assert.equal(describeOlderThanCache([entry("2026-11-25T02:43:49+00:00")], null), null);

// Freshness: a channel that has not published in hours is stale to a reader even on a fresh fetch.
const now = Date.parse("2026-12-19T07:00:00+00:00");
const eightHours = describeFeedFreshness([entry("2026-12-18T23:00:00+00:00")], now);
assert.ok(eightHours, "eight hours without an upload is stale");
assert.ok(eightHours!.includes("8h"), eightHours!);
assert.equal(describeFeedFreshness([entry("2026-12-19T06:00:00+00:00")], now), null);
assert.ok(describeFeedFreshness([entry(null)], now), "a feed with no publish times says so");

// The sync must use both: refuse the older copy, and report freshness on the way out.
const source = readFileSync(join(process.cwd(), "src/features/videos/integrations/youtube.ts"), "utf8");
const syncStart = source.indexOf("export async function syncYoutubeFeedFromPublicFeed");
assert.ok(syncStart > 0, "the public-feed sync must still exist");
const syncBody = source.slice(syncStart);
assert.ok(syncBody.includes("describeOlderThanCache(entries, newestCachedAt)"), "the sync must refuse a copy older than the cache");
assert.ok(syncBody.includes("throw new Error(`YouTube public feed served a copy older than the cache"), "refusing it must be loud");
assert.ok(syncBody.includes("describeFeedFreshness(entries, Date.now())"), "the sync must report freshness");
assert.ok(/stale: freshness !== null/.test(syncBody), "the stale flag must come from the freshness answer, not a constant");

console.log("youtube-feed-stale-copy: all checks passed");
