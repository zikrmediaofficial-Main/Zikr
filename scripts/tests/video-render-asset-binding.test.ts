import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  bindRenderAssetsToContent,
  renderAssetKeyFromTemplatePath,
  resolveRenderAssetBinding,
} from "../../src/features/videos/services/video-render-asset-binding";

// The renderer draws one of these backgrounds; the key it reports must match it.
assert.equal(renderAssetKeyFromTemplatePath("public/video/templates/midnight-skyline.svg"), "midnight-skyline");
assert.equal(renderAssetKeyFromTemplatePath("public/video/templates/kids/library.svg"), "library");
assert.equal(renderAssetKeyFromTemplatePath("public/video/templates/calm.svg"), "calm");
assert.equal(renderAssetKeyFromTemplatePath("public/video/templates/"), null);
assert.equal(renderAssetKeyFromTemplatePath(""), null);

// A render that drew the pinned asset keeps the pin untouched.
assert.deepEqual(
  resolveRenderAssetBinding({ renderedAssetKey: "old-city", pinnedAssetKey: "old-city" }),
  { templateAssetKey: "old-city", dropStalePin: false },
);

// A render that drew something else records what it drew and clears the stale pin.
// This is the quran 99fce204 case: pinned midnight-skyline, rendered a bright theme.
assert.deepEqual(
  resolveRenderAssetBinding({ renderedAssetKey: "manuscript-library", pinnedAssetKey: "midnight-skyline" }),
  { templateAssetKey: "manuscript-library", dropStalePin: true },
);

// No pin yet: record the rendered asset, nothing to clear.
assert.deepEqual(
  resolveRenderAssetBinding({ renderedAssetKey: "dawn", pinnedAssetKey: null }),
  { templateAssetKey: "dawn", dropStalePin: false },
);

// No rendered key (provider video or unknown path): leave the stored value alone.
assert.deepEqual(
  resolveRenderAssetBinding({ renderedAssetKey: null, pinnedAssetKey: "gold" }),
  { templateAssetKey: "gold", dropStalePin: false },
);
assert.deepEqual(
  resolveRenderAssetBinding({ renderedAssetKey: "  ", pinnedAssetKey: "  " }),
  { templateAssetKey: null, dropStalePin: false },
);

// The automation job must use this binding when it writes the completed content,
// and it must never write the pin back over the rendered asset.
const job = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
assert.match(job, /resolveRenderAssetBinding\(\{/);
assert.match(job, /renderAssetKeyFromTemplatePath\(backgroundAsset\(scene, request\.content\)\)/);
assert.match(job, /storyboard\.scenes\[0\]\?\.assetKey \?\? null/);
assert.match(job, /renderAssetBinding\.dropStalePin \? \{ templateConfigSnapshot: null, templateBindingMode: null \}/);

console.log("video-render-asset-binding: ok");

// The finished request is persisted with the assets the video actually shipped,
// not the pin bindTemplateVersion wrote before the render (quran 99fce204).
const staleContent = bindRenderAssetsToContent({
  templateAssetKey: "midnight-skyline",
  templateConfigSnapshot: { assetKey: "midnight-skyline" },
  templateBindingMode: "studio",
  render: {
    templateAssetKey: "manuscript-library",
    storyboard: { scenes: [{ assetKey: "manuscript-library" }, { assetKey: "geometric" }, { assetKey: "marble" }] },
  },
});
assert.equal(staleContent.templateAssetKey, "manuscript-library");
assert.deepEqual(staleContent.visualAssetKeys, ["manuscript-library", "geometric", "marble"]);
assert.equal(staleContent.templateConfigSnapshot, null, "a stale studio pin must be cleared so the gate does not review it");
assert.equal(staleContent.templateBindingMode, null);
assert.equal(staleContent.render && (staleContent.render as Record<string, unknown>).templateAssetKey, "manuscript-library");

const matchedContent = bindRenderAssetsToContent({
  templateAssetKey: "manuscript-library",
  render: { storyboard: { scenes: [{ assetKey: "manuscript-library" }] } },
});
assert.equal(matchedContent.templateAssetKey, "manuscript-library");
assert.ok(!("templateConfigSnapshot" in matchedContent), "a matching pin must not clear unrelated fields");

assert.deepEqual(bindRenderAssetsToContent({ audio: { kind: "tts" } }), { audio: { kind: "tts" } }, "content without a render record must be left alone");
console.log("video-render-asset-binding: shipped-asset binding ok");
