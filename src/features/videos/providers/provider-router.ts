import { ClipLibraryVideoProvider } from "./clip-library-provider";
import type { ClipLibraryStore } from "./clip-library";
import { HuggingFaceSpaceVideoProvider } from "./hf-space-provider";
import {
  getVideoEngineConfig,
  type VideoGenerationInput,
  type VideoGenerationResult,
  type VideoProvider,
} from "./types";
import { TemplateVideoProvider } from "./template-provider";

/**
 * The providers that make a scene of their own, as opposed to composing clips that already exist.
 *
 * This record is the single source of truth for that set: the router builds its providers from it,
 * and `shouldCaptureGeneratedScene` reads the names it exports. When a provider is retired from the
 * router it disappears from here, so a capture guard cannot go on naming a provider nothing can
 * route to - which is exactly what happened when the two retired Hugging Face providers stayed in
 * the guard's list after they left the router. The guard reads this file as text, so the retired
 * names are deliberately not written here.
 */
export const SCENE_PROVIDER_FACTORIES: Record<string, (env: NodeJS.ProcessEnv) => VideoProvider> = {
  // hf_wan belongs here deliberately. The adapter and HF_WAN_VIDEO_ENABLED both existed while this
  // record was empty, so the flag could be switched on and change nothing: the router found no
  // provider under the name and skipped it before any call. A flag that looks wired and is not is
  // the worst of the three states, so the name is now a real route. The budget pre-flight that
  // stops the call when the day's free GPU is spent lives in the adapter, where the call is made.
  hf_wan: () => new HuggingFaceSpaceVideoProvider("wan2_2_fast", { name: "hf_wan" }),
};

/** Names of the providers the router can actually route to and that produce their own scene. */
export const ROUTED_SCENE_PROVIDERS: readonly string[] = Object.keys(SCENE_PROVIDER_FACTORIES);

/**
 * Why a candidate provider would be skipped, or null when it would be tried.
 *
 * The router and the admin dry-run both call this, so the panel cannot report a different decision
 * from the one the worker takes. Before it existed the panel read a hard-coded flag mirror and
 * claimed hf_wan was enabled while this record had no entry for it.
 */
export function sceneProviderSkipReason(input: {
  name: string;
  config: ReturnType<typeof getVideoEngineConfig>;
  /** Whether the router actually built a provider under this name. */
  hasProvider: boolean;
  /** Custom Spaces are routed by name at runtime and are not in the record above. */
  isCustomFreeSpace: boolean;
  /** Kids content keeps the stricter rule: free-only means nothing that can bill, quota or no quota. */
  kidsOnly?: boolean;
}): string | null {
  const { name, config, hasProvider, isCustomFreeSpace } = input;
  // Kids content does not take the ZeroGPU exemption below. A pipeline that generates children's films
  // on a schedule must not be able to spend the owner's money, and "ZeroGPU is free until the quota runs
  // out" is not a guarantee about what happens when it does.
  if (config.freeOnly && input.kidsOnly && !["template", "clip_library"].includes(name) && !isCustomFreeSpace) {
    return "free-only mode permits the local renderer and the clip library only for kids content";
  }
  // Free-only mode means "nothing here can bill". The built-in public Space runs on the free
  // ZeroGPU quota, which is what this mode is for; before hf_wan was routed the allowlist named
  // only the renderer and the clip library, so free-only would have skipped it even with a factory
  // and its flag on. A custom Space keeps the exemption it already had.
  if (config.freeOnly && !["template", "clip_library", "hf_wan"].includes(name) && !isCustomFreeSpace) {
    return "free-only mode permits the public Spaces and the local renderer only";
  }
  if (name === "clip_library" && !config.clipLibraryEnabled) return "the clip library is switched off";
  // The clip library serves finished manual clips and calls no AI service, so the AI switch does not gate it.
  if (!config.aiEnabled && name !== "template" && name !== "clip_library") {
    return "AI generation is switched off for the worker";
  }
  if (!hasProvider) {
    return "the router has no factory for this name, so the flag that names it cannot do anything";
  }
  return null;
}

