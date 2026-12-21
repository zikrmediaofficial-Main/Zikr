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
  /**
   * Requests that carry no workflow key at all, so the shelves cannot attribute them to a programme.
   * Counted separately from zero on a shelf, because a shelf reading 0 and a page that cannot tell
   * used to show the same number - and a zero that means "none" and a zero that means "we cannot
   * tell" are different facts.
   */
  unattributed: number;
  ungrouped: number;
};

/**
 * A row of the shelf query, rebuilt into the shape the grouping rule expects.
 *
 * The fields come back as text because they are extracted from a JSON column; the grouping rule
 * reads numbers, so they are parsed here rather than pretending the payload is still the original
 * blob. Only the six fields the shelf uses exist in the rebuilt object, which is the point: a caller
 * that starts reading something else out of `content` will get undefined and notice.
 */
function episodeRequestFromColumns(row: Record<string, unknown>): EpisodeRequest {
  return {
    id: String(row.id ?? ""),
    title: String(row.title ?? ""),
    status: String(row.status ?? ""),
    created_at: String(row.created_at ?? ""),
    content: {
      workflow: row.workflow ?? null,
      seriesTitle: row.seriesTitle ?? null,
      episodeNumber: row.episodeNumber ?? null,
      week: row.week ?? null,
      seasonNumber: row.seasonNumber ?? null,
      factorySequence: row.factorySequence ?? null,
      // The audit lane's measurement, read here so the shelf can say whether the film still exists.
      masterState: row.masterState ?? null,
      masterCheckedAt: row.masterCheckedAt ?? null,
    },
  };
}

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
  const [sceneRead, captureRead, unattributedRead, episodeRead] = await Promise.all([
    supabaseServerAdminRequest<Array<Record<string, unknown>>>(
      "/rest/v1/video_clip_library?select=id,title,topic,mood,visual_theme,duration_seconds,video_url,created_at" +
        "&origin=eq.generated&status=eq.approved&order=created_at.desc&limit=24",
    ).catch((error: unknown) => ({ error } as const)),
    supabaseServerAdminRequest<Array<{ content: unknown }>>(
      "/rest/v1/video_generation_requests?select=content&order=updated_at.desc&limit=5",
    ).catch(() => [] as Array<{ content: unknown }>),
    // The shelf needs six scalars out of `content`, and it used to ask for the whole column: up to
    // 300 rows carrying every prompt, scene and QA blob, about 7.5KB a row and two megabytes a view
    // to draw a list. PostgREST can return the fields themselves, so the row is what the shelf reads
    // and nothing else. Measured 2026-12-17: the same table through the admin API was 765KB for 101
    // rows and took 1.6s at best, 5.5s at worst; the page that read it took 0.7s on a good pass and
    // 11.8s on a bad one.
    // Requests that carry no workflow key at all - ids only, so the cost is a few bytes a row rather
    // than the whole content column. The cap is deliberate: past a thousand unattributed requests the
    // number is a problem of its own and the page says «أكثر من ١٠٠٠» rather than lying.
    supabaseServerAdminRequest<Array<Record<string, unknown>>>(
      "/rest/v1/video_generation_requests?select=id&content->>workflow=is.null&limit=1000",
    ).catch(() => null),
    supabaseServerAdminRequest<Array<Record<string, unknown>>>(
      "/rest/v1/video_generation_requests" +
        "?select=id,title,status,created_at,workflow:content->>workflow,seriesTitle:content->>seriesTitle" +
        ",episodeNumber:content->>episodeNumber,week:content->>week,seasonNumber:content->>seasonNumber" +
        ",factorySequence:content->>factorySequence" +
        ",masterState:content->>masterState,masterCheckedAt:content->>masterCheckedAt" +
        "&content->>workflow=in.(" + PROGRAMMES.map((programme) => programme.key).join(",") + ")" +
        "&order=created_at.desc&limit=300",
    ).then((rows) => (Array.isArray(rows) ? rows.map(episodeRequestFromColumns) : rows)).catch((error: unknown) => ({ error } as const)),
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
  const unattributed = Array.isArray(unattributedRead) ? unattributedRead.length : -1;
  let programmes: Section<ProgrammeShelf[]>;
  let ungrouped = 0;
  if (!Array.isArray(episodeRead)) {
    programmes = { state: "unreadable", reasonAr: "تعذرت قراءة طلبات الفيديو، فلا يمكن تجميع الحلقات على برامجها." };
  } else {
    const grouped = groupByProgramme(episodeRead);
    ungrouped = grouped.ungrouped;
    const shelves: ProgrammeShelf[] = PROGRAMMES.map((programme) => {
      const episodes = grouped.byProgramme[programme.key] ?? [];
      const latest = episodes.reduce<number | null>(
        (highest, episode) =>
          episode.episodeNumber == null ? highest : Math.max(highest ?? 0, episode.episodeNumber),
        null,
      );
      const latestSequence = episodes.reduce<number | null>(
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
        episodes: episodes.slice(0, 3),
        total: episodes.length,
        latestEpisodeNumber: latest,
        latestFactorySequence: latestSequence,
        nextKidsRequest: (() => {
          const found = episodes.find(
            (episode) => episode.factorySequence === (latestSequence ?? 0) + 1,
          );
          return found && found.factorySequence != null
            ? { id: found.id, status: found.status, sequence: found.factorySequence }
            : null;
        })(),
        nextEpisodeRequest: (() => {
          const found = episodes.find(
            (episode) => episode.episodeNumber === (latest ?? 0) + 1,
          );
          return found && found.episodeNumber != null
            ? { id: found.id, status: found.status, episodeNumber: found.episodeNumber }
            : null;
        })(),
      };
    });
    programmes = shelves.some((shelf) => shelf.total > 0)
      ? { state: "ok", value: shelves }
      : { state: "empty", noteAr: "لا توجد حلقات مرتبطة ببرنامج بعد." };
  }

  return { campaigns, scenes, lastCapture, programmes, ungrouped, unattributed };
}
