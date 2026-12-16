import "server-only";

import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import manifest from "@/features/promos/data/promo-library.json";
import { groupByProgramme, PROGRAMMES, type EpisodeRequest, type ProgrammeKey, type EpisodeRow } from "./group";

/**
 * The three shelves, read one each.
 *
 * الحملات is the manifest on disk: it is a record of what the upload returned, so it is read rather
 * than queried. الخلفيات المولدة and حلقات البرامج are rows, and each section reports its own failure
 * instead of taking the page down - a shelf that says "I could not read this" is more useful than one
 * that answers nothing.
 */

export type Section<T> =
  | { state: "ok"; value: T }
  | { state: "empty"; noteAr: string }
  | { state: "unreadable"; reasonAr: string };

export type CampaignFilm = {
  slug: string;
  titleAr: string;
  section: string;
  durationSeconds: number;
  status: string;
  videoUrl: string | null;
  silentUrl: string | null;
  publicId: string | null;
  width: number;
  height: number;
  /** The generation request that owns the file, once the upload step has written it. */
  requestId: string | null;
};

export type GeneratedScene = {
  id: string;
  title: string;
  topic: string | null;
  mood: string | null;
  theme: string | null;
  durationSeconds: number | null;
  videoUrl: string | null;
  createdAt: string;
};

export type CaptureLine = { outcome: string; provider: string; reason: string; at: string } | null;

export type ProgrammeShelf = {
  key: ProgrammeKey;
  labelAr: string;
  descriptionAr: string;
  episodes: EpisodeRow[];
  total: number;
  /** The highest episode number this programme has produced, or null when it has none. */
  latestEpisodeNumber: number | null;
  /**
   * The request for the episode after the latest one, in any state.
   *
   * A manual button will be pressed twice, and a second request for the same episode is how a queue
   * ends up with two episode fours and no way to tell which one the scheduler advances from.
   */
  nextEpisodeRequest: { id: string; status: string; episodeNumber: number } | null;
  /** Kids only: the highest factory sequence produced, and whether the next one already exists. */
  latestFactorySequence: number | null;
  nextKidsRequest: { id: string; status: string; sequence: number } | null;
};

export type VideoLibrary = {
  campaigns: Section<CampaignFilm[]>;
  scenes: Section<GeneratedScene[]>;
  lastCapture: CaptureLine;
  programmes: Section<ProgrammeShelf[]>;
  ungrouped: number;
};

type ManifestItem = {
  slug: string;
  title_ar: string;
  section: string;
  duration_seconds: number;
  width: number;
  height: number;
  status: string;
  request_id?: string | null;
  cloudinary?: {
    video?: { secure_url?: string; public_id?: string } | null;
    silent?: { secure_url?: string } | null;
  } | null;
};

function campaignsFromManifest(): Section<CampaignFilm[]> {
  const items = (manifest as { items?: ManifestItem[] }).items ?? [];
  const films: CampaignFilm[] = items.map((item) => ({
    slug: item.slug,
    titleAr: item.title_ar,
    section: item.section,
    durationSeconds: item.duration_seconds,
    status: item.status,
    videoUrl: item.cloudinary?.video?.secure_url ?? null,
    silentUrl: item.cloudinary?.silent?.secure_url ?? null,
    publicId: item.cloudinary?.video?.public_id ?? null,
    width: item.width,
    height: item.height,
    requestId: typeof item.request_id === "string" && item.request_id ? item.request_id : null,
  }));
  if (!films.length) return { state: "empty", noteAr: "المانيفست لا يحمل أي فيلم." };
  return { state: "ok", value: films };
}

function readCapture(content: unknown): CaptureLine {
  if (!content || typeof content !== "object" || Array.isArray(content)) return null;
  const record = (content as Record<string, unknown>).sceneCapture;
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  const entry = record as Record<string, unknown>;
  return {
    outcome: typeof entry.outcome === "string" ? entry.outcome : "",
    provider: typeof entry.provider === "string" ? entry.provider : "",
    reason: typeof entry.reason === "string" ? entry.reason : "",
    at: typeof entry.at === "string" ? entry.at : "",
  };
}

