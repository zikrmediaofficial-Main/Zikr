/**
 * The /videos YouTube block must stay current without a Data API key: the channel's
 * public Atom feed carries the ids, titles, publish times and thumbnails that
 * youtube_feed_cache stores. This covers the parser and the wiring that reaches it.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseYoutubePublicFeed } from "../../src/features/videos/integrations/youtube";

const feed = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/">
 <title>ZIKR | ذكر</title>
 <entry>
  <id>yt:video:AAA111</id>
  <yt:videoId>AAA111</yt:videoId>
  <title>آية اليوم — البقرة 2:4 &amp; تدبّر</title>
  <published>2026-12-10T16:01:15+00:00</published>
  <media:group>
   <media:thumbnail url="https://i1.ytimg.com/vi/AAA111/hqdefault.jpg" width="480" height="360"/>
  </media:group>
 </entry>
 <entry>
  <id>yt:video:BBB222</id>
  <yt:videoId>BBB222</yt:videoId>
  <title>دعاء &quot;حسن الخلق&quot; &#39;مفتاحك&#39;</title>
  <published>2026-12-11T03:56:21+00:00</published>
 </entry>
 <entry>
  <title>an entry with no video id is not a video</title>
  <published>2026-12-11T04:00:00+00:00</published>
 </entry>
</feed>`;

const entries = parseYoutubePublicFeed(feed);
assert.equal(entries.length, 2, "entries without a video id are skipped");
assert.deepEqual(entries[0], {
  videoId: "AAA111",
  title: "آية اليوم — البقرة 2:4 & تدبّر",
  publishedAt: "2026-12-10T16:01:15+00:00",
  thumbnailUrl: "https://i1.ytimg.com/vi/AAA111/hqdefault.jpg",
});
assert.equal(entries[1].title, 'دعاء "حسن الخلق" \'مفتاحك\'', "xml entities are decoded");
assert.equal(entries[1].thumbnailUrl, null, "a missing thumbnail is null, not a crash");
assert.deepEqual(parseYoutubePublicFeed(""), [], "an empty body yields no entries");
assert.deepEqual(parseYoutubePublicFeed("<feed></feed>"), [], "a feed with no entries yields no entries");

// The wiring that keeps the block alive without a key must not be dropped silently.
const source = readFileSync("src/features/videos/integrations/youtube.ts", "utf8");
assert.match(
  source,
  /if \(!YOUTUBE_API_KEY\) return syncYoutubeFeedFromPublicFeed\(/,
  "syncYoutubeFeed must fall back to the public feed when there is no API key",
);
assert.match(source, /youtube\.com\/feeds\/videos\.xml/, "the public feed URL is the credential-free source");
assert.doesNotMatch(
  source,
  /if \(!YOUTUBE_API_KEY \|\| !YOUTUBE_CHANNEL_ID\) return \{ configured: false/,
  "the feed must not fail closed on a missing API key",
);

console.log("youtube-public-feed: parser and keyless wiring verified");
