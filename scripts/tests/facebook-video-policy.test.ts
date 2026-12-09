import assert from "node:assert/strict";
import { FACEBOOK_ALLOW_TEMPLATE_VIDEOS, isTemplateRenderProvider, shouldTargetFacebookVideo } from "../../src/features/social/services/facebook-video-policy";

assert.equal(FACEBOOK_ALLOW_TEMPLATE_VIDEOS, false);
assert.equal(isTemplateRenderProvider(undefined), true);
assert.equal(isTemplateRenderProvider("template"), true);
assert.equal(isTemplateRenderProvider("hf_wan"), false);
assert.equal(shouldTargetFacebookVideo(undefined), false);
assert.equal(shouldTargetFacebookVideo("template"), false);
assert.equal(shouldTargetFacebookVideo("hf_wan"), true);
assert.equal(shouldTargetFacebookVideo("template", true), true);
console.log("facebook-video-policy tests passed");