export async function loadVideoLibrary(): Promise<VideoLibrary> {
  const [sceneRead, captureRead, episodeRead] = await Promise.all([
    supabaseServerAdminRequest<Array<Record<string, unknown>>>(
      "/rest/v1/video_clip_library?select=id,title,topic,mood,visual_theme,duration_seconds,video_url,created_at" +
        "&origin=eq.generated&status=eq.approved&order=created_at.desc&limit=24",
    ).catch((error: unknown) => ({ error } as const)),
    supabaseServerAdminRequest<Array<{ content: unknown }>>(
      "/rest/v1/video_generation_requests?select=content&order=updated_at.desc&limit=5",
    ).catch(() => [] as Array<{ content: unknown }>),
    supabaseServerAdminRequest<EpisodeRequest[]>(
      "/rest/v1/video_generation_requests?select=id,title,status,created_at,content" +
        "&content->>workflow=in.(" + PROGRAMMES.map((programme) => programme.key).join(",") + ")" +
        "&order=created_at.desc&limit=300",
    ).catch((error: unknown) => ({ error } as const)),
  ]);

  // ---- الحملات ---------------------------------------------------------------------------------
  const campaigns = campaignsFromManifest();

  // ---- الخلفيات المولدة -------------------------------------------------------------------------
  let scenes: Section<GeneratedScene[]>;
  if (!Array.isArray(sceneRead)) {
    scenes = { state: "unreadable", reasonAr: "تعذرت قراءة مكتبة المشاهد." };
  } else if (!sceneRead.length) {
    scenes = { state: "empty", noteAr: "لا مشهد مولّد محفوظ بعد." };
  } else {
    scenes = {
      state: "ok",
      value: sceneRead.map((row) => ({
        id: String(row.id ?? ""),
        title: String(row.title ?? ""),
        topic: typeof row.topic === "string" ? row.topic : null,
        mood: typeof row.mood === "string" ? row.mood : null,
        theme: typeof row.visual_theme === "string" ? row.visual_theme : null,
        durationSeconds: typeof row.duration_seconds === "number" ? row.duration_seconds : null,
        videoUrl: typeof row.video_url === "string" ? row.video_url : null,
        createdAt: String(row.created_at ?? ""),
      })),
    };
  }

  const lastCapture = (Array.isArray(captureRead) ? captureRead : [])
    .map((row) => readCapture(row.content))
    .find((entry): entry is NonNullable<CaptureLine> => entry !== null) ?? null;

  // ---- حلقات البرامج ----------------------------------------------------------------------------
  let programmes: Section<ProgrammeShelf[]>;
  let ungrouped = 0;
  if (!Array.isArray(episodeRead)) {
    programmes = { state: "unreadable", reasonAr: "تعذرت قراءة طلبات الفيديو، فلا يمكن تجميع الحلقات على برامجها." };
  } else {
    const grouped = groupByProgramme(episodeRead);
    ungrouped = grouped.ungrouped;
    const shelves: ProgrammeShelf[] = PROGRAMMES.map((programme) => {
      const latest = grouped.byProgramme[programme.key].reduce<number | null>(
        (highest, episode) =>
          episode.episodeNumber === null ? highest : Math.max(highest ?? 0, episode.episodeNumber),
        null,
      );
      const latestSequence = grouped.byProgramme[programme.key].reduce<number | null>(
        (highest, episode) =>
          episode.factorySequence === null || episode.factorySequence === undefined
            ? highest
            : Math.max(highest ?? 0, episode.factorySequence),
        null,
      );
      return {
        key: programme.key,
        labelAr: programme.labelAr,
        descriptionAr: programme.descriptionAr,
        episodes: grouped.byProgramme[programme.key].slice(0, 3),
        total: grouped.byProgramme[programme.key].length,
        latestEpisodeNumber: latest,
        latestFactorySequence: latestSequence,
        nextKidsRequest: (() => {
          const found = grouped.byProgramme[programme.key].find(
            (episode) => episode.factorySequence === (latestSequence ?? 0) + 1,
          );
          return found && found.factorySequence !== null
            ? { id: found.id, status: found.status, sequence: found.factorySequence }
            : null;
        })(),
        nextEpisodeRequest: (() => {
          const found = grouped.byProgramme[programme.key].find(
            (episode) => episode.episodeNumber === (latest ?? 0) + 1,
          );
          return found && found.episodeNumber !== null
            ? { id: found.id, status: found.status, episodeNumber: found.episodeNumber }
            : null;
        })(),
      };
    });
    programmes = shelves.some((shelf) => shelf.total > 0)
      ? { state: "ok", value: shelves }
      : { state: "empty", noteAr: "لا توجد حلقات مرتبطة ببرنامج بعد." };
  }

  return { campaigns, scenes, lastCapture, programmes, ungrouped };
}