export function createVideoProviderRouter(
  templateRenderer: (
    input: VideoGenerationInput,
  ) => Promise<VideoGenerationResult>,
  env = process.env,
  options: { clipStore?: ClipLibraryStore | null; kidsOnly?: boolean } = {},
) {
  const config = getVideoEngineConfig(env);
  const providers: Partial<Record<string, VideoProvider>> = {
    template: new TemplateVideoProvider(templateRenderer),
    ...Object.fromEntries(Object.entries(SCENE_PROVIDER_FACTORIES).map(([name, build]) => [name, build(env)])),
    clip_library: new ClipLibraryVideoProvider(options.clipStore ?? null, config.clipLibraryEnabled),
    ...Object.fromEntries(config.customSpaces.map((entry) => [
      entry.name,
      new HuggingFaceSpaceVideoProvider(entry.variant, { name: entry.name, space: entry.space, enabled: true }),
    ])),
  };

  return {
    config,
    async generate(input: VideoGenerationInput): Promise<VideoGenerationResult> {
      const fallbackCandidates = config.clipLibraryEnabled && !config.order.includes("clip_library")
        ? ["clip_library" as const, ...config.order]
        : config.order;
      const preferred =
        input.preferredProvider && fallbackCandidates.includes(input.preferredProvider)
          ? [input.preferredProvider]
          : [];
      const candidates = [...preferred, ...fallbackCandidates.filter(
        (name) => name !== input.preferredProvider,
      )];
      let templateAttempted = false;
      const providerErrors: string[] = [];

      for (const name of candidates) {
        // Free-only mode permits public Hugging Face Spaces and the local FFmpeg renderer only.
        // Unknown/custom endpoints may have separate billing, so they require explicit opt-in.
        const isCustomFreeSpace = config.customSpaces.some((entry) => entry.name === name);
        const provider = providers[name];
        const skipReason = sceneProviderSkipReason({
          name,
          config,
          hasProvider: Boolean(provider),
          kidsOnly: options.kidsOnly === true,
          isCustomFreeSpace,
        });
        if (skipReason) {
          console.warn("[video-provider-router] Skipping " + name + ": " + skipReason);
          continue;
        }
        if (!provider) continue;
        let available = false;
        try {
          available = await provider.isAvailable();
        } catch (error) {
          console.warn(
            "[video-provider-router] Provider " + name + " availability check threw: " +
            (error instanceof Error ? error.message : String(error)),
          );
          continue;
        }
        if (!available) {
          const message = name + ": unavailable (disabled, missing gradio_client, or no runtime)";
          providerErrors.push(message);
          console.warn("[video-provider-router] " + message);
          continue;
        }

        if (name === "template") templateAttempted = true;
        try {
          const result = await provider.generate(input);
          if (result.ok) return result;
          const message = name + ": " + (result.error || "unknown error");
          providerErrors.push(message);
          console.warn("[video-provider-router] Provider " + name + " failed for " + input.requestId + ": " + (result.error || "unknown error"));
        } catch (error) {
          const message = name + ": " + (error instanceof Error ? error.message : String(error));
          providerErrors.push(message);
          console.warn("[video-provider-router] Provider " + name + " threw for " + input.requestId + ": " +
            (error instanceof Error ? error.message : String(error)));
        }
      }

      if (!templateAttempted && providers.template && (await providers.template.isAvailable())) {
        try {
          return await providers.template.generate(input);
        } catch (error) {
          return {
            ok: false,
            provider: "template",
            error: error instanceof Error ? error.message : String(error),
          };
        }
      }

      return {
        ok: false,
        provider: "template",
        error: providerErrors.length
          ? providerErrors.join(" | ").slice(0, 1800)
          : "All enabled video providers failed.",
      };
    },
  };
}
