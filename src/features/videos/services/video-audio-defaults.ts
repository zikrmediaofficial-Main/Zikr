/**
 * الصوت الافتراضي — the voices and reciter the automatic pipeline uses when a request
 * does not name its own.
 *
 * Stored in admin_settings (key `video_audio_defaults`) and read by the background-jobs
 * runner at the start of a run, the same way the look defaults are. A request that names
 * a voice still wins, so a default never overwrites a deliberate choice.
 */

import { VIDEO_VOICE_PROFILES } from "./voice-profiles";
import { QURAN_VIDEO_RECITERS } from "./quran-reciter";

export const VIDEO_AUDIO_DEFAULT_CATEGORIES = ["quran", "hadith", "dua", "adhkar", "story", "other"] as const;
export type VideoAudioDefaultCategory = (typeof VIDEO_AUDIO_DEFAULT_CATEGORIES)[number];

export type VideoAudioDefaults = {
  categories: Partial<Record<VideoAudioDefaultCategory, { voiceProfile: string }>>;
  /** A reciter code pins one voice for every automatic Quran video; "rotate" walks the verified list. */
  quranReciter: "rotate" | string;
};

const VOICE_IDS = new Set(VIDEO_VOICE_PROFILES.map((profile) => profile.id));
const RECITER_CODES = new Set(QURAN_VIDEO_RECITERS.map((reciter) => reciter.code));

export function isKnownVideoVoiceProfileId(value: unknown): value is string {
  return typeof value === "string" && VOICE_IDS.has(value);
}

export function isKnownQuranReciterCode(value: unknown): value is string {
  return typeof value === "string" && RECITER_CODES.has(value);
}

/**
 * Whether the render's own voice policy would accept this profile for this category.
 * The policy throws on a mismatched style, so a default that ignored this would break
 * every render of that category rather than fail once at save time.
 */
export function videoAudioVoiceAllowedForCategory(category: string, profileId: unknown): boolean {
  if (!isKnownVideoVoiceProfileId(profileId)) return false;
  const profile = VIDEO_VOICE_PROFILES.find((entry) => entry.id === profileId)!;
  const key = category.trim().toLowerCase();
  if (key === "quran") return profile.id === "quran_reciter";
  if (key === "hadith" || key === "adhkar") return profile.style === "hadith";
  // Everything else is general editorial narration, which the policy pins to a
  // documentary voice (dua included).
  return profile.style === "documentary";
}

/**
 * Validates a stored row. Anything it cannot verify is dropped rather than carried into
 * a render, so a hand-edited settings row cannot put an unknown voice into a video.
 */
export function parseVideoAudioDefaults(value: unknown): VideoAudioDefaults | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const categories: VideoAudioDefaults["categories"] = {};
  const rawCategories = record.categories;
  if (rawCategories && typeof rawCategories === "object" && !Array.isArray(rawCategories)) {
    for (const key of VIDEO_AUDIO_DEFAULT_CATEGORIES) {
      const entry = (rawCategories as Record<string, unknown>)[key];
      if (!entry || typeof entry !== "object") continue;
      const voiceProfile = (entry as Record<string, unknown>).voiceProfile;
      if (videoAudioVoiceAllowedForCategory(key, voiceProfile)) {
        categories[key] = { voiceProfile: voiceProfile as string };
      }
    }
  }
  const rawReciter = record.quranReciter;
  const quranReciter =
    rawReciter === "rotate" ? "rotate" : isKnownQuranReciterCode(rawReciter) ? rawReciter : "rotate";
  if (!Object.keys(categories).length && quranReciter === "rotate") return null;
  return { categories, quranReciter };
}

/** The voice the operator saved for a category, or undefined when none is set. */
export function videoAudioDefaultVoice(
  defaults: VideoAudioDefaults | null,
  category: string,
): string | undefined {
  if (!defaults) return undefined;
  const key = category.trim().toLowerCase() as VideoAudioDefaultCategory;
  return defaults.categories[key]?.voiceProfile;
}

/** The reciter a pinned default names, or null when automatic videos should rotate. */
export function videoAudioDefaultReciterCode(defaults: VideoAudioDefaults | null): string | null {
  if (!defaults || defaults.quranReciter === "rotate") return null;
  return isKnownQuranReciterCode(defaults.quranReciter) ? defaults.quranReciter : null;
}
