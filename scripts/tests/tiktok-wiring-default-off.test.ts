/**
 * TikTok ships off, and the switch is one export.
 *
 * These pin the rule rather than the shape: with nothing set in the environment, TikTok is not
 * an enabled platform, it never appears in a queue row's target platforms, and the connect flow
 * asks TikTok for the login scope only. Turning it on is one variable,
 * SOCIAL_PUBLISH_TIKTOK_ENABLED, read in one place - getEnabledSocialPlatforms in
 * platform-availability.ts - and every caller that needs to know asks that function rather than
 * reading the variable itself.
 *
 * What turning it on needs to exist first: an approved TikTok app with Login Kit and the
 * video.publish scope granted, the refresh token stored under the admin who authorised it
 * (saveTikTokCredential's connectedBy), the webhook verified with the app secret, and a person
 * watching the first publish run. The queue is not the place to discover any of that is missing.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TIKTOK_LOGIN_SCOPES,
  TIKTOK_PUBLISH_SCOPES,
  TIKTOK_PUBLISH_REQUIRED_SCOPES,
  TIKTOK_REQUIRED_SCOPES,
  hasTikTokPublishScopes,
} from "../../src/features/social/services/tiktok-oauth-credentials";
import {
  DEFAULT_SHORT_TARGET_PLATFORMS,
  DEFAULT_VIDEO_TARGET_PLATFORMS,
  expandTargetPlatformsForClaim,
} from "../../src/features/social/services/social-target-platform-defaults";
import { getEnabledSocialPlatforms } from "../../src/features/social/services/platform-availability";

const connectRoute = readFileSync("src/app/api/admin/social/tiktok/connect/route.ts", "utf8");

// The switch: absent, false, or anything that is not the literal "true" leaves TikTok off.
for (const env of [
  {},
  { SOCIAL_PUBLISH_TIKTOK_ENABLED: "false" },
  { SOCIAL_PUBLISH_TIKTOK_ENABLED: "TRUE" },
  { SOCIAL_PUBLISH_TIKTOK_ENABLED: "1" },
]) {
  assert.equal(
    getEnabledSocialPlatforms(env).includes("tiktok"),
    false,
    `TikTok must stay off for ${JSON.stringify(env)}; only the literal "true" turns it on`,
  );
}
assert.equal(
  getEnabledSocialPlatforms({ SOCIAL_PUBLISH_TIKTOK_ENABLED: "true" }).includes("tiktok"),
  true,
  'the literal "true" is the one value that turns TikTok on',
);
// Turning TikTok on must not turn another platform on or off.
assert.deepEqual(
  getEnabledSocialPlatforms({ SOCIAL_PUBLISH_TIKTOK_ENABLED: "true" }).filter((p) => p !== "tiktok"),
  getEnabledSocialPlatforms({}),
  "the TikTok switch must not move any other platform",
);

// No queue row gains a TikTok target by default, for either shape of video.
assert.equal(DEFAULT_VIDEO_TARGET_PLATFORMS.includes("tiktok"), false, "long-form defaults must not include TikTok");
assert.equal(DEFAULT_SHORT_TARGET_PLATFORMS.includes("tiktok"), false, "short-form defaults must not include TikTok");
const claimed = expandTargetPlatformsForClaim("hadith_video", { videoFormat: "vertical" }, ["youtube", "facebook_reels"]);
assert.deepEqual(
  claimed.platforms,
  ["youtube", "facebook_reels"],
  "claiming a short vertical video must not add TikTok to its targets",
);

// Connect asks for the login scope only. Publish is requested later, by a reconnect, once a
// publisher exists to use it - a review compares what the app asks for against what it shows.
assert.deepEqual([...TIKTOK_LOGIN_SCOPES], ["user.info.basic"]);
assert.deepEqual([...TIKTOK_REQUIRED_SCOPES], ["user.info.basic"]);
assert.deepEqual([...TIKTOK_PUBLISH_SCOPES], ["video.publish"]);
assert.deepEqual([...TIKTOK_PUBLISH_REQUIRED_SCOPES], ["user.info.basic", "video.publish"]);
assert.equal(hasTikTokPublishScopes(["user.info.basic"]), false, "a login-scope grant is not permission to publish");
assert.equal(hasTikTokPublishScopes(["user.info.basic", "video.publish"]), true);
assert.match(connectRoute, /TIKTOK_LOGIN_SCOPES/, "the connect route must ask for the login scope constant");
assert.doesNotMatch(
  connectRoute,
  /TIKTOK_PUBLISH_SCOPES|TIKTOK_PUBLISH_REQUIRED_SCOPES|video\.publish/,
  "connect must not ask for video.publish; that is the reconnect's job, once a publisher exists",
);

console.log("tiktok wiring: off by default, one switch, connect asks for login only");
