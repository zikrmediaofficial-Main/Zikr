import {
  LAYL_EPISODES,
  LAYL_PROGRAM_ID,
  LAYL_PROGRAM_TITLE,
  LAYL_VISUAL_THEME,
  LAYL_VOICE_PROFILE,
  type LaylEpisode,
} from "../data/layl-program";

export type LatestLaylEpisodeState = {
  episodeNumber: number;
  status: string;
  createdAt: string;
};

export function isoWeekKey(date: Date): string | null {
  if (!Number.isFinite(date.getTime())) return null;
  const thursday = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = thursday.getUTCDay() || 7;
  thursday.setUTCDate(thursday.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const week = Math.ceil((((thursday.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7);
  return String(thursday.getUTCFullYear()) + "-W" + String(week).padStart(2, "0");
}

/**
 * The two moments a week the series advances: Sunday and Wednesday.
 *
 * It ran once a week until 30 December 2026, when the owner asked for the eight rebuilt episodes to
 * be reached in four weeks rather than eight. Two slots a week is the same rule with a second slot,
 * not a different rule: the series still only advances after the previous episode rendered, so a
 * failure stops it rather than being skipped past.
 */
export type LaylSlot = { id: "sun" | "wed"; start: Date };

export function laylSlotFor(now: Date): LaylSlot | null {
  const day = now.getUTCDay();
  if (day !== 0 && day !== 3) return null;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  return { id: day === 0 ? "sun" : "wed", start };
}

/**
 * The episode this slot makes, or null.
 *
 * A slot makes at most one episode: if the latest episode was created inside this slot, the slot has
 * already been served and returns null. That is what stops Wednesday from making the same episode
 * Sunday made, and what stops a rerun on either day from making a second one.
 */
export function resolveNextScheduledLaylEpisode(
  now: Date,
  latest: LatestLaylEpisodeState | null,
): LaylEpisode | null {
  const slot = laylSlotFor(now);
  if (!slot) return null;

  if (!latest) return LAYL_EPISODES[0] ?? null;
  if (latest.status !== "completed") return null;

  const created = new Date(latest.createdAt);
  if (!Number.isFinite(created.getTime())) return null;
  if (created.getTime() >= slot.start.getTime()) return null;

  const nextNumber = latest.episodeNumber + 1;
  return LAYL_EPISODES.find((episode) => episode.number === nextNumber) ?? null;
}

/**
 * The request body for one ليل episode.
 *
 * One builder, two callers: the studio's programme panel and the library's «الحلقة التالية» button.
 * They used to be one caller, and the second would have copied the object - which is how two screens
 * start sending subtly different requests for the same episode.
 */
export function buildLaylEpisodeRequestBody(episode: LaylEpisode, narration: string) {
  return {
    title: LAYL_PROGRAM_TITLE + " | الموسم الأول | الحلقة " + episode.number + ": " + episode.title,
    description: episode.description,
    category: "other" as const,
    narration,
    content: {
      workflow: "layl-program",
      seriesId: LAYL_PROGRAM_ID,
      seriesTitle: LAYL_PROGRAM_TITLE,
      seasonNumber: 1,
      episodeNumber: episode.number,
      episodeTitle: episode.title,
      voiceProfile: LAYL_VOICE_PROFILE,
      language: "ar-EG",
      audience: "general",
      contentFormat: "weekly_program_episode",
      videoFormat: "vertical",
      resolution: "1080x1920",
      visualTheme: LAYL_VISUAL_THEME,
      visualBackground: episode.visualBackground,
      sourceType: "editorial",
      sourceLabel: episode.referenceLabel,
      sourceUrl: episode.referenceUrl,
      editorialNote: episode.editorialNote,
      approvalStatus: "awaiting_human_review",
    },
  };
}

/** The episode after this number, or null when the list has no next one. */
export function laylEpisodeAfter(latestEpisodeNumber: number | null): LaylEpisode | null {
  const nextNumber = (latestEpisodeNumber ?? 0) + 1;
  return LAYL_EPISODES.find((episode) => episode.number === nextNumber) ?? null;
}
