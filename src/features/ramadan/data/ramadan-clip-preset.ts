import type { VideoTemplateConfig } from "@/features/videos/services/template-config";

/**
 * The look the thirty Ramadan clips share, so the month reads as one series.
 *
 * It is a preset over templates the studio already has: the lantern-glow
 * background, which the template map already resolves to the gold scene, and the
 * gold palette. Nothing new is drawn here.
 *
 * `audioPolicy: "verified-audio-only"` is the field that makes it safe. It forbids
 * text-to-speech audio on a clip, so no synthetic voice can end up reading a verse;
 * the only sound a Ramadan clip can carry is the verified recitation, with the verse
 * burned as a caption and the reference under it.
 */
export const RAMADAN_CLIP_PRESET = {
  id: "ramadan-lantern",
  titleAr: "فانوس رمضان",
  titleEn: "Ramadan lantern",
  config: {
    assetKey: "lantern-glow",
    defaultFormat: "vertical",
    motion: "slow",
    fontPreset: "uthmani",
    palette: "gold",
    safeArea: "standard",
    captionStyle: "classic",
    sourceCardStyle: "compact",
    audioPolicy: "verified-audio-only",
  } satisfies VideoTemplateConfig,
} as const;
