/**
 * What the panel needs to tell the truth about publishing: which episodes have a film, and which of
 * them are already on the publish queue.
 *
 * Two reads, both bounded, and both optional to the panel: a failed read is reported as a failure so
 * the shelf does not draw a publish button for an episode that is already queued, or claim an
 * episode has no film when the film table was simply not read.
 */

import { supabaseServerAdminRequest } from "@/lib/supabase/server";

import { STUDIO_EPISODE_CONTENT_TYPE, STUDIO_EPISODE_PLACEMENT_KEY } from "./studio-episode-placement";

export type StudioEpisodeFilm = {
  id: string;
  title: string;
  durationSeconds: number | null;
  published: boolean;
  youtubeId: string | null;
};

export type StudioEpisodePlacement = {
  queueRowId: string;
  status: string;
  scheduledAt: string | null;
  errorMessage: string | null;
  targets: string[];
};

export type StudioEpisodePublishingRead = {
  films: Record<string, StudioEpisodeFilm>;
  /** Keyed by episode id, which is what the panel has in hand. */
  placements: Record<string, StudioEpisodePlacement>;
};

const FILM_CHUNK = 100;
const QUEUE_LIMIT = 500;

type FilmRow = {
  id: string;
  title: string | null;
  duration: number | null;
  published: boolean | null;
  youtube_id: string | null;
};

type QueueRow = {
  id: string;
  status: string | null;
  scheduled_at: string | null;
  error_message: string | null;
  target_platforms: string[] | null;
  metadata: Record<string, unknown> | null;
};

export async function readStudioEpisodePublishing(
  videoIds: readonly string[],
): Promise<{ ok: true; value: StudioEpisodePublishingRead } | { ok: false; error: string }> {
  const films: Record<string, StudioEpisodeFilm> = {};
  const placements: Record<string, StudioEpisodePlacement> = {};
  const ids = [...new Set(videoIds.filter((id) => typeof id === "string" && id.trim()))];

  try {
    for (let offset = 0; offset < ids.length; offset += FILM_CHUNK) {
      const chunk = ids.slice(offset, offset + FILM_CHUNK);
      const rows = await supabaseServerAdminRequest<FilmRow[]>(
        `/rest/v1/videos?id=in.(${chunk.map((id) => encodeURIComponent(id)).join(",")})&select=id,title,duration,published,youtube_id`,
      );
      for (const row of Array.isArray(rows) ? rows : []) {
        films[row.id] = {
          id: row.id,
          title: row.title ?? "",
          durationSeconds: Number.isFinite(Number(row.duration)) && Number(row.duration) > 0 ? Number(row.duration) : null,
          published: row.published === true,
          youtubeId: row.youtube_id ?? null,
        };
      }
    }

    const queueRows = await supabaseServerAdminRequest<QueueRow[]>(
      `/rest/v1/social_publish_queue?content_type=eq.${encodeURIComponent(STUDIO_EPISODE_CONTENT_TYPE)}` +
        `&select=id,status,scheduled_at,error_message,target_platforms,metadata&order=created_at.desc&limit=${QUEUE_LIMIT}`,
    );
    for (const row of Array.isArray(queueRows) ? queueRows : []) {
      const record = row.metadata?.[STUDIO_EPISODE_PLACEMENT_KEY];
      const episodeId = record && typeof record === "object" && !Array.isArray(record)
        ? String((record as Record<string, unknown>).episodeId ?? "")
        : "";
      if (!episodeId) continue;
      placements[episodeId] = {
        queueRowId: row.id,
        status: row.status ?? "queued",
        scheduledAt: row.scheduled_at,
        errorMessage: row.error_message,
        targets: Array.isArray(row.target_platforms) ? row.target_platforms : [],
      };
    }

    return { ok: true, value: { films, placements } };
  } catch (error) {
    console.error("[studio/episode-publishing] read failed:", error);
    return {
      ok: false,
      error: "تعذر قراءة حالة النشر من قاعدة البيانات، فالشاشة مش هتقول «مش منشور» وهي مش عارفة.",
    };
  }
}
