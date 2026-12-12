import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isYouTubeUploadReady } from "../../src/features/social/services/youtube-upload-readiness";

// Ready when the stored credential yields an upload token and the channel answers.
assert.equal(isYouTubeUploadReady({ uploadRefreshToken: "token", channelHealthStatus: "connected" }), true);
// Not ready when either half is missing.
assert.equal(isYouTubeUploadReady({ uploadRefreshToken: null, channelHealthStatus: "connected" }), false);
assert.equal(isYouTubeUploadReady({ uploadRefreshToken: "  ", channelHealthStatus: "connected" }), false);
assert.equal(isYouTubeUploadReady({ uploadRefreshToken: "token", channelHealthStatus: "reauthorization_required" }), false);
assert.equal(isYouTubeUploadReady({ uploadRefreshToken: "token", channelHealthStatus: undefined }), false);

// The rule: the admin must not depend on a per-run workflow flag the admin Worker never receives.
const route = readFileSync("src/app/api/admin/social/route.ts", "utf8");
assert.ok(!route.includes('SOCIAL_PUBLISH_YOUTUBE_ENABLED'), "admin route must not read the workflow's YouTube flag");
assert.ok(!/getEnabledSocialPlatforms\([^)]*\)\.includes\("youtube"\)/.test(route), "admin readiness must not use the enabled-platforms flag for YouTube");
console.log("youtube-upload-readiness ok");
