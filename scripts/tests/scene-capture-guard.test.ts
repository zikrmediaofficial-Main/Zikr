// The capture guard and the provider router must name the same providers.
//
// hf_ltx_fast and hf_wan were retired from the router on 2026-12-13 while
// shouldCaptureGeneratedScene went on accepting them, so every check that the capture path
// worked was reading a set of providers that could no longer produce a scene: the guard said
// yes, nothing routed there, and no row was ever written. This test is the disagreement
// detector. It fails when the guard accepts a provider the router cannot route to, and when
// the router routes a scene-producing provider the guard would drop on the floor.
import assert from "node:assert/strict";

import { ROUTED_SCENE_PROVIDERS } from "../../src/features/videos/providers/provider-router";
import { shouldCaptureGeneratedScene } from "../../src/features/videos/services/scene-library-record";

// Every provider the router can route to that produces its own scene must be captured.
for (const provider of ROUTED_SCENE_PROVIDERS) {
  assert.equal(
    shouldCaptureGeneratedScene(provider),
    true,
    `the router routes ${provider} but the capture guard drops it, so its scenes are downloaded and thrown away`,
  );
}

// Custom Hugging Face Spaces are routed by name at runtime, so they stay pattern-matched.
for (const provider of ["hf_custom_1", "hf_custom_5"]) {
  assert.equal(shouldCaptureGeneratedScene(provider), true, `${provider} is a custom Space and must be captured`);
}
assert.equal(shouldCaptureGeneratedScene("hf_custom_6"), false, "only hf_custom_1-5 are routed custom Spaces");

// hf_wan is routed again on purpose: the adapter and its flag existed while the factory was empty,
// so the flag could be set and change nothing. The guard must follow the router, which now routes it.
assert.equal(
  ROUTED_SCENE_PROVIDERS.includes("hf_wan"),
  true,
  "hf_wan is wired into SCENE_PROVIDER_FACTORIES deliberately; removing it means removing the flag too",
);
assert.equal(
  shouldCaptureGeneratedScene("hf_wan"),
  true,
  "the router routes hf_wan, so a scene it produces must be captured rather than downloaded and thrown away",
);

// Retired providers: the router has no entry for them, so the guard must not claim to capture them.
for (const retired of ["hf_ltx_fast"]) {
  assert.equal(
    ROUTED_SCENE_PROVIDERS.includes(retired),
    false,
    `${retired} is back in the router: add it to SCENE_PROVIDER_FACTORIES deliberately, not by accident`,
  );
  assert.equal(
    shouldCaptureGeneratedScene(retired),
    false,
    `${retired} is not routed by the router, so the guard must not accept it`,
  );
}

// Providers that hand back an existing clip, or no AI scene at all, are never captured.
for (const notScene of ["clip_library", "template", ""]) {
  assert.equal(shouldCaptureGeneratedScene(notScene), false, `${notScene || "an empty provider"} must not be captured`);
}

// The guard accepts nothing the router cannot route, apart from the custom-Space pattern.
const accepted = ["comfyui", "free_api", "hf_ltx_fast", "hf_wan", "hf_custom_1", "template", "clip_library"]
  .filter(shouldCaptureGeneratedScene);
for (const provider of accepted) {
  assert.ok(
    ROUTED_SCENE_PROVIDERS.includes(provider) || /^hf_custom_[1-5]$/.test(provider),
    `${provider} is accepted by the guard but is neither routed nor a custom Space`,
  );
}

console.log("scene capture guard and provider router agree");
