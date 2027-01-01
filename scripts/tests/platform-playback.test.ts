import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  facebookPlayback,
  platformPlayback,
  youtubePlayback,
} from "../../src/features/videos/services/platform-playback";

// The owner's instruction, 2027-01-01: the site displays films from the platforms, not from our own
// storage. So a film that is on a platform plays from the platform, and our master is the fallback for a
// film that is not on one yet. The page must not prefer our file because it is better: the platform is
// where people watch it.

// ---- YouTube ------------------------------------------------------------------------------------
const youtube = youtubePlayback("dQw4w9WgXcQ");
assert.ok(youtube);
assert.equal(youtube?.platform, "youtube");
assert.equal(youtube?.embedUrl, "https://www.youtube.com/embed/dQw4w9WgXcQ");
assert.equal(youtube?.watchUrl, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
assert.equal(youtubePlayback(""), null, "no id, no embed");
assert.equal(youtubePlayback("   "), null);
assert.equal(youtubePlayback("not an id!"), null, "an id that cannot be one is not pasted into a URL");

// ---- Facebook -----------------------------------------------------------------------------------
const facebook = facebookPlayback("1234567890_9876543210");
assert.ok(facebook);
assert.equal(facebook?.platform, "facebook");
assert.equal(facebook?.watchUrl, "https://www.facebook.com/1234567890/videos/9876543210");
assert.ok(facebook?.embedUrl.startsWith("https://www.facebook.com/plugins/video.php?href="));
assert.equal(
  facebookPlayback("9876543210"),
  null,
  "a bare id could be a video id or a post id and the two need different URLs: no embed rather than an empty frame",
);

// ---- which one wins -----------------------------------------------------------------------------
assert.equal(platformPlayback("dQw4w9WgXcQ", "1234567890_9876543210")?.platform, "youtube", "YouTube carries almost all of them");
assert.equal(platformPlayback(null, "1234567890_9876543210")?.platform, "facebook", "and Facebook where that is what carries it");
assert.equal(platformPlayback(null, null), null, "a film on no platform falls through to our own master");

// ---- the page renders the platform first, and the marker is only an override ---------------------
const page = readFileSync("src/app/(ar)/videos/[slug]/page.tsx", "utf8");
assert.match(page, /const showsMaster = masterPlayable && \(overridesToMaster \|\| !platform\);/,
  "our master plays only when a person overrode it or no platform carries the film");
assert.match(page, /src=\{platform\.embedUrl\}/, "the platform embed is what the page renders by default");
assert.match(page, /playbackSource === "master"/, "the marker survives as an override");
assert.doesNotMatch(page, /prefersMasterPlayback/, "the old opt-in name is gone: the platform is the default now");

console.log("platform-playback: ok (the platform is the truth, our master is the fallback, the marker is an override)");

// ---- the kind the record states, and the fallback when it states none ---------------------------
assert.equal(facebookPlayback("9876543210", "video")?.watchUrl, "https://www.facebook.com/video.php?v=9876543210",
  "a video id embeds once the record says it is one");
assert.equal(facebookPlayback("1234567890_9876543210", "video"), null, "a kind that contradicts the id is not pasted into a URL");
assert.equal(facebookPlayback("9876543210", "post"), null);
assert.equal(facebookPlayback("9876543210", null)?.platform, undefined, "an unstated bare id still gets no embed");
assert.equal(platformPlayback(null, "9876543210", "video")?.platform, "facebook");
