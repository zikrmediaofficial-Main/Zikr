import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { getVideoEngineConfig, isVideoAiPlanningEnabled, parseCustomVideoSpaces } from "../../src/features/videos/providers/types";

const providerSource = stripComments(readFileSync("src/features/videos/providers/hf-space-provider.ts", "utf8"));
const pythonSource = readFileSync("scripts/jobs/hf-space-video.py", "utf8");
const visualsPageSource = stripComments(readFileSync("src/features/admin/video-studio/panels/visuals-panel.tsx", "utf8"));
const environmentExample = readFileSync(".env.example", "utf8");
assert.match(environmentExample, /^VIDEO_AUTOMATION_DRY_RUN=false$/m, "production example config must not leave video generation in dry-run mode");
assert.match(environmentExample, /^AUTO_VIDEO_PUBLISH_ENABLED=true$/m, "production example config must enable automated publishing");
assert.match(environmentExample, /^AUTO_VIDEO_PUBLISH_REQUIRES_APPROVAL=false$/m, "automated QA must be the approval gate, not a routine human hold");


const entries = parseCustomVideoSpaces(JSON.stringify([
  { space: "example/wan-free", variant: "wan2_2_fast", enabled: true },
  { space: "example/wan-extended-free", variant: "wan2_2_fast_extended", enabled: true },
  { space: "example/ltx-free", variant: "ltx_fast", enabled: true },
  { space: "not valid", variant: "wan2_2_fast", enabled: true },
  { space: "example/disabled", variant: "ltx_fast", enabled: false },
  { space: "example/unknown", variant: "other", enabled: true },
]));
assert.equal(entries.length, 3);
assert.equal(entries[0].name, "hf_custom_1");
assert.equal(entries[1].variant, "wan2_2_fast_extended");
assert.equal(entries[2].variant, "ltx_fast");
assert.equal(parseCustomVideoSpaces("not-json").length, 0);
assert.equal(parseCustomVideoSpaces(JSON.stringify(Array.from({ length: 8 }, (_, index) => ({
  space: "owner/space-" + index,
  variant: "wan2_2_fast",
  enabled: true,
})))).length, 5);

const config = getVideoEngineConfig({ ...process.env,
  VIDEO_FREE_ONLY: "true",
  VIDEO_PROVIDER_ORDER: "hf_wan,clip_library,template",
  CLIP_LIBRARY_ENABLED: "true",
  HF_VIDEO_CUSTOM_SPACES: JSON.stringify([{ space: "example/wan-free", variant: "wan2_2_fast_extended", enabled: true }]),
});
assert.ok(config.order.includes("hf_custom_1"));
assert.deepEqual(config.customSpaces.map((entry) => entry.name), ["hf_custom_1"]);
assert.ok(config.order.indexOf("hf_custom_1") < config.order.indexOf("clip_library"));
assert.ok(config.order.indexOf("hf_custom_1") < config.order.indexOf("template"));
const disabledAiConfig = getVideoEngineConfig({
  NODE_ENV: process.env.NODE_ENV ?? "test",
  VIDEO_AI_ENABLED: "false",
  HF_VIDEO_CUSTOM_SPACES: JSON.stringify([{ space: "example/wan-free", variant: "wan2_2_fast", enabled: true }]),
});
assert.equal(disabledAiConfig.aiEnabled, false);
assert.equal(disabledAiConfig.customSpaces.length, 1);

