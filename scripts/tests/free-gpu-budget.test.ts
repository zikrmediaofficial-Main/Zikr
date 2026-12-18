// The free GPU budget is the difference between "the provider failed, try again" and "the budget
// is spent until 00:00 UTC". A user told the first will retry; a user told the second will not.
// These checks hold the wording, the fail-closed behaviour, and the wiring that made the counter
// reachable at all: hf_wan was in the types and in the workflow while the router had no entry for
// it, so HF_WAN_VIDEO_ENABLED could be set and change nothing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  freeGpuBudgetConfig,
  freeGpuBudgetDay,
  freeGpuBudgetSpentMessage,
  readFreeGpuBudget,
  reserveFreeGpuSeconds,
} from "../../src/features/videos/providers/free-gpu-budget";
import { SCENE_PROVIDER_FACTORIES, ROUTED_SCENE_PROVIDERS, sceneProviderSkipReason } from "../../src/features/videos/providers/provider-router";
import { getVideoEngineConfig } from "../../src/features/videos/providers/types";

// The sentence the panel shows and the refusal carries, in the owner's words.
assert.equal(
  freeGpuBudgetSpentMessage("2026-12-17T00:00:00.000Z"),
  "daily free GPU budget spent, resets at 2026-12-17T00:00:00.000Z",
  "the refusal must name the budget and the hour it resets, not a provider failure",
);
assert.ok(
  freeGpuBudgetSpentMessage(null).includes("resets at"),
  "a refusal with no reset instant still has to say when the budget comes back",
);

// Defaults: five free GPU minutes a day, two minutes charged per Wan call.
const defaults = freeGpuBudgetConfig({} as NodeJS.ProcessEnv);
assert.equal(defaults.budgetSeconds, 300, "the free ZeroGPU quota is five minutes a day");
assert.equal(defaults.secondsPerCall, 120, "one Wan call reserves two minutes of it");
assert.equal(
  freeGpuBudgetConfig({ HF_FREE_GPU_SECONDS_PER_DAY: "600", HF_WAN_GPU_SECONDS_PER_CALL: "90" } as unknown as NodeJS.ProcessEnv).budgetSeconds,
  600,
  "an operator can widen the budget without a code change",
);
assert.equal(
  freeGpuBudgetConfig({ HF_FREE_GPU_SECONDS_PER_DAY: "-5" } as unknown as NodeJS.ProcessEnv).budgetSeconds,
  300,
  "a nonsense budget falls back to the free quota rather than to unlimited",
);

// The day is the UTC day, because the quota resets at UTC midnight and a local day would split it.
assert.equal(freeGpuBudgetDay(new Date("2026-12-16T23:59:59Z")), "2026-12-16");
assert.equal(freeGpuBudgetDay(new Date("2026-12-17T00:00:01Z")), "2026-12-17");

// A granted reservation reads back what the statement reserved.
const granted = await reserveFreeGpuSeconds(120, defaults, async () => [
  { allowed: true, seconds_reserved: 120, budget_seconds: 300, resets_at: "2026-12-17T00:00:00Z", budget_day: "2026-12-16" },
]);
assert.equal(granted.allowed, true);
assert.equal(granted.budget?.secondsReserved, 120);
assert.equal(granted.message, null);

// A refused reservation is the budget sentence, and it carries the reset instant the database returned.
const refused = await reserveFreeGpuSeconds(120, defaults, async () => [
  { allowed: false, seconds_reserved: 300, budget_seconds: 300, resets_at: "2026-12-17T00:00:00+00:00", budget_day: "2026-12-16" },
]);
assert.equal(refused.allowed, false);
assert.equal(refused.message, "daily free GPU budget spent, resets at 2026-12-17T00:00:00+00:00");

// A budget that cannot be read fails closed: an uncounted GPU call is the one outcome the counter exists to stop.
const unreadable = await reserveFreeGpuSeconds(120, defaults, async () => {
  throw new Error("relation video_free_gpu_budget does not exist");
});
assert.equal(unreadable.allowed, false);
assert.ok(
  unreadable.message.includes("could not be checked") && unreadable.message.includes("no free GPU call was made"),
  "an unreadable budget must say the call was not made, not look like a provider error",
);

// The reservation is one statement, not a read followed by a write.
const migration = readFileSync("supabase/migrations/20261216170000_video_free_gpu_budget.sql", "utf8");
assert.ok(
  /on conflict \(budget_day\) do update/.test(migration),
  "the counter must reserve and read back in one statement, or two runs can both spend the last two minutes",
);
assert.ok(
  /where b\.seconds_reserved \+ excluded\.seconds_reserved <= p_budget_seconds/.test(migration),
  "the update must refuse the reservation that would overshoot rather than overshoot and report it",
);
assert.ok(
  /revoke all on table public\.video_free_gpu_budget from public, anon, authenticated/.test(migration),
  "the budget row is server-only",
);

// The wiring: hf_wan is a route, not a name the router skips.
assert.ok(
  ROUTED_SCENE_PROVIDERS.includes("hf_wan"),
  "hf_wan must be in SCENE_PROVIDER_FACTORIES; a flag with no factory can be set and change nothing",
);
const built = SCENE_PROVIDER_FACTORIES.hf_wan(process.env);
assert.equal(built.name, "hf_wan");
assert.equal(typeof built.generate, "function");

// The standing exclusion: quran, hadith, dua and adhkar never reach a generative provider.
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.ok(
  worker.includes('!["quran", "hadith", "dua", "adhkar"].includes(String(request.category))'),
  "the quran/hadith/dua/adhkar exclusion from generative providers is not negotiable and must stay in the worker",
);

// The panel reads the counter, so the read path must exist and stay read-only.
const budgetModule = readFileSync("src/features/videos/providers/free-gpu-budget.ts", "utf8");
assert.ok(
  budgetModule.includes("video_free_gpu_budget?budget_day=eq."),
  "the panel needs a read that does not reserve",
);
assert.equal(typeof readFreeGpuBudget, "function");

console.log("free GPU budget: refusal wording, fail-closed reservation and hf_wan wiring agree");

// Kids content never takes the ZeroGPU exemption. The free quota is a budget, not a guarantee, and a
// scheduled pipeline that makes children's films must not be able to spend money when it runs out.
assert.match(
  String(
    sceneProviderSkipReason({
      name: "hf_wan",
      config: { ...getVideoEngineConfig({} as NodeJS.ProcessEnv), freeOnly: true, aiEnabled: true },
      hasProvider: true,
      isCustomFreeSpace: false,
      kidsOnly: true,
    }),
  ),
  /only for kids content/,
);
assert.equal(
  sceneProviderSkipReason({
    name: "hf_wan",
    config: { ...getVideoEngineConfig({} as NodeJS.ProcessEnv), freeOnly: true, aiEnabled: true },
    hasProvider: true,
    isCustomFreeSpace: false,
    kidsOnly: false,
  }),
  null,
  "and the same provider stays permitted for the adult categories",
);
