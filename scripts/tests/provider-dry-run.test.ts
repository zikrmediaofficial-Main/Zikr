// A panel that reads a hard-coded mirror can claim a provider is enabled while the router has no
// entry for it, which is exactly the state hf_wan was left in. These checks hold the two things
// that fix it: the dry run names the provider it is talking about and runs the router's own gates,
// and the panel's provider rows come from the worker's report rather than from the mirror.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { configFromReportedFlags, explainProviderRouting } from "../../src/features/videos/providers/provider-dry-run";
import { sceneProviderSkipReason } from "../../src/features/videos/providers/provider-router";
import type { WorkerReportedFlags } from "../../src/features/videos/providers/worker-reported-flags";

const base: WorkerReportedFlags = {
  order: ["hf_wan", "clip_library", "template"],
  aiEnabled: true,
  hfWanEnabled: true,
  clipLibraryEnabled: true,
  dryRun: false,
  dailyLimit: 24,
  freeOnly: true,
  routedSceneProviders: ["hf_wan"],
  reportedAt: "2026-12-16T13:00:00.000Z",
  source: "worker",
  ageMinutes: 5,
};

const budget = { day: "2026-12-16", secondsReserved: 120, budgetSeconds: 300, resetsAt: "2026-12-17T00:00:00.000Z" };

// The reported flags are parsed by the worker's own config function, not by a second copy of the rules.
const config = configFromReportedFlags(base);
assert.deepEqual(config.order, ["hf_wan", "clip_library", "template"]);
assert.equal(config.aiEnabled, true);
assert.equal(config.hfWanEnabled, true);
assert.equal(config.freeOnly, true);

// A wired, switched-on provider with budget left would run.
const wired = await explainProviderRouting("hf_wan", base, { budget });
assert.equal(wired.wouldRun, true, "hf_wan is in the router and enabled, so it must be reported as tried");
assert.equal(wired.checks.length, 4, "order, factory, gates and budget are each reported");

// The exact state the todo is about: the flag is on and the router cannot build it.
const noFactory = await explainProviderRouting("hf_wan", { ...base, routedSceneProviders: [] }, { budget });
assert.equal(noFactory.wouldRun, false);
assert.match(String(noFactory.reason), /no factory/, "a name with no factory must be reported as unroutable, not as enabled");

// The budget refusal is the budget sentence, in the owner's words, not a provider failure.
const spent = await explainProviderRouting("hf_wan", base, {
  budget: { ...budget, secondsReserved: 300 },
});
assert.equal(spent.wouldRun, false);
assert.match(String(spent.reason), /daily free GPU budget spent, resets at 2026-12-17T00:00:00.000Z/);

// An unreadable budget refuses rather than reporting a green light.
const unreadable = await explainProviderRouting("hf_wan", base, { budget: null });
assert.equal(unreadable.wouldRun, false, "a budget that cannot be read must not report hf_wan as ready");
assert.match(String(unreadable.reason), /budget could not be read/);

// The AI switch gates a generative provider and never the renderer or the clip library.
assert.match(String(sceneProviderSkipReason({ name: "hf_wan", config: { ...config, aiEnabled: false }, hasProvider: true, isCustomFreeSpace: false })), /AI generation is switched off/);
assert.equal(sceneProviderSkipReason({ name: "template", config: { ...config, aiEnabled: false }, hasProvider: true, isCustomFreeSpace: false }), null);
assert.equal(sceneProviderSkipReason({ name: "clip_library", config: { ...config, aiEnabled: false }, hasProvider: true, isCustomFreeSpace: false }), null);

// Free-only mode still permits the public Spaces and the renderer, and refuses anything else.
assert.equal(sceneProviderSkipReason({ name: "hf_wan", config, hasProvider: true, isCustomFreeSpace: false }), null);
assert.match(String(sceneProviderSkipReason({ name: "some_paid_api", config, hasProvider: true, isCustomFreeSpace: false })), /free-only/);

// The panel must not decide provider rows from the hard-coded mirror.
const panel = readFileSync("src/features/admin/video-studio/panels/visuals-panel.tsx", "utf8");
assert.ok(
  !panel.includes("WORKER_VIDEO_FLAGS"),
  "the panel must read the worker's report; a hard-coded mirror is how it came to lie about hf_wan",
);
assert.ok(panel.includes("readWorkerReportedFlags"), "the panel must read what the worker reported");
assert.ok(panel.includes("explainProviderRouting"), "each provider needs its own dry-run verdict");

// The worker must actually write that report, or the panel falls back to the mirror forever.
const worker = readFileSync("scripts/run-background-jobs.ts", "utf8");
assert.ok(worker.includes("workerFlags:") && worker.includes("routedSceneProviders"), "the worker must report its effective flags and the router's own provider list");

console.log("provider dry run: per-provider verdicts, budget refusal and the worker report agree");
