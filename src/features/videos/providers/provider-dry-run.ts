/**
 * A dry run that names the provider it is talking about.
 *
 * One global dry-run switch cannot answer "which provider would have run", which is the only
 * question worth asking of a panel when nothing is generating. This runs the router's own gates
 * for one provider, in the router's own order, and adds the two facts the router learns only at
 * call time: whether a provider is switched on in the worker, and whether the free GPU budget has
 * anything left. It never calls a provider.
 */
import { freeGpuBudgetSpentMessage, readFreeGpuBudget, type FreeGpuBudget } from "./free-gpu-budget";
import { sceneProviderSkipReason } from "./provider-router";
import { getVideoEngineConfig, type VideoEngineConfig } from "./types";
import type { WorkerReportedFlags } from "./worker-reported-flags";

export type ProviderDryRunCheck = {
  check: string;
  passed: boolean;
  detail: string;
};

export type ProviderDryRun = {
  provider: string;
  wouldRun: boolean;
  reason: string | null;
  checks: ProviderDryRunCheck[];
  budget: FreeGpuBudget | null;
};

const ALWAYS_BUILT = ["template", "clip_library"];

/** The engine config the worker reported, parsed by the same function the worker uses. */
export function configFromReportedFlags(flags: WorkerReportedFlags): VideoEngineConfig {
  return getVideoEngineConfig({
    VIDEO_FREE_ONLY: String(flags.freeOnly),
    VIDEO_AI_ENABLED: String(flags.aiEnabled),
    HF_WAN_VIDEO_ENABLED: String(flags.hfWanEnabled),
    CLIP_LIBRARY_ENABLED: String(flags.clipLibraryEnabled),
    VIDEO_AUTOMATION_DRY_RUN: String(flags.dryRun),
    VIDEO_PROVIDER_ORDER: flags.order.join(","),
    VIDEO_DAILY_LIMIT: String(flags.dailyLimit),
  } as unknown as NodeJS.ProcessEnv);
}

export async function explainProviderRouting(
  provider: string,
  flags: WorkerReportedFlags,
  options: { budget?: FreeGpuBudget | null } = {},
): Promise<ProviderDryRun> {
  const config = configFromReportedFlags(flags);
  const isCustomFreeSpace = /^hf_custom_[1-5]$/.test(provider);
  const checks: ProviderDryRunCheck[] = [];

  const position = flags.order.indexOf(provider);
  checks.push({
    check: "in the worker's order",
    passed: position >= 0,
    detail: position >= 0 ? `position ${position + 1} of ${flags.order.length}` : "not in VIDEO_PROVIDER_ORDER",
  });

  const hasProvider = ALWAYS_BUILT.includes(provider) || isCustomFreeSpace || flags.routedSceneProviders.includes(provider);
  checks.push({
    check: "the router can build it",
    passed: hasProvider,
    detail: hasProvider
      ? isCustomFreeSpace
        ? "routed by name as a custom Space"
        : "a factory exists for this name"
      : "no factory, so a flag naming it changes nothing",
  });

  const skipReason = sceneProviderSkipReason({ name: provider, config, hasProvider, isCustomFreeSpace });
  checks.push({
    check: "the router's gates",
    passed: skipReason === null,
    detail: skipReason ?? "free-only, AI switch and clip-library gates all pass",
  });

  let budget: FreeGpuBudget | null = options.budget ?? null;
  if (provider === "hf_wan" && !isCustomFreeSpace) {
    budget = options.budget ?? (await readFreeGpuBudget());
    const remaining = budget ? Math.max(0, budget.budgetSeconds - budget.secondsReserved) : null;
    const spent = budget ? remaining === 0 : true;
    checks.push({
      check: "the free GPU budget",
      passed: !spent,
      detail: budget
        ? spent
          ? freeGpuBudgetSpentMessage(budget.resetsAt)
          : `${remaining} of ${budget.budgetSeconds} seconds left today, resets at ${budget.resetsAt}`
        : "the budget could not be read, so no free GPU call would be made",
    });
  }

  const failed = checks.find((check) => !check.passed);
  return {
    provider,
    wouldRun: !failed,
    reason: failed ? failed.detail : null,
    checks,
    budget,
  };
}
