import "server-only";

import { isWorkerRuntime, readVideoRowsFromMirrorTable } from "@/lib/content-read-cache-d1";
import { ServiceError } from "@/lib/types/common";

import { isSupabaseConfigured, supabaseServerContentRequest } from "@/lib/supabase/server";

import type { VideoCategory, Video } from "@/features/videos/types/videos";
import { defaultOgImage } from "@/lib/site";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { resolveKidsVideoSocialPublicationForDetail } from "@/features/social/services/kids-video-social-detail";
import { resolveVideoMediaUrl, resolveVideoThumbnail, resolveVideoYoutubeId } from "./video-media-contract";
import { isGeneralAudienceVideoMetadata, isSiteHiddenVideoMetadata } from "./video-audience-visibility";
import { isSiteProducedFilm, listingUnavailable, siteProducedWindow } from "./video-listing-availability";
import { isKidsVideoGenerationRequestContent } from "@/features/kids/services/kids-video-request-visibility";
import {
  buildVideoApprovalSnapshotHashForRequest,
  isAutomatedKidsVideoApprovalRecorded,
  resolveKidsVideoQaStatusForApproval,
  type VideoPublishRequestSnapshot,
} from "./video-publish-approval";

function isPubliclyRenderableVideo(row: Record<string, unknown>): boolean {
  return Boolean(resolveVideoMediaUrl(row));
}

/**
 * The one question both public reads ask: may this row be listed and rendered?
 *
 * The list and the detail read used to ask different questions of the same table. The list filtered
 * published and siteHidden; the detail also applied the audience check and the media check. A row that was
 * published without media therefore appeared in /videos and answered 404 at its own URL, and the two reads
 * could never be reconciled because neither was wrong on its own terms.
 *
 * Seven rows were in that state on 20 December: adhkar-after-prayer, adhkar-morning-evidence,
 * general-digital-worship, general-verify-before-sharing, quran-reflection-al-asr, story-musa-courage and
 * story-yusuf-patience - published, every media field null, no youtube_id. The list offered them and the
 * detail refused them. This predicate is the fix at the predicate: a slug that cannot render cannot be
 * listed, and the detail page reaches the same answer by calling the same function.
 *
 * Do not add a filter beside it. A second condition in either read is how the two drifted apart.
 */
export function isPubliclyServedVideo(row: Record<string, unknown>): boolean {
  if (row.published !== true) return false;
  if (isSiteHiddenVideoMetadata(row.metadata)) return false;
  if (!isGeneralAudienceVideoMetadata(row.metadata)) return false;
  return isPubliclyRenderableVideo(row);
}

// Videos
export async function getVideoCategories(): Promise<VideoCategory[]> {
  // No fallback categories: the six that used to sit here were a second dataset - faith, quran,
  // sunnah, ethics, history, family - while public.video_categories holds ten entirely different
  // slugs. A reader who got them saw a taxonomy the owner never published. An unconfigured build
  // and a failed read now both answer with nothing, and the page says so.
  if (!isSupabaseConfigured()) return [];
  const rows = await supabaseServerContentRequest<Array<Record<string, unknown>>>(
    "/rest/v1/video_categories?select=id,name_ar,name_en,slug,icon&published=eq.true&slug=neq.kids-stories&order=name_ar.asc", { timeoutMs: 5_000, retries: 0 }
  ).catch(error => {
    console.error("[content] Failed to fetch video categories:", error);
    return [];
  });

  if (rows.length === 0) return [];

  return rows.map(r => ({
    id: r.id as string,
    nameAr: r.name_ar as string,
    nameEn: r.name_en as string,
    slug: r.slug as string,
    icon: r.icon as string | undefined,
  }));
}

/**
 * Cache policy for the public video library. The /videos hub opts in so the route can
 * be revalidated instead of rendered per visitor; every other caller keeps the
 * uncached default, including /api/home-videos and the admin surfaces.
 */