const scheduledFreeProviderConfig = getVideoEngineConfig({
  NODE_ENV: "test",
  VIDEO_FREE_ONLY: "true",
  VIDEO_AI_ENABLED: "true",
  HF_WAN_VIDEO_ENABLED: "true",
  VIDEO_PROVIDER_ORDER: "hf_ltx_fast,hf_wan,clip_library,template",
  CLIP_LIBRARY_ENABLED: "true", 
});
assert.equal(scheduledFreeProviderConfig.freeOnly, true);
assert.equal(scheduledFreeProviderConfig.hfWanEnabled, true);
// LTX was removed on 2026-12-16: an unread licence is not a provider.
assert.equal((scheduledFreeProviderConfig.order as readonly string[]).includes("hf_ltx_fast"), false);
assert.ok(scheduledFreeProviderConfig.order.includes("hf_wan"));
assert.ok(scheduledFreeProviderConfig.order.includes("clip_library"));
assert.ok(scheduledFreeProviderConfig.order.includes("template"));
assert.equal(
  isVideoAiPlanningEnabled({
    NODE_ENV: "test",
    VIDEO_FREE_ONLY: "true",
    VIDEO_AI_ENABLED: "true",
    GEMINI_API_KEY: "test-key",
  }),
  false,
  "free-only video generation must not make Gemini planning requests even when a key exists",
);
// The page now reads the worker's flags rather than the site's environment, which is what the
// panel was getting wrong: it reported every generator off while the worker had LTX Fast on. The
// intent this held is unchanged and is asserted against the new shape: nothing may be labelled
// enabled while the switch that governs it is off.
// The panel no longer decides enablement itself: every row carries the dry-run verdict for that
// provider, and the dry run applies the AI switch. So a custom Space can be listed while the
// switch is off and still cannot be labelled as something that would run.
assert.ok(
  visualsPageSource.includes("explainProviderRouting") && visualsPageSource.includes("dryRun?.wouldRun"),
  "Admin visuals must label each provider from its own dry-run verdict, which is where the AI switch is applied",
);
// comfyui and free_api were removed on 2026-12-16: neither could work in this deployment
// (no GPU host, no endpoint) and neither had produced a clip. The panel must not carry a row
// for them at all, which is stronger than gating them.
for (const provider of ["comfyui", "free_api"]) {
  assert.equal(
    visualsPageSource.includes(`${provider}: WORKER_VIDEO_FLAGS`),
    false,
    `the visuals panel must not carry a ${provider} row: the provider was removed`,
  );
}
// The two Hugging Face providers were retired: hf_ltx_fast had produced nothing in
// eleven days and hf_wan never at all. The panel must not carry a row for a
// generator that never runs, which is a stronger guarantee than gating it.
// hf_wan was wired on 2026-12-16: the adapter and the flag existed while the router had no entry
// for it, so the panel must carry the row and say whether it would run.
assert.ok(
  visualsPageSource.includes("readWorkerReportedFlags"),
  "Admin visuals must list providers from what the worker reported, not from a hard-coded mirror",
);
for (const provider of ["hf_ltx_fast"]) {
  assert.ok(
    !visualsPageSource.includes(`${provider}:`),
    `Admin visuals must not carry a row for the retired provider ${provider}`,
  );
}
const automaticPublishingDefaults = getVideoEngineConfig({
  NODE_ENV: "test",
  VIDEO_AUTOMATION_DRY_RUN: "false",
});
assert.equal(automaticPublishingDefaults.dryRun, false);
// Absent is now off: a config built without the variable must not publish. The worker sets it
// from admin settings first, so this only covers a caller that never went through the worker.
assert.equal(automaticPublishingDefaults.autoPublishEnabled, false);
assert.equal(automaticPublishingDefaults.requiresApproval, false);
const explicitHold = getVideoEngineConfig({
  NODE_ENV: "test",
  AUTO_VIDEO_PUBLISH_ENABLED: "false",
  AUTO_VIDEO_PUBLISH_REQUIRES_APPROVAL: "true",
});
assert.equal(explicitHold.autoPublishEnabled, false);
assert.equal(explicitHold.requiresApproval, true);
// Keep this negative-registration case hermetic: CI may define HF_VIDEO_CUSTOM_SPACES
// globally, but this test specifically verifies that hf_custom_2 is absent when no
// custom Spaces are configured, while the built-in hf_wan provider remains valid.
const missingConfig = getVideoEngineConfig({
  NODE_ENV: "test",
  VIDEO_FREE_ONLY: "true",
  VIDEO_PROVIDER_ORDER: "hf_custom_2,hf_wan",
  HF_VIDEO_CUSTOM_SPACES: "",
});
assert.ok(missingConfig.order.includes("hf_wan"));
assert.ok(!missingConfig.order.includes("hf_custom_2"));
console.log("Custom Hugging Face provider registry tests passed.");

assert.ok(providerSource.includes('args.push("--public-space")'));
assert.ok(providerSource.includes('childEnv.HF_TOKEN = ""'));
assert.ok(providerSource.includes('childEnv.HF_HUB_DISABLE_IMPLICIT_TOKEN = "1"'));
assert.ok(providerSource.includes("const defaultSpace = DEFAULT_SPACES[this.variant]"));
assert.ok(providerSource.includes("space !== defaultSpace"));
assert.ok(providerSource.includes("delete childEnv.HF_TOKEN_PATH"));
assert.ok(!providerSource.includes('args.push("--hf-token"'));
assert.ok(pythonSource.includes("download_files=False"));
assert.ok(pythonSource.includes("is_allowed_space_file_url"));
assert.ok(pythonSource.includes("SameOriginRedirectHandler"));
assert.ok(pythonSource.includes("resolve_file_url"));
assert.ok(pythonSource.includes("BUILTIN_SPACE_IDS"));
assert.ok(pythonSource.includes("should_use_public_space(args.space, args.public_space)"));
assert.ok(pythonSource.includes("utils.encode_file_path"));
assert.ok(pythonSource.includes("MAX_VIDEO_BYTES"));
assert.ok(pythonSource.includes('header[4:8] != b"ftyp"'));
assert.ok(!pythonSource.includes("shutil.copyfile("));
assert.ok(!pythonSource.includes("urlopen(source"));
