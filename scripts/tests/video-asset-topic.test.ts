import assert from "node:assert/strict";
import { inspectVideoAssetUse } from "../../src/features/videos/services/video-asset-registry";
import {
  ORIGINAL_KIDS_FICTION_ASSET_TOPIC,
  resolveVideoAssetTopic,
} from "../../src/features/videos/services/video-asset-topic";
import { buildVideoStoryboard } from "../../src/features/videos/services/video-storyboard";
import {
  selectAutomatedVideoTemplate,
  type VideoTemplateCandidateInput,
} from "../../src/features/videos/services/video-template-selection";

const allowed = (assetKey: string, audience: "general" | "kids", topic: string) =>
  (["public_site", "social"] as const).every((destination) =>
    inspectVideoAssetUse({ assetKey: assetKey as never, audience, destination, topic }).allowed,
  );

// The resolver maps original kids fiction to the topic its assets are registered
// for, and leaves every other request on its editorial category.
assert.equal(
  resolveVideoAssetTopic({
    category: "other",
    audience: "kids",
    contentType: "kids_story_episode",
    sourceType: "original_kids_fiction",
    aiMode: "original_kids_story",
  }),
  ORIGINAL_KIDS_FICTION_ASSET_TOPIC,
  "an original kids fiction episode stored as \"other\" must resolve to its registered topic",
);
assert.equal(
  resolveVideoAssetTopic({ category: " OTHER ", audience: " KIDS ", sourceType: " ORIGINAL_KIDS_FICTION " }),
  ORIGINAL_KIDS_FICTION_ASSET_TOPIC,
  "stored markers must be normalized before the topic is resolved",
);
assert.equal(
  resolveVideoAssetTopic({ category: "other", audience: "general", sourceType: "original_kids_fiction" }),
  "other",
  "general-audience content must keep its editorial category even with kids provenance markers",
);
assert.equal(
  resolveVideoAssetTopic({ category: "other", audience: "kids", sourceType: "editorial", aiMode: "general_reminder" }),
  "other",
  "kids content that is not original fiction must keep its category and stay subject to its own topic rules",
);
assert.equal(resolveVideoAssetTopic({ category: "hadith", audience: "kids" }), "hadith");
assert.equal(resolveVideoAssetTopic({ category: "other" }), "other");

// Storyboard regression: the rendered visuals of a kids series episode are
// registered for original-kids-fiction, so the storyboard must be built from
// that topic. Without it the gate rejects the finished video.
const kidsEpisode = {
  requestId: "kids-topic-1",
  category: "other",
  audience: "kids" as const,
  durationSeconds: 24,
};
const resolved = buildVideoStoryboard({
  ...kidsEpisode,
  assetTopic: ORIGINAL_KIDS_FICTION_ASSET_TOPIC,
});
assert.ok(resolved.scenes.length >= 2);
for (const scene of resolved.scenes) {
  assert.equal(
    allowed(scene.assetKey, "kids", ORIGINAL_KIDS_FICTION_ASSET_TOPIC),
    true,
    "every scene of an original kids fiction episode must be topic-approved: " + scene.assetKey,
  );
}
const unresolved = buildVideoStoryboard(kidsEpisode);
assert.ok(
  unresolved.scenes.some((scene) => !allowed(scene.assetKey, "kids", "other")),
  "the unresolved category must still reproduce the blocked case this mapping fixes",
);
assert.equal(resolved.category, "other", "the storyboard keeps reporting the request's own category");

const kidsCandidates: VideoTemplateCandidateInput[] = [
  {
    templateId: "t-adventure",
    slug: "kids-adventure",
    audience: "kids",
    versionId: "v-adventure",
    version: 1,
    config: { assetKey: "kids-adventure", defaultFormat: "vertical", motion: "slow" },
  },
  {
    templateId: "t-workshop",
    slug: "kids-workshop",
    audience: "kids",
    versionId: "v-workshop",
    version: 1,
    config: { assetKey: "kids-workshop", defaultFormat: "vertical", motion: "slow" },
  },
];
const kidsSelection = selectAutomatedVideoTemplate({
  candidates: kidsCandidates,
  usage: [],
  audience: "kids",
  category: "other",
  automationKey: "kids-series:20788:4",
  assetTopic: ORIGINAL_KIDS_FICTION_ASSET_TOPIC,
});
assert.ok(kidsSelection);
assert.equal(
  allowed(kidsSelection.templateAssetKey, "kids", ORIGINAL_KIDS_FICTION_ASSET_TOPIC),
  true,
  "kids series template selection must return a background registered for the resolved topic",
);

// The selection topic is explicit: passing a topic restricts the background to
// assets registered for it instead of silently reusing the category.
const generalCandidates: VideoTemplateCandidateInput[] = [
  {
    templateId: "t-minimal",
    slug: "minimal-studio",
    audience: "general",
    versionId: "v-minimal",
    version: 1,
    config: { assetKey: "minimal-studio", defaultFormat: "vertical", motion: "slow" },
  },
  {
    templateId: "t-dawn",
    slug: "dawn",
    audience: "general",
    versionId: "v-dawn",
    version: 1,
    config: { assetKey: "dawn", defaultFormat: "vertical", motion: "slow" },
  },
];
const duaSelection = selectAutomatedVideoTemplate({
  candidates: generalCandidates,
  usage: [],
  audience: "general",
  category: "other",
  automationKey: "dua:20788:2",
  assetTopic: "dua",
});
assert.ok(duaSelection);
assert.equal(duaSelection.templateAssetKey, "dawn");
assert.equal(allowed(duaSelection.templateAssetKey, "general", "dua"), true);
