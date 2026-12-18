#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";

const failures = [];
const read = (path) => {
  if (!existsSync(path)) {
    failures.push(`missing required AI Visual Factory file: ${path}`);
    return "";
  }
  return readFileSync(path, "utf8");
};

const worker = read("scripts/jobs/template-video-automation.ts");
if (!worker.includes('AI_VISUAL_POLICY_VERSION') || !worker.includes('from "../../src/features/videos/providers/ai-visual-policy"')) failures.push("AI visual policy must be explicitly versioned and imported from the shared policy module");
// The planner no longer calls a model: the plan is derived from the request hash,
// so there is no prompt to build here. The shared policy still binds every model
// that does run (the HF providers), which is asserted against that file below.
if (worker.includes("aiVisualPolicyPromptLine(")) failures.push("AI planner must not build a model prompt: the visual plan is derived from the request, not generated");
if (!worker.includes("resolveDeterministicVideoScene(")) failures.push("AI planner must resolve the scene deterministically from the request");
if (!worker.includes("sourceLocked: true")) failures.push("AI planning metadata must record source locking");
if (!worker.includes("aiVisualPolicyVersion: AI_VISUAL_POLICY_VERSION")) failures.push("render metadata must record the AI visual policy version");
if (!worker.includes('["quran", "hadith", "dua", "adhkar", "story"].includes(request.category)')) failures.push("verified source categories must all be marked sourceLocked");
if (!worker.includes("engineConfig().aiEnabled")) failures.push("AI visual provider gate must remain configuration-controlled");
if (!worker.includes("AI_ATTEMPTS_PER_RUN")) failures.push("AI visual attempts must remain bounded per worker run");
if (worker.includes("gemini-3.5-flash-lite") || worker.includes("trying free fallback model")) failures.push("Gemini visual planning must not retry a second model after a quota or service error");
if (!worker.includes("source text")) failures.push("AI planner must operate from source text");
if (!worker.includes("sourceLocked")) failures.push("AI planner must preserve source-lock semantics");

const policy = read("src/features/videos/providers/ai-visual-policy.ts");
if (!policy.includes('AI_VISUAL_POLICY_VERSION = "2026-12-11-source-locked-v3"')) failures.push("AI visual policy version is missing");
if (!policy.includes("AI_DIVINE_ATTRIBUTION_RULE")) failures.push("AI visual policy must keep the divine-attribution rule (v2)");
if (!policy.includes("AI_TAFSIR_WORDING_RULE")) failures.push("AI visual policy must keep the tafsir-wording rule (v3)");
if (!policy.includes("AI_NO_HEDGING_RULE")) failures.push("AI visual policy must keep the no-hedging rule (v3)");
for (const token of ["prophets or sacred figures", "invented Arabic scripture", "invented religious quotations"]) {
  if (!policy.includes(token)) failures.push(`shared AI visual policy missing: ${token}`);
}
const hf = read("src/features/videos/providers/hf-space-provider.ts");
if (!hf.includes("Absolutely no text, letters")) failures.push("HF provider prompt must forbid generated lettering and must not receive Arabic source text");
if (!hf.includes("aiVisualPolicyPromptLine()")) failures.push("HF provider must consume the shared visual policy");
if (!hf.includes("freeZeroGpuQuotaExhausted") ||
    !hf.includes("Free ZeroGPU quota exhausted; skipping remaining Hugging Face providers")) {
  failures.push("HF providers must stop retrying all Spaces after the account's free ZeroGPU quota is exhausted");
}
const hfAdapter = read("scripts/jobs/hf-space-video.py");
for (const token of [
  "def build_wan_predict_arguments(",
  "def build_wan_extended_predict_arguments(",
  "def build_ltx_predict_arguments(",
  "NEGATIVE_PROMPT",
  'api_name="/generate_video"',
  'api_name="/text_to_video"',
  "build_wan_extended_predict_arguments(handle_file, args.image, prompt, args.duration, args.seed)",
  "build_wan_predict_arguments(handle_file, args.image, prompt, args.duration, args.seed)",
  "build_ltx_predict_arguments(prompt, args.duration, args.seed)",
]) {
  if (!hfAdapter.includes(token)) failures.push("HF Gradio adapter is missing the tested provider contract: " + token);
}
if (!hfAdapter.includes("max(2.0, min(5.0, float(duration)))") ||
    !hfAdapter.includes("max(2.0, min(8.0, float(duration)))") ||
    !hfAdapter.includes("max(2, min(6, int(round(duration)))")) {
  failures.push("HF video adapters must cap short visual clips to the verified Space runtime limits");
}

const router = read("src/features/videos/providers/provider-router.ts");
if (!router.includes("preferredProvider")) failures.push("AI provider preference routing is missing");
// Ninth contract tonight to assert an implementation that was deliberately removed.
// The two Hugging Face routes produced nothing in eleven days and nothing ever,
// so they are out of the route list and off the panel. The adapter stays in the
// tree until the full removal, and this asserts the thing that matters: the router
// must not send work to a provider that has never run.
// hf_wan is a real route again, behind the daily free-GPU budget. What must not come back is a provider
// that has never run (hf_ltx_fast), or a routed generative provider with no budget in front of it.
if (router.includes("hf_ltx_fast")) failures.push("a retired Hugging Face provider is back in the router's route list");
if (router.includes("hf_wan") && !existsSync("src/features/videos/providers/free-gpu-budget.ts")) {
  failures.push("a routed generative provider must sit behind the daily GPU budget");
}
if (!existsSync("src/features/videos/providers/hf-space-provider.ts")) failures.push("the Hugging Face adapter must stay in the tree until the full removal lands");
if (!router.includes("providerErrors.join")) failures.push("AI fallback metadata must preserve individual provider error details");

const q = read("src/features/videos/providers/types.ts");
if (!q.includes("VIDEO_AI_ENABLED")) failures.push("AI generation must remain environment-gated");
if (!q.includes("VIDEO_PROVIDER_ORDER")) failures.push("AI provider order must remain configurable");

const pkg = JSON.parse(read("package.json"));
if (!pkg.scripts["ai:visual:check"]) failures.push("ai:visual:check must be registered");
if (!pkg.scripts["verify:pr"]?.includes("pnpm ai:visual:check")) failures.push("verify:pr must include AI Visual Factory verification");
if (!pkg.scripts["verify"]?.includes("pnpm ai:visual:check")) failures.push("verify must include AI Visual Factory verification");

if (failures.length) {
  console.error("AI_VISUAL_FACTORY_CHECK_FAILED");
  for (const failure of failures) console.error(`❌ ${failure}`);
  process.exit(1);
}
console.log("✅ Phase 11 AI Visual Factory checks passed");
