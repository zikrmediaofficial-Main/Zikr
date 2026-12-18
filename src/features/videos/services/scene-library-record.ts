/**
 * A generated scene, recorded so it can be reused instead of paid for twice.
 *
 * The library row is the scene itself: what it shows, the register it plays in, the topic it
 * belongs to, its shape and length, whether text is burned into it, and which request first
 * produced it. Mood and topic are closed vocabularies rather than free text, because tags that
 * drift make matching rot within a month and a wrong reuse is worse than a new scene.
 */

import { ROUTED_SCENE_PROVIDERS } from "@/features/videos/providers/provider-router";
import { createHash } from "node:crypto";

import { VIDEO_TEMPLATE_ASSETS, type VideoTemplateAsset } from "./template-config";

export const SCENE_MOODS = ["calm", "reflective", "hopeful", "solemn", "warm", "dramatic"] as const;
export type SceneMood = (typeof SCENE_MOODS)[number];

export const SCENE_TOPICS = ["quran", "hadith", "dua", "adhkar", "story", "kids", "general"] as const;
export type SceneTopic = (typeof SCENE_TOPICS)[number];

export type GeneratedSceneInput = {
  category: string;
  audience?: unknown;
  bytes: Uint8Array;
  width: number;
  height: number;
  durationSeconds: number;
  /** Null for a seeded plate: no request produced it, and the column allows that. */
  requestId: string | null;
  /**
   * The look the pipeline asked the generator for, taken from the request rather than read back
   * off the pixels. This is the tag a later composer matches on, so it is required whenever a
   * request produced the scene: an untagged scene is one nothing can be served from.
   */
  visualTheme?: string;
  /** The render's own scene key when it has one; it only chooses the register. */
  planScene?: string;
  title: string;
};

export type GeneratedSceneRecord = {
  title: string;
  category: SceneTopic;
  audience: "general" | "kids";
  width: number;
  height: number;
  duration_seconds: number;
  audio_muted: true;
  has_burned_text: false;
  origin: "generated";
  visual_theme: VideoTemplateAsset | null;
  mood: SceneMood;
  topic: SceneTopic;
  content_hash: string;
  source_request_id: string | null;
  source_kind: "owned_original";
  rights_license: string;
  rights_evidence: string;
  rights_reviewer: string;
  rights_reviewed_at: string;
  status: "approved";
};

/**
 * Which providers make a new scene and which merely hand back a clip that is already stored.
 *
 * The clip library is deliberately excluded: its clips are already rows, and re-uploading one as a
 * generated scene would duplicate it and misstate its provenance as ours outright.
 */
export function shouldCaptureGeneratedScene(provider: string): boolean {
  // Read the router rather than restate it: hf_ltx_fast and hf_wan are retired and no longer routed,
  // and a guard that still accepted them claimed to capture scenes nothing would produce. The custom
  // Spaces are routed by name pattern, not by the factories map.
  return ROUTED_SCENE_PROVIDERS.includes(provider) || /^hf_custom_[1-5]$/.test(provider);
}

/** A theme tag is only a tag when it comes from the closed vocabulary the renderer draws from. */
export function sceneThemeTag(value: unknown): VideoTemplateAsset | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return (VIDEO_TEMPLATE_ASSETS as readonly string[]).includes(trimmed) ? (trimmed as VideoTemplateAsset) : null;
}