// No revalidate at all, for the same reason the settings and article reads have
// none: a fetch-level revalidate sets the route's revalidate, and an ISR route is
// generated on demand instead of being pre-populated at build, so /videos could
// never reach the asset layer. The REST helper's option type does not carry `next`
// tags, so this entry is simply cached until the next deploy, and a publish is a
// deploy.
const PUBLIC_VIDEO_CACHE = { cache: "force-cache" } as const;

/**
 * A listing, plus the one thing a bare array cannot say: whether a failed read is why it is short.
 *
 * The two used to be the same value. The catch below returned [], and /videos then told the reader
 * "0 videos published" - a content claim made on the strength of a failed request. Measured on
 * 2026-12-19 against a build with a dead Supabase host: the page said 0 and "no original videos
 * have been published yet", while production served 59 videos on the same path. The hadith detail
 * path already separates "not published" from "database not answering" with databaseLookupFailed;
 * this is the same distinction, named rather than guessed at the render site.
 */
export type VideoListing = { videos: Video[]; unavailable: boolean };

type VideoReadStatus = { failed: boolean };

async function readVideos(
  categoryId: string | undefined,
  safeLimit: number,
  options: { cacheable?: boolean } | undefined,
  status: VideoReadStatus,
): Promise<Video[]> {
  // No fallback list. The sixteen films in src/features/videos/data/fallback.ts were a second
  // dataset: their slugs are published nowhere, and serving them meant a reader saw a catalogue the
  // owner never made while the real films were missing from it. Unconfigured means empty, and the
  // listing says the catalogue could not be read.
  if (!isSupabaseConfigured()) return [];
  // Start with general-audience rows. Kids-directed stories are added only
  // through the separate strict source-fingerprint and automated-QA path below,
  // so approved stories can be public without weakening the Kids review gate.
  let query =
    "/rest/v1/videos?select=id,title,slug,description,youtube_id,thumbnail_url,duration,views,published,category_id,metadata,created_at&published=eq.true&or=(metadata->>audience.is.null,metadata->>audience.eq.general)&order=created_at.desc";

  if (categoryId && categoryId !== "all") {
    query += `&category_id=eq.${encodeURIComponent(categoryId)}`;
  }

  query += `&limit=${Math.min(100, safeLimit * 2)}`;

  let rows = await supabaseServerContentRequest<Array<Record<string, unknown>>>(
    query,
    options?.cacheable ? PUBLIC_VIDEO_CACHE : undefined
  ).catch(error => {
    console.error("[content] Failed to fetch videos:", error);
    status.failed = true;
    return [] as Array<Record<string, unknown>>;
  });

  // The database did not answer. The table mirror holds the last body that did, and a listing is
  // exactly what it can still serve: the same rows, filtered by the same rules below.
  if (status.failed) {
    const mirrored = await mirrorVideoRows();
    if (mirrored && mirrored.length) {
      console.warn(`[videos] listing served from the D1 table mirror: ${mirrored.length} rows, the database did not answer`);
      rows = mirrored;
    }
  }

  const renderableRows = rows.filter(isPubliclyServedVideo);
  const generalVideos: Video[] = renderableRows.map(r => ({
    id: r.id as string,
    title: r.title as string,
    slug: r.slug as string,
    description: r.description as string | undefined,
    youtubeId: resolveVideoYoutubeId(r) ?? undefined,
    thumbnailUrl: resolveVideoThumbnail(r, defaultOgImage),
    duration: (r.duration as number) || undefined,
    views: (r.views as number) || 0,
    published: r.published as boolean,
    categoryId: r.category_id as string | undefined,
    metadata: r.metadata as Record<string, unknown> | undefined,
    createdAt: r.created_at as string,
  }));

  // Reuse the Kids feed's strict request-fingerprint + automated-QA validation.
  // A story that passes it is cross-listed in the public video library as well;
  // it is not hidden from general visitors or confined to /kids.
  const kidsVideos = await getKidsGeneratedVideos(safeLimit, options).catch((error) => {
    console.warn("[content] Could not cross-list Kids-suitable videos in the public library:", error);
    return [] as Video[];
  });
  const combined = new Map<string, Video>();
  for (const video of [...generalVideos, ...kidsVideos]) {
    if (categoryId && categoryId !== "all" && video.categoryId !== categoryId) continue;
    combined.set(video.id, video);
  }

  const publicVideos = [...combined.values()]
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
    .slice(0, safeLimit);
  return publicVideos;
}

