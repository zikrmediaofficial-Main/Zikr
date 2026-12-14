import assert from "node:assert/strict";
import { VIDEO_TEMPLATE_ASSETS } from "../../src/features/videos/services/template-config";
import {
  NEAR_BLACK_ASSET_MAX_BRIGHTNESS,
  VIDEO_ASSET_MEAN_BRIGHTNESS,
  isNearBlackVideoAsset,
  videoAssetMeanBrightness,
} from "../../src/features/videos/services/video-asset-brightness";
import { buildVideoStoryboard } from "../../src/features/videos/services/video-storyboard";
import {
  selectAutomatedVideoTemplate,
  type VideoTemplateCandidateInput,
} from "../../src/features/videos/services/video-template-selection";

// Every registered background carries a measured brightness, so the automation
// can never pick one that has not been checked.
for (const assetKey of VIDEO_TEMPLATE_ASSETS) {
  const brightness = videoAssetMeanBrightness(assetKey);
  assert.equal(typeof brightness, "number", "missing measured brightness for " + assetKey);
  assert.ok(Number(brightness) > 0 && Number(brightness) <= 255, "brightness out of range for " + assetKey);
}

// The near-black band is what the P08 frame QA rejects: a background measured
// below the threshold renders under a mean of 8 after the caption overlay and
// the 16x16 sample padding.
assert.equal(isNearBlackVideoAsset("night"), true);
assert.equal(isNearBlackVideoAsset("moonlit-sea"), true);
assert.equal(isNearBlackVideoAsset("minimal-cream"), false);
assert.equal(isNearBlackVideoAsset("paper"), false);
assert.equal(isNearBlackVideoAsset("unknown-asset"), false);
assert.ok(VIDEO_ASSET_MEAN_BRIGHTNESS.night < NEAR_BLACK_ASSET_MAX_BRIGHTNESS);

// Automated storyboards must never fill a scene with a near-black background.
const kidsCategories = ["other", "kids-values", "kids-nature", "kids-learning", "original-kids-fiction"];
for (const category of ["quran", "hadith", "dua", "adhkar", "story", "other", ...kidsCategories]) {
  for (const audience of ["general", "kids"] as const) {
    const storyboard = buildVideoStoryboard({
      requestId: "brightness-" + category + "-" + audience,
      category,
      audience,
      durationSeconds: 24,
    });
    for (const scene of storyboard.scenes) {
      assert.equal(
        isNearBlackVideoAsset(scene.assetKey),
        false,
        category + "/" + audience + " storyboard used a near-black background: " + scene.assetKey,
      );
    }
  }
}

// An operator pin is still honoured for the opening scene, but the rest of the
// storyboard stays bright so the render clears the near-black threshold.
const pinned = buildVideoStoryboard({
  requestId: "brightness-pinned",
  category: "dua",
  audience: "general",
  durationSeconds: 24,
  templateAssetKey: "moonlit-sea",
});
assert.equal(pinned.scenes[0].assetKey, "moonlit-sea");
for (const scene of pinned.scenes.slice(1)) {
  assert.equal(isNearBlackVideoAsset(scene.assetKey), false, "pinned storyboards must keep the remaining scenes bright");
}

// Automated template selection never pins a near-black background.
const candidates: VideoTemplateCandidateInput[] = VIDEO_TEMPLATE_ASSETS.map((asset) => ({
  templateId: "t-" + asset,
  slug: asset,
  audience: asset.startsWith("kids-") ? ("kids" as const) : ("general" as const),
  versionId: "v-" + asset,
  version: 1,
  config: { assetKey: asset, defaultFormat: "vertical", motion: "slow" },
}));
for (const category of ["quran", "hadith", "dua", "adhkar", "story", "other"]) {
  const usage: Array<{ templateId: string; category: string }> = [];
  for (let index = 0; index < 20; index += 1) {
    const pick = selectAutomatedVideoTemplate({
      candidates,
      usage,
      audience: "general",
      category,
      automationKey: category + ":" + index,
    });
    assert.ok(pick);
    assert.equal(
      isNearBlackVideoAsset(pick.templateAssetKey),
      false,
      category + " automated selection pinned a near-black background: " + pick.templateAssetKey,
    );
    usage.push({ templateId: pick.templateId, category });
  }
}
