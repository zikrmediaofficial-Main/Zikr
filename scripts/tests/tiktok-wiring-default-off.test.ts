/**
 * TikTok wiring ships OFF. These pin the rule, not the shape: with nothing set, the connect
 * route asks for the login scope only, the publisher run does not treat TikTok as enabled, and
 * no queue row gains a tiktok target. Each piece turns on only through its own explicit switch.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tiktokConnectScopes } from "../../src/features/social/services/tiktok-oauth-credentials";
import { expandTargetPlatformsForClaim } from "../../src/features/social/services/social-target-platform-defaults";
import { getEnabledSocialPlatforms } from "../../src/features/social/services/platform-availability";

// Connect scopes: login only unless the literal "true" is set.
assert.deepEqual([...tiktokConnectScopes({})], ["user.info.basic"]);
assert.deepEqual([...tiktokConnectScopes({ TIKTOK_REQUEST_PUBLISH_SCOPE: "false" })], ["user.info.basic"]);
assert.deepEqual([...tiktokConnectScopes({ TIKTOK_REQUEST_PUBLISH_SCOPE: "TRUE" })], ["user.info.basic"]);
assert.deepEqual([...tiktokConnectScopes({ TIKTOK_REQUEST_PUBLISH_SCOPE: "true" })], ["user.info.basic", "video.publish"]);

// Queue target: only a short vertical video, only when TikTok is enabled for the run.
const shortMeta = { videoFormat: "vertical" };
const off = expandTargetPlatformsForClaim("hadith_video", shortMeta, ["youtube", "facebook_reels"], getEnabledSocialPlatforms({}));
assert.deepEqual(off.platforms, ["youtube", "facebook_reels"], "no tiktok target when TikTok is not enabled");
const offDefault = expandTargetPlatformsForClaim("hadith_video", shortMeta, ["youtube", "facebook_reels"]);
assert.deepEqual(offDefault.platforms, ["youtube", "facebook_reels"], "omitting the enabled list changes nothing");
const on = expandTargetPlatformsForClaim("hadith_video", shortMeta, ["youtube", "facebook_reels"], ["youtube", "facebook_reels", "tiktok"]);
assert.deepEqual(on.platforms, ["youtube", "facebook_reels", "tiktok"]);
assert.equal(on.defaulted, true);
const again = expandTargetPlatformsForClaim("hadith_video", shortMeta, ["youtube", "facebook_reels", "tiktok"], ["tiktok"]);
assert.deepEqual(again.platforms, ["youtube", "facebook_reels", "tiktok"], "no duplicate tiktok");
const longForm = expandTargetPlatformsForClaim("hadith_video", { videoFormat: "landscape" }, ["youtube", "facebook"], ["tiktok"]);
assert.ok(!longForm.platforms.includes("tiktok"), "a long landscape film is not a TikTok target");
const justified = expandTargetPlatformsForClaim("hadith_video", { ...shortMeta, singlePlatformReason: "owner wants youtube only for this one" }, ["youtube"], ["tiktok"]);
assert.deepEqual(justified.platforms, ["youtube"], "a written single-platform reason is honoured");
const written = expandTargetPlatformsForClaim("written_post", null, ["facebook"], ["tiktok"]);
assert.ok(!written.platforms.includes("tiktok"), "non-video content never targets tiktok");

// Workflow: off unless the repository variable says true, and ready only with a video.publish credential.
const workflow = readFileSync(".github/workflows/publish-social.yml", "utf8");
assert.match(workflow, /TIKTOK_PUBLISHING_REQUESTED: \$\{\{ vars\.TIKTOK_PUBLISHING_ENABLED \|\| 'false' \}\}/, "TikTok publishing must default to false in the workflow");
assert.ok(workflow.includes("SOCIAL_PUBLISH_TIKTOK_ENABLED=$tiktok_ready"), "the workflow must set the TikTok flag from the readiness result");
assert.ok(/scopes\.includes\("video\.publish"\)/.test(workflow), "TikTok readiness must require video.publish");
assert.ok(!/SOCIAL_PUBLISH_TIKTOK_ENABLED=true/.test(workflow), "the flag must never be hard-coded on");
console.log("tiktok-wiring-default-off ok");