export async function getVideos(
  categoryId?: string,
  limit = 20,
  options?: { cacheable?: boolean }
): Promise<Video[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  return readVideos(categoryId, safeLimit, options, { failed: false });
}

/**
 * The public listing, saying whether the database answered.
 *
 * When it did not, the list is what the D1 table mirror still holds rather than a stub: a stub is a
 * claim about what the site has, the mirror is the last body the database gave. The page says
 * "unavailable" in words a reader can act on only when the mirror has nothing either.
 */
async function readPublicVideos(
  limit: number,
  options?: { cacheable?: boolean },
): Promise<{ videos: Video[]; failed: boolean }> {
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  const status: VideoReadStatus = { failed: false };
  const videos = await readVideos(undefined, safeLimit, options, status);
  return { videos, failed: status.failed };
}

export async function getPublicVideoListing(
  limit = 24,
  options?: { cacheable?: boolean },
): Promise<VideoListing> {
  const read = await readPublicVideos(limit, options);
  // The rows survive a failed first read: readVideos fills them from the D1 table mirror, and the
  // listing says "unavailable" only when there is nothing to show (see listingUnavailable).
  return { videos: read.videos, unavailable: listingUnavailable(read, read.videos) };
}

export async function getInternalGeneratedVideosListing(
  limit = 24,
  options?: { cacheable?: boolean },
): Promise<VideoListing> {
  // The read is widened and the window applied after the filter, so a row the hub will never show
  // cannot take a slot from a film that belongs in the list: on 23 December a single clay-lane row
  // inside the 60-row window left the hub rendering 59 films while 104 were available.
  const read = await readPublicVideos(Math.min(100, Math.max(limit, limit * 2)), options);
  // The flag is computed on the rows the hub will actually show, not on the rows the read
  // returned: a mirror body whose rows are all filtered out by isSiteProducedFilm would
  // otherwise answer "not unavailable" with an empty list, which is the empty-catalogue sentence
  // the card was supposed to replace.
  const videos = siteProducedWindow(read.videos, limit);
  return { videos, unavailable: listingUnavailable(read, videos) };
}

/**
 * Every slug the public detail route is allowed to render, from the same read the route itself
 * uses - published, general audience, and not hidden by metadata.siteHidden.
 *
 * This exists so /videos/[slug] can declare generateStaticParams. Without it the route is purely
 * dynamic, and on a dynamic route inside a segment with a loading.tsx the shell is flushed with a
 * 200 before generateMetadata resolves: measured on 20 December, a slug that does not exist at all
 * answered 200 while /hadith/bukhari/999999 answered 404. Prerendering the slugs that exist is what
 * makes an unknown one take Next's own 404 path.
 */
export async function getPublishedVideoSlugs(): Promise<{ slug: string }[]> {
  if (!isSupabaseConfigured()) return [];
  const rows = await supabaseServerContentRequest<Array<Record<string, unknown>>>(
    `/rest/v1/videos?select=slug,published,youtube_id,video_url,thumbnail_url,metadata&published=eq.true&or=(metadata->>audience.is.null,metadata->>audience.eq.general)&order=created_at.desc`,
    { timeoutMs: 8000, retries: 1, cache: "no-store" },
  ).catch(error => {
    console.error("[content] Failed to list published video slugs:", error);
    return [];
  });
  return rows
    .filter((row) => typeof row.slug === "string" && row.slug.trim())
    // The list asks the same question the detail page asks, from the same predicate. It used to ask a
    // narrower one - published and siteHidden only - so a row published without media was listed by /videos
    // and refused by /videos/<slug>. Seven rows were in exactly that state on 20 December: listed, and a 404
    // to every reader and crawler that followed the link.
    .filter(isPubliclyServedVideo)
    .map((row) => ({ slug: (row.slug as string).trim() }));
}