export function sceneContentHash(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Maps a request to the register its scenes belong to, from the closed vocabulary only. */
export function sceneMoodForRequest(category: string, planScene?: string): SceneMood {
  const key = category.trim().toLowerCase();
  if (key === "quran" || key === "adhkar") return planScene === "night" ? "solemn" : "calm";
  if (key === "dua") return "hopeful";
  if (key === "hadith") return "reflective";
  if (key === "story") return "dramatic";
  if (key === "kids") return "warm";
  return "reflective";
}

export function sceneTopicForCategory(category: string): SceneTopic {
  const key = category.trim().toLowerCase();
  return (SCENE_TOPICS as readonly string[]).includes(key) ? (key as SceneTopic) : "general";
}

/**
 * The row a generated scene becomes. Generated scenes have no third-party licence and no human
 * reviewer, and the row says so explicitly instead of leaving those fields null and looking
 * like an unreviewed clip that nobody checked.
 */
export function buildGeneratedSceneRecord(input: GeneratedSceneInput): GeneratedSceneRecord | null {
  if (!input.bytes.byteLength) return null;
  if (!Number.isInteger(input.width) || input.width < 720) return null;
  if (!Number.isInteger(input.height) || input.height < 720) return null;
  if (!Number.isFinite(input.durationSeconds) || input.durationSeconds < 2 || input.durationSeconds > 60) return null;
  const category = sceneTopicForCategory(input.category);
  const audience: "general" | "kids" = input.audience === "kids" || category === "kids" ? "kids" : "general";
  const visualTheme = sceneThemeTag(input.visualTheme);
  // A request-produced scene with no usable theme tag is refused rather than stored untagged: the
  // composer would never be able to pick it, and a shelf of untagged clips looks full and serves
  // nothing. Seeded plates may carry no theme because no request asked for them.
  if (input.requestId !== null && visualTheme === null) return null;
  return {
    title: input.title.trim().slice(0, 120) || "مشهد مولّد",
    category,
    audience,
    width: input.width,
    height: input.height,
    duration_seconds: Number(input.durationSeconds.toFixed(2)),
    audio_muted: true,
    has_burned_text: false,
    origin: "generated",
    visual_theme: visualTheme,
    mood: sceneMoodForRequest(input.category, input.planScene),
    topic: category,
    content_hash: sceneContentHash(input.bytes),
    source_request_id: input.requestId,
    source_kind: "owned_original",
    rights_license: "Generated by ZIKR; owned outright",
    rights_evidence: "Produced in-house by the ZIKR video pipeline; no third-party footage, music or presenter appears in it.",
    rights_reviewer: "system:generated-scene",
    rights_reviewed_at: new Date(0).toISOString(),
    status: "approved",
  };
}

/** Whether a stored row is a generated scene rather than a manually added, reviewed clip. */
export function isGeneratedScene(row: { origin?: unknown }): boolean {
  return row.origin === "generated";
}

/**
 * What happened when this render tried to keep its scene.
 *
 * A shelf that is empty because nothing generated a scene and a shelf that is empty because saving
 * fails look identical from every screen. The render therefore writes its own outcome on the request
 * row it already owns: stored, skipped with the provider that ran and why it produced nothing to keep,
 * or failed with the reason. The completion write persists it, so this costs no extra request.
 */
export type SceneCaptureOutcome =
  | { outcome: "stored"; topic: string; mood: string; public_id: string; at: string }
  | { outcome: "skipped"; provider: string; reason: string; at: string }
  | { outcome: "failed"; reason: string; at: string };

export function isSceneCaptureRecorded(content: unknown): boolean {
  if (!content || typeof content !== "object" || Array.isArray(content)) return false;
  const record = (content as Record<string, unknown>).sceneCapture;
  return Boolean(record && typeof record === "object" && !Array.isArray(record));
}

/**
 * Why this provider produced no scene worth keeping.
 *
 * The answer is per provider rather than one sentence for all of them: "no scene-producing provider
 * ran" is a status, and the reason it did not is the diagnosis. A retired provider, a missing base URL
 * and a provider whose clips are already rows are three different things to fix, or not to fix.
 */
export function sceneCaptureSkipReason(provider: string): string {
  const name = provider.trim().toLowerCase();
  if (name === "template") return "قالب FFmpeg يركّب المشهد من ألواح موجودة ولا ينتج مشهدًا جديدًا يُحفظ.";
  if (name === "clip_library") return "مكتبة المقاطع تعيد صفوفًا محفوظة أصلًا؛ حفظها ثانية يكرّرها ويخالف مصدرها.";
  if (name === "comfyui") return "ComfyUI لا يعمل: لا يوجد COMFYUI_BASE_URL في بيئة العامل.";
  if (name === "free_api") return "مزوّد Free API لا يعمل: لا توجد نقطة نهاية مضبوطة له.";
  if (name === "hf_ltx_fast" || name === "hf_wan") return "هذا المزوّد متقاعد ولم يعد يُوجَّه إليه الطلب.";
  if (/^hf_custom_[1-5]$/.test(name)) return "مساحة Hugging Face المخصصة غير مهيّأة في بيئة العامل.";
  return "المزوّد " + provider + " لا ينتج مشهدًا يُحفظ.";
}
