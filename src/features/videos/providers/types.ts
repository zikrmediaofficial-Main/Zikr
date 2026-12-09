export type VideoProviderName =
  | "template"
  | "comfyui"
  | "free_api"
  | "clip_library"
  | "hf_wan"
  | "hf_ltx_fast"
  | "hf_custom_1"
  | "hf_custom_2"
  | "hf_custom_3"
  | "hf_custom_4"
  | "hf_custom_5";

export type VideoGenerationInput = {
  requestId: string;
  title: string;
  description: string;
  category: string;
  text: string;
  audience?: "general" | "kids";
  seriesTitle?: string;
  episodeNumber?: number;
  learningObjective?: string;
  sourceId?: string;
  sourceUrl?: string;
  format: "vertical" | "horizontal";
  durationSeconds?: number;
  language: "ar";
  style?: string;
  preferredProvider?: VideoProviderName;
  /** Owner-chosen saved scene. Still must pass every clip rights, audience and orientation check. */
  preferredClipId?: string;
};

export type VideoGenerationResult = {
  ok: boolean;
  provider: VideoProviderName;
  localPath?: string;
  videoUrl?: string;
  /** Additional approved clips this result is cut from, in shot order (clip library only). */
  videoUrls?: string[];
  providerJobId?: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
  audioPresent?: boolean;
  clipLibraryRights?: {
    clipId: string;
    category: string;
    audience: "general" | "kids";
    sourceKind: string;
    cloudinaryPublicId: string;
    license: string;
    evidence: string;
    reviewedBy: string;
    reviewedAt: string;
    audioMuted: boolean;
    width: number;
    height: number;
    durationSeconds: number;
  };
  error?: string;
};

export interface VideoProvider {
  readonly name: VideoProviderName;
  isAvailable(): Promise<boolean>;
  generate(input: VideoGenerationInput): Promise<VideoGenerationResult>;
}

export type HuggingFaceVideoVariant = "wan2_2_fast" | "wan2_2_fast_extended" | "ltx_fast";

export type VideoEngineConfig = {
  order: VideoProviderName[];
  freeOnly: boolean;
  aiEnabled: boolean;
  comfyUiEnabled: boolean;
  freeApiEnabled: boolean;
  clipLibraryEnabled: boolean;
  hfWanEnabled: boolean;
  hfLtxFastEnabled: boolean;
  customSpaces: Array<{ name: Extract<VideoProviderName, `hf_custom_${number}`>; space: string; variant: HuggingFaceVideoVariant }>;
  dailyLimit: number;
  maxRetries: number;
  staleAfterMinutes: number;
  defaultFormat: "vertical" | "horizontal";
  defaultDuration: number;
  dryRun: boolean;
  autoPublishEnabled: boolean;
  requiresApproval: boolean;
};

const PROVIDERS: VideoProviderName[] = [
  "hf_ltx_fast",
  "hf_wan",
  "comfyui",
  "free_api",
  "clip_library",
  "template",
  "hf_custom_1",
  "hf_custom_2",
  "hf_custom_3",
  "hf_custom_4",
  "hf_custom_5",
];

function bool(value: string | undefined, fallback: boolean) {
  if (value === undefined) return fallback;
  return value.toLowerCase() === "true";
}

export function parseCustomVideoSpaces(value: string | undefined): VideoEngineConfig["customSpaces"] {
  if (!value?.trim()) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 5).flatMap((item, index) => {
      if (!item || typeof item !== "object") return [];
      const row = item as Record<string, unknown>;
      const space = typeof row.space === "string" ? row.space.trim() : "";
      const variant = row.variant === "wan2_2_fast" || row.variant === "wan2_2_fast_extended" || row.variant === "ltx_fast" ? row.variant : null;
      if (!space || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(space) || !variant || row.enabled !== true) return [];
      return [{ name: (`hf_custom_${index + 1}`) as Extract<VideoProviderName, `hf_custom_${number}`>, space, variant }];
    });
  } catch {
    return [];
  }
}

/**
 * Gemini editorial planning is opt-in only when both the global AI switch and
 * the non-free-mode switch are enabled and a server key is present.
 */
export function isVideoAiPlanningEnabled(env = process.env): boolean {
  const config = getVideoEngineConfig(env);
  return !config.freeOnly && config.aiEnabled && Boolean(env.GEMINI_API_KEY?.trim());
}

export function getVideoEngineConfig(env = process.env): VideoEngineConfig {
  const customSpaces = parseCustomVideoSpaces(env.HF_VIDEO_CUSTOM_SPACES);
  const availableProviders = new Set<VideoProviderName>([
    "hf_ltx_fast", "hf_wan", "comfyui", "free_api", "clip_library", "template",
    ...customSpaces.map((entry) => entry.name),
  ]);
  const order = (env.VIDEO_PROVIDER_ORDER ?? "hf_ltx_fast,hf_wan,comfyui,free_api")
    .split(",")
    .map((value) => value.trim() as VideoProviderName)
    .filter(
      (value, index, values) =>
        PROVIDERS.includes(value) && availableProviders.has(value) && values.indexOf(value) === index,
    );

  const customProviderNames = customSpaces.map((entry) => entry.name);
  const configuredOrder = (order.length ? order : ["hf_ltx_fast", "hf_wan", "comfyui", "free_api"] as VideoProviderName[])
    .filter((name) => !customProviderNames.includes(name as typeof customProviderNames[number]));
  const fallbackIndex = configuredOrder.findIndex((name) => name === "clip_library" || name === "template");
  const insertionIndex = fallbackIndex < 0 ? configuredOrder.length : fallbackIndex;
  const providerOrder = [...configuredOrder.slice(0, insertionIndex), ...customProviderNames, ...configuredOrder.slice(insertionIndex)];

  return {
    order: providerOrder.filter((value, index, values) => values.indexOf(value) === index),
    // Free-only mode is the safe default. Non-free/custom endpoints need an explicit opt-out.
    freeOnly: bool(env.VIDEO_FREE_ONLY, true),
    aiEnabled: bool(env.VIDEO_AI_ENABLED, false),
    comfyUiEnabled: bool(env.COMFYUI_ENABLED, false),
    freeApiEnabled: bool(env.FREE_VIDEO_PROVIDER_ENABLED, false),
    clipLibraryEnabled: bool(env.CLIP_LIBRARY_ENABLED, false),
    hfWanEnabled: bool(env.HF_WAN_VIDEO_ENABLED, false),
    hfLtxFastEnabled: bool(env.HF_LTX_FAST_VIDEO_ENABLED, false),
    customSpaces,
    dailyLimit: Math.max(1, Number(env.VIDEO_DAILY_LIMIT ?? 10) || 10),
    maxRetries: Math.min(8, Math.max(1, Number(env.VIDEO_MAX_RETRIES ?? 3) || 3)),
    staleAfterMinutes: Math.max(
      5,
      Number(env.VIDEO_STALE_AFTER_MINUTES ?? 30) || 30,
    ),
    defaultFormat:
      env.VIDEO_DEFAULT_FORMAT === "horizontal" ? "horizontal" : "vertical",
    defaultDuration: Math.min(
      45,
      Math.max(5, Number(env.VIDEO_DEFAULT_DURATION ?? 8) || 8),
    ),
    dryRun: bool(env.VIDEO_AUTOMATION_DRY_RUN, false),
    autoPublishEnabled: bool(env.AUTO_VIDEO_PUBLISH_ENABLED, true),
    requiresApproval: bool(env.AUTO_VIDEO_PUBLISH_REQUIRES_APPROVAL, false),
  };
}
