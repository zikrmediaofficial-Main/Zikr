import assert from "node:assert/strict";
import {
  defaultTargetPlatformsFor,
  expandTargetPlatformsForClaim,
  resolveTargetPlatformsForNewRow,
} from "../../src/features/social/services/social-target-platform-defaults";

// A film reaches YouTube and Facebook together.
assert.deepEqual(defaultTargetPlatformsFor("hadith_video", null), ["youtube", "facebook"]);
assert.deepEqual(defaultTargetPlatformsFor("video", {}), ["youtube", "facebook"]);

// A vertical short reaches the reels surface.
assert.deepEqual(defaultTargetPlatformsFor("short_video", null), ["youtube", "facebook_reels"]);
assert.deepEqual(defaultTargetPlatformsFor("video", { aspectRatio: "9:16" }), ["youtube", "facebook_reels"]);
assert.deepEqual(defaultTargetPlatformsFor("video", { videoFormat: "Short" }), ["youtube", "facebook_reels"]);

// Written rows are not videos and keep their own list.
assert.deepEqual(defaultTargetPlatformsFor("written_post", null), []);

// A new row that asked for nothing gets both platforms.
assert.deepEqual(resolveTargetPlatformsForNewRow("hadith_video", null, null), {
  ok: true,
  platforms: ["youtube", "facebook"],
  defaulted: true,
});

// One platform is refused unless the row carries a written reason.
const refused = resolveTargetPlatformsForNewRow("hadith_video", null, ["youtube"]);
assert.equal(refused.ok, false);
assert.equal(refused.ok === false && refused.reason, "single_platform_requires_justification");
assert.equal(resolveTargetPlatformsForNewRow("hadith_video", { singlePlatformReason: "later" }, ["youtube"]).ok, false);

const justified = resolveTargetPlatformsForNewRow(
  "hadith_video",
  { singlePlatformReason: "Facebook page under review; the episode is already promised on the channel" },
  ["youtube"],
);
assert.deepEqual(justified, { ok: true, platforms: ["youtube"], defaulted: false });

assert.deepEqual(resolveTargetPlatformsForNewRow("hadith_video", null, ["facebook", "youtube"]), {
  ok: true,
  platforms: ["facebook", "youtube"],
  defaulted: false,
});

// Claim time: a legacy single-platform film row is widened and says so.
const widened = expandTargetPlatformsForClaim("hadith_video", null, ["youtube"]);
assert.deepEqual(widened.platforms, ["youtube", "facebook"]);
assert.equal(widened.defaulted, true);

// A justified row is left alone.
const kept = expandTargetPlatformsForClaim(
  "hadith_video",
  { singlePlatformReason: "Rights cleared for the channel only this week" },
  ["youtube"],
);
assert.deepEqual(kept.platforms, ["youtube"]);
assert.equal(kept.defaulted, false);

// An existing pair is untouched.
const pair = expandTargetPlatformsForClaim("hadith_video", null, ["youtube", "facebook"]);
assert.deepEqual(pair.platforms, ["youtube", "facebook"]);
assert.equal(pair.defaulted, false);

// Non-video rows never gain a platform.
const written = expandTargetPlatformsForClaim("written_post", null, ["facebook"]);
assert.deepEqual(written.platforms, ["facebook"]);
assert.equal(written.defaulted, false);

console.log("social-target-platform-defaults: ok");
