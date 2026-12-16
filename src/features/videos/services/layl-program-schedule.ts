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
 * The weekly series advances only on Sunday and only after the previous
 * episode has rendered successfully. A generation failure or same-week run
 * cannot silently skip an episode or create a duplicate.
 */
export function resolveNextScheduledLaylEpisode(
  now: Date,
  latest: LatestLaylEpisodeState | null,
): LaylEpisode | null {
  if (now.getUTCDay() !== 0) return null;
  const currentWeek = isoWeekKey(now);
  if (!currentWeek) return null;

  if (!latest) return LAYL_EPISODES[0] ?? null;
  if (latest.status !== "completed") return null;

  const previousCreatedAt = isoWeekKey(new Date(latest.createdAt));
  if (!previousCreatedAt || previousCreatedAt === currentWeek) return null;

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
