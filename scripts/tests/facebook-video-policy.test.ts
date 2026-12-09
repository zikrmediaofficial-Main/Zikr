import assert from "node:assert/strict";
import { FACEBOOK_ALLOW_TEMPLATE_VIDEOS, isTemplateRenderProvider, shouldTargetFacebookVideo } from "../../src/features/social/services/facebook-video-policy";

// Owner decision reversed on 10 December (Telegram 87487623): Facebook reels are on again.
assert.equal(FACEBOOK_ALLOW_TEMPLATE_VIDEOS, true);
assert.equal(isTemplateRenderProvider(undefined), true);
assert.equal(isTemplateRenderProvider("template"), true);
assert.equal(isTemplateRenderProvider("hf_wan"), false);
assert.equal(shouldTargetFacebookVideo(undefined), true);
assert.equal(shouldTargetFacebookVideo("template"), true);
assert.equal(shouldTargetFacebookVideo("hf_wan"), true);
// The override still works, so a future policy change stays a one-line switch.
assert.equal(shouldTargetFacebookVideo("template", false), false);
assert.equal(shouldTargetFacebookVideo("hf_wan", false), true);
console.log("facebook-video-policy tests passed");