/**
 * The last good body of the videos table, or null when the mirror has none.
 *
 * The read cache is keyed on the full path including the query, so a hub listing and a by-slug
 * detail read are different keys and neither can answer the other. On 2026-12-22 the gateway
 * answered 402 to every read, the hub's body was the only copy left, and every film's detail page
 * told a visitor the film does not exist. The table mirror is that copy, addressable by table.
 */

/** A videos row as the app knows a film. One shape, whether it came from the database or the mirror. */
/**
 * The film's own English title, when the row carries one.
 *
 * It lives in the row's metadata (`titleEn`), not in a column: public.videos holds one title and
 * it is Arabic. Nothing is derived or translated here. A row without the key has no English
 * title, and `scripts/checks/videos-without-english-title.mjs` names it so it can be backfilled
 * instead of being papered over with a section label.
 */
function readVideoEnglishTitle(metadata: unknown): string | undefined {
  const record = asRecord(metadata);
  const value = record.titleEn;
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function mapVideoRow(r: Record<string, unknown>): Video {
  return {
    id: r.id as string,
    title: r.title as string,
    titleEn: readVideoEnglishTitle(r.metadata),
    slug: r.slug as string,
    description: r.description as string | undefined,
    youtubeId: resolveVideoYoutubeId(r) ?? undefined,
    thumbnailUrl: resolveVideoThumbnail(r, defaultOgImage),
    duration: (r.duration as number) || undefined,
    views: (r.views as number) || 0,
    published: r.published as boolean,
    categoryId: r.category_id as string | undefined,
    metadata: r.metadata as Record<string, unknown> | undefined,
    createdAt: r.created_at as string,
  };
}

/**
 * The listing fallback: the D1 copy of the table, newest first.
 *
 * It used to parse a cached REST body keyed by the bare table path. That key is written only when a live
 * read succeeds, and none has succeeded since the writer landed, so the fallback answered nothing while the
 * rows sat in D1. Both fallbacks now read the same table, which is the one truth this file needed: the
 * listing asks it for a page, the detail asks it for a slug.
 */
async function mirrorVideoRows(limit = 100): Promise<Array<Record<string, unknown>> | null> {
  return readVideoRowsFromMirrorTable(await workerEnvForMirror(), { limit }).catch(() => null);
}

/** The detail fallback: one indexed row by slug, not a parse of somebody else's listing body. */
type MirrorAnswer = { answered: true; row: Record<string, unknown> | null } | { answered: false };

/**
 * The detail fallback: one indexed row by slug, not a parse of somebody else's listing body.
 *
 * The answer is deliberately not `row | null`. "The mirror answered and there is no such film" and "the
 * mirror could not answer" are the two facts this file exists to keep apart, and a bare null collapses them -
 * which it did on 22 December: an impossible slug rendered the unavailable card at 200 instead of 404ing,
 * because an empty result and a failed read were the same value. `answered` says which happened; `row` says
 * whether the film is there.
 */
async function mirrorVideoRowBySlug(slug: string): Promise<MirrorAnswer> {
  const rows = await readVideoRowsFromMirrorTable(await workerEnvForMirror(), { slug, limit: 1 }).catch(() => null);
  if (rows === null) return { answered: false };
  return { answered: true, row: rows[0] ?? null };
}

async function workerEnvForMirror(): Promise<Record<string, unknown> | null> {
  // Only in the Worker: getCloudflareContext outside it starts a local workerd instance with its
  // own SQLite state, which is what made a build collide with itself on 2026-12-13.
  if (!isWorkerRuntime()) return null;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return env as unknown as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function getVideoBySlug(slug: string): Promise<Video | null> {
  const safeSlug = encodeURIComponent(slug?.trim() ?? '');
  if (!safeSlug) return null;
  if (!isSupabaseConfigured()) return null;

  let readFailed = false;
  const rows = await supabaseServerContentRequest<Array<Record<string, unknown>>>(
    `/rest/v1/videos?select=*&slug=eq.${safeSlug}&published=eq.true&or=(metadata->>audience.is.null,metadata->>audience.eq.general)&limit=1`,
    { timeoutMs: 5000, retries: 1, cache: "no-store" },
  ).catch(error => {
    console.error("[content] Failed to fetch video by slug:", error);
    readFailed = true;
    return [] as Array<Record<string, unknown>>;
  });

  // A FAILED READ IS NOT A MISSING FILM.
  //
  // Until 2026-12-22 both arrived here as an empty array, and the page answered 404 for an outage -
  // so every published film on the site was 404 for a visitor while the gateway answered 402. The
  // mirror holds the last good body of the table; a row in it is the film, and its absence there
  // is the only thing that means "no such film" while the database is closed.
  if (readFailed) {
    const mirrored = await mirrorVideoRowBySlug(slug);
    if (mirrored.answered) {
      // The mirror answered. No row means no such film, which is the same 404 a live read gives for a slug
      // that is not there - not the unavailable card, which is only for a read that could not be made.
      if (mirrored.row === null) return null;
      const row = mirrored.row;
      if (!isPubliclyServedVideo(row)) return null;
      console.warn(`[videos] served /videos/${slug} from the D1 videos table mirror: the database did not answer`);
      return mapVideoRow(row);
    }
    throw new ServiceError(
      "This film could not be loaded right now. Please try again shortly.",
      "VIDEO_UNAVAILABLE",
      503,
    );
  }

  if (rows.length && isSiteHiddenVideoMetadata(rows[0].metadata)) return null;

  if (!rows.length) {
    const kidsSuitableVideo = await getKidsGeneratedVideoBySlug(slug).catch((error) => {
      console.warn("[content] Could not load a Kids-suitable video through the public detail route:", error);
      return null;
    });
    return kidsSuitableVideo;
  }
  // The same predicate the list asks (isPubliclyServedVideo): a slug that cannot render cannot be
  // listed, and a listed slug must render. The row exists but carries nothing playable, so it is
  // refused here too - answering with a hand-written film of the same slug would be a different
  // video under the same address.
  if (!isPubliclyServedVideo(rows[0])) return null;
  const r = rows[0];

  return {
    ...mapVideoRow(r),
    createdAt: r.created_at as string,
  };
}


function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

type KidsVideoApprovalRequest = VideoPublishRequestSnapshot & { id: string };

function isValidVideoRequestId(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function hasPassedKidsVideoQa(metadata: Record<string, unknown>): boolean {
  const qa = asRecord(metadata.automatedVideoQa);
  return metadata.audience === "kids" &&
    metadata.kidsVideoQaStatus === "passed" &&
    qa.status === "passed";
}

function hasCurrentAutomatedKidsVideoApproval(
  metadata: Record<string, unknown>,
  request: KidsVideoApprovalRequest,
): boolean {
  const requestContent = asRecord(request.content);
  const snapshotHash = buildVideoApprovalSnapshotHashForRequest(request);
  if (!snapshotHash || !isKidsVideoGenerationRequestContent(requestContent)) return false;
  if (!isAutomatedKidsVideoApprovalRecorded(requestContent, snapshotHash) ||
      !isAutomatedKidsVideoApprovalRecorded(metadata, snapshotHash)) return false;
  if (
    metadata.videoGenerationRequestId !== request.id ||
    metadata.approvalSnapshotHash !== snapshotHash ||
    metadata.approvalReviewerId !== requestContent.approvalReviewerId ||
    metadata.approvalReviewedAt !== requestContent.approvalReviewedAt
  ) return false;
  return resolveKidsVideoQaStatusForApproval({
    requestContent,
    catalogMetadata: metadata,
    requestId: request.id,
    videoUrl: request.video_url ?? "",
    sourceHash: request.source_hash,
    contentHash: request.content_hash,
    templateVersion: request.template_version,
  }) === "passed";
}

async function loadApprovedKidsVideoRequests(
  requestIds: string[],
  options?: { cacheable?: boolean },
): Promise<Map<string, KidsVideoApprovalRequest>> {
  const uniqueIds = [...new Set(requestIds.filter(isValidVideoRequestId))];
  if (uniqueIds.length === 0) return new Map();
  const filter = uniqueIds.map(encodeURIComponent).join(",");
  const requests = await supabaseServerAdminRequest<KidsVideoApprovalRequest[]>(
    "/rest/v1/video_generation_requests?id=in.(" + filter + ")&status=eq.completed&select=id,status,category,video_url,source_hash,content_hash,template_version,content",
    { timeoutMs: 5000, retries: 0, ...(options?.cacheable ? PUBLIC_VIDEO_CACHE : { cache: "no-store" }) },
  );
  if (!Array.isArray(requests)) {
    throw new Error("Kids video approval request query returned an invalid row set.");
  }
  const approved = new Map<string, KidsVideoApprovalRequest>();
  for (const request of requests) {
    const content = asRecord(request.content);
    const snapshotHash = buildVideoApprovalSnapshotHashForRequest(request);
    if (!snapshotHash ||
        !isKidsVideoGenerationRequestContent(content) ||
        !isAutomatedKidsVideoApprovalRecorded(content, snapshotHash)) continue;
    approved.set(request.id, request);
  }
  return approved;
}

export async function getKidsGeneratedVideos(limit = 60, options?: { cacheable?: boolean }): Promise<Video[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured; Kids generated videos are unavailable.");
  }

  const rows = await supabaseServerContentRequest<Array<Record<string, unknown>>>(
    "/rest/v1/videos?select=id,title,slug,description,youtube_id,thumbnail_url,duration,views,published,category_id,metadata,created_at&published=eq.true&metadata->>audience=eq.kids&metadata->>generator=eq.zikr_internal_video_factory&metadata->>kidsVideoQaStatus=eq.passed&metadata->automatedVideoQa->>status=eq.passed&metadata->>approvalStatus=eq.approved&metadata->>approvalReviewerId=not.is.null&metadata->>approvalReviewedAt=not.is.null&metadata->>approvalSnapshotHash=not.is.null&metadata->qualityReview->>mode=eq.automated&order=created_at.desc&limit=" + safeLimit,
    options?.cacheable ? PUBLIC_VIDEO_CACHE : { cache: "no-store" },
  );
  if (!Array.isArray(rows)) {
    throw new Error("Kids generated video query returned an invalid row set.");
  }

  const requestIds = rows.map((row) => asRecord(row.metadata).videoGenerationRequestId)
    .filter((value): value is string => isValidVideoRequestId(value));
  const approvedRequests = await loadApprovedKidsVideoRequests(requestIds, options);

  return rows
    .filter((row) => {
      const metadata = asRecord(row.metadata);
      const requestId = metadata.videoGenerationRequestId;
      const request = typeof requestId === "string" ? approvedRequests.get(requestId) : undefined;
      return hasPassedKidsVideoQa(metadata) &&
        metadata.generator === "zikr_internal_video_factory" &&
        Boolean(request && hasCurrentAutomatedKidsVideoApproval(metadata, request)) &&
        isPubliclyRenderableVideo(row);
    })
    .slice(0, safeLimit)
    .map((row) => ({
      id: row.id as string,
      title: row.title as string,
      slug: row.slug as string,
      description: row.description as string | undefined,
      youtubeId: resolveVideoYoutubeId(row) ?? undefined,
      thumbnailUrl: resolveVideoThumbnail(row, defaultOgImage),
      duration: (row.duration as number) || undefined,
      views: (row.views as number) || 0,
      published: row.published as boolean,
      categoryId: row.category_id as string | undefined,
      metadata: row.metadata as Record<string, unknown> | undefined,
      createdAt: row.created_at as string,
    }));
}

export async function getKidsGeneratedVideoBySlug(slug: string): Promise<Video | null> {
  const safeSlug = encodeURIComponent(slug?.trim() ?? "");
  if (!safeSlug) return null;
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured; Kids generated video details are unavailable.");
  }
  const rows = await supabaseServerContentRequest<Array<Record<string, unknown>>>(
    "/rest/v1/videos?select=id,title,slug,description,youtube_id,thumbnail_url,duration,views,published,category_id,metadata,created_at&slug=eq." +
      safeSlug + "&published=eq.true&metadata->>audience=eq.kids&metadata->>generator=eq.zikr_internal_video_factory&metadata->>kidsVideoQaStatus=eq.passed&metadata->automatedVideoQa->>status=eq.passed&metadata->>approvalStatus=eq.approved&metadata->>approvalReviewerId=not.is.null&metadata->>approvalReviewedAt=not.is.null&metadata->>approvalSnapshotHash=not.is.null&metadata->qualityReview->>mode=eq.automated&limit=1",
    { timeoutMs: 5000, retries: 0, cache: "no-store" },
  );
  if (!Array.isArray(rows)) {
    throw new Error("Kids generated video detail query returned an invalid row set.");
  }
  const row = rows[0];
  const metadata = row?.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
    ? row.metadata as Record<string, unknown>
    : {};
  if (!row || !hasPassedKidsVideoQa(metadata) ||
      metadata.generator !== "zikr_internal_video_factory" ||
      !isPubliclyRenderableVideo(row) ||
      !isValidVideoRequestId(metadata.videoGenerationRequestId)) return null;
  const approvedRequests = await loadApprovedKidsVideoRequests([metadata.videoGenerationRequestId]);
  const approvalRequest = approvedRequests.get(metadata.videoGenerationRequestId);
  if (!approvalRequest || !hasCurrentAutomatedKidsVideoApproval(metadata, approvalRequest)) return null;
  const socialPublicationResolution = await resolveKidsVideoSocialPublicationForDetail(
    metadata.videoGenerationRequestId,
    metadata.socialPublication,
    <T>(path: string) =>
      supabaseServerAdminRequest<T>(path, { timeoutMs: 5000, retries: 0, cache: "no-store" }),
  );
  if (socialPublicationResolution.status === "unavailable") {
    console.warn("[content] Kids video social publication state is unavailable:", socialPublicationResolution.reason);
  }
  return {
    id: row.id as string,
    title: row.title as string,
    slug: row.slug as string,
    description: row.description as string | undefined,
    youtubeId: resolveVideoYoutubeId(row) ?? undefined,
    thumbnailUrl: resolveVideoThumbnail(row, defaultOgImage),
    duration: (row.duration as number) || undefined,
    views: (row.views as number) || 0,
    published: row.published as boolean,
    categoryId: row.category_id as string | undefined,
    metadata: { ...metadata, socialPublication: socialPublicationResolution.publication, socialPublicationReadStatus: socialPublicationResolution.status, socialPublicationCaption: socialPublicationResolution.caption },
    createdAt: row.created_at as string,
  };
}

/**
 * The films this site produced, up to `limit`.
 *
 * This is the shape the hub had until 23 December: getVideos caps its list first and the filter runs
 * afterwards, so a row that is not a film spends one of the caller's slots and the result comes back
 * short - exactly the hole that made the hub render 59 films where it asked for 60. It reads a wider
 * window and applies the limit after the filter.
 */
export async function getInternalGeneratedVideos(limit = 24, options?: { cacheable?: boolean }): Promise<Video[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.trunc(limit)));
  const rows = await getVideos(undefined, Math.min(100, safeLimit * 2), options);
  const films = rows.filter(isSiteProducedFilm);
  return films.slice(0, safeLimit);
}
