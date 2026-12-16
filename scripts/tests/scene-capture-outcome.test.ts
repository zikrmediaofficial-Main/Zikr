import assert from "node:assert/strict";

import { ROUTED_SCENE_PROVIDERS } from "../../src/features/videos/providers/provider-router";
import { isSceneCaptureRecorded, sceneCaptureSkipReason } from "../../src/features/videos/services/scene-library-record";

// A shelf that cannot say which kind of empty it is reads as a working shelf with nothing in it. The
// render records its own outcome for exactly that reason, so the outcome has to exist and has to name
// the provider that produced nothing.

for (const provider of [...ROUTED_SCENE_PROVIDERS, "template", "clip_library"]) {
  const reason = sceneCaptureSkipReason(provider);
  assert.ok(reason.length > 20, `${provider} must carry a real reason, not a placeholder`);
  assert.ok(reason !== sceneCaptureSkipReason("unknown-provider"), `${provider} must not fall back to the generic sentence`);
}

// The three that matter today, each for a different cause and each fixable for a different reason.
assert.match(sceneCaptureSkipReason("template"), /ألواح/);
assert.match(sceneCaptureSkipReason("clip_library"), /صفوفًا محفوظة/);
assert.match(sceneCaptureSkipReason("comfyui"), /COMFYUI_BASE_URL/);
assert.match(sceneCaptureSkipReason("free_api"), /نقطة نهاية/);
assert.match(sceneCaptureSkipReason("hf_custom_3"), /Hugging Face/);

// An unrecognised provider still names itself: a reason that dropped the name would hide a new provider.
assert.match(sceneCaptureSkipReason("some-new-provider"), /some-new-provider/);

// Recorded means recorded: a missing block, a null, a string and an array are all "not recorded", so the
// skip path cannot mistake junk for an outcome the capture path wrote.
assert.equal(isSceneCaptureRecorded(null), false);
assert.equal(isSceneCaptureRecorded({}), false);
assert.equal(isSceneCaptureRecorded({ sceneCapture: null }), false);
assert.equal(isSceneCaptureRecorded({ sceneCapture: "stored" }), false);
assert.equal(isSceneCaptureRecorded({ sceneCapture: [] }), false);
assert.equal(isSceneCaptureRecorded({ sceneCapture: { outcome: "stored" } }), true);

console.log("scene-capture-outcome: the render records stored, skipped or failed, and a skip names the provider and why");
