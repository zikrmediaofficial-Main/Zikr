import { supabaseServerAdminRequest } from '@/lib/supabase/admin-rest';
import { fitTitle, pickTitleHook, resolveSeoTerms } from './video-seo';
import { getServerEnv } from '@/lib/env';
import { getYouTubeUploadRefreshToken } from '@/features/social/services/youtube-oauth-credentials';
import { listYouTubeCaptionTracks, uploadYouTubeCaptionTrack, type CaptionTrackOutcome } from '@/features/social/services/youtube-caption-track';
import { assertCloudinaryVideoUrl } from '@/features/videos/services/video-media-url';
import { invalidateApprovalForReplacedMaster } from '@/features/videos/services/video-publish-approval';
import {
  getFacebookPageCredentials,
  setFacebookReelsNextAllowedAt,
} from '@/features/social/services/facebook-credentials';
import {
  FACEBOOK_REELS_MIN_POST_INTERVAL_MS,
  FACEBOOK_REELS_RATE_LIMIT_COOLDOWN_MS,
  facebookReelsCooldownDeferredError,
  isFacebookReelsRateLimitResponseError,
  resolveFacebookReelsNextAllowedAt,
} from '@/features/social/services/facebook-reels-rate-limit';
import type { VideoGenerationRequest } from '@/lib/types/video';
import { captionSiteLine } from './video-cta';
import { assertNarrationFitsAutoCeiling } from './render-duration';
import { resolveVideoRequestAudience } from './video-audience-visibility';
import { sourceHash, videoContentHash } from '../providers/content-hash';
import { filmContentHash } from '../providers/film-content-hash';
import { recitationDeclarationForWrite } from "./recitation-approval";
import { ServiceError } from "@/lib/types/common";
import { FILM_SHA256_SOURCE_ID, resolveFilmIdentity } from './film-identity';
import { assertNoDuplicateFilm, DuplicateFilmError } from './film-duplicate-guard';
import { CURRENT_VIDEO_RENDERER_VERSION } from './video-template-version';
import { resolveYouTubeUploadPrivacy } from './youtube-upload-privacy';

export type { VideoGenerationRequest };

function getEnv(name: string): string | undefined {
  const value = process.env[name];
  return value?.trim() || undefined;
}


function assertRemoteVideoUrl(videoUrl: string, target: string): string {
  return assertCloudinaryVideoUrl(videoUrl, target);
}

async function getYoutubeAccessToken(): Promise<string> {
  const clientId = getEnv('YOUTUBE_CLIENT_ID');
  const clientSecret = getEnv('YOUTUBE_CLIENT_SECRET');
  const refreshToken = await getYouTubeUploadRefreshToken();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('YouTube OAuth is not configured: YOUTUBE_CLIENT_ID and YOUTUBE_CLIENT_SECRET plus a stored credential with the youtube.upload scope are required. Reconnect YouTube from Admin → Social.');
  }

  try {
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!response.ok) {
      throw new Error(
        `YouTube OAuth token refresh failed (HTTP ${response.status}): ${payload.error_description || payload.error || 'unknown OAuth error'}`,
      );
    }
    if (!payload.access_token) {
      throw new Error('YouTube OAuth token refresh succeeded without an access token');
    }
    return payload.access_token;
  } catch (error) {
    console.error('[video-automation] YouTube token refresh failed:', error);
    throw error instanceof Error ? error : new Error(String(error));
  }
}



function contentObject(request: VideoGenerationRequest): Record<string, unknown> {
  return request.content && typeof request.content === 'object' && !Array.isArray(request.content)
    ? (request.content as Record<string, unknown>)
    : {};
}

function isVerticalVideo(request: VideoGenerationRequest): boolean {
  const content = contentObject(request);
  if (content.videoFormat === 'horizontal') return false;
  const resolution = typeof content.resolution === 'string' ? content.resolution : '';
  return /^(?:\d+x\d+)?$/.test(resolution)
    ? (() => {
        const match = resolution.match(/^(\d+)x(\d+)$/);
        return match ? Number(match[2]) > Number(match[1]) : true;
      })()
    : true;
}

function growthCallToAction() {
  return 'إذا نفعك المقطع، تابع ذِكر واحفظه وشاركه مع من تحب.';
}

function sourceSocialCaption(request: VideoGenerationRequest) {
  const content = contentObject(request);
  const ai = content.ai;
  const caption = ai && typeof ai === 'object' && typeof (ai as Record<string, unknown>).socialCaption === 'string'
    ? String((ai as Record<string, unknown>).socialCaption).trim()
    : '';
  const siteLine = captionSiteLine({ audienceResolution: resolveVideoRequestAudience(request.content), siteUrl: getServerEnv().NEXT_PUBLIC_SITE_URL });
  const baseCaption = [(caption || request.description || '').slice(0, 560), growthCallToAction(), siteLine].filter(Boolean).join('\n\n').slice(0, 800);
  return baseCaption;
}

/**
 * Opt-in overrides for a caller whose row is not a template render.
 *
 * The default is the studio's row: status 'pending', the renderer's template version, and the
 * source and content hashes derived from the text. A handmade film is not that - it is already
 * cut, and a template version or a source hash on it would be read downstream as a measurement
 * nobody made. So each of these is opt-in and every one of them defaults to today's behaviour.
 */
export type VideoGenerationRequestWriteOptions = {
  status?: string;
  videoUrl?: string | null;
  provider?: string | null;
  /**
   * The row's idempotency key. Written only when a caller has one: the column has a partial unique
   * index, so a retry with the same key is a no-op at the database rather than a second row. The
   * scheduled automation writes its own key and keeps writing it itself.
   */
  automationKey?: string | null;
  /**
   * The film's target length in seconds. Omitted by every existing caller, which is why the column is
   * left alone unless a number is passed: the worker falls back to its own target when `duration` is
   * absent, and that fallback is the behaviour that was there before this option existed.
   */
  durationSeconds?: number | null;
  /** False: write the content exactly as given, with no template version and no derived hashes. */
  deriveMeasurements?: boolean;
  /**
   * The request function to write through. Callers that take one as an argument - so their rules
   * can be tested without a database - pass it here instead of the shared admin client.
   */
  request?: <T>(path: string, init?: RequestInit) => Promise<T | null>;
};

/** Create a durable video-generation request for the canonical template worker. */
export async function createVideoGenerationRequest(data: {
  title: string;
  description: string;
  category: string;
  content: string | Record<string, unknown>;
  options?: VideoGenerationRequestWriteOptions;
}): Promise<VideoGenerationRequest | null> {
  try {
    let content: Record<string, unknown> = {};
    if (typeof data.content === 'string') {
      try {
        const parsed = JSON.parse(data.content);
        content = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : { text: data.content };
      } catch {
        content = { text: data.content };
      }
    } else {
      content = { ...data.content };
    }

    // The words, the source and the format are read by resolveFilmIdentity, which the duplicate
    // guard and the backfill also use. One reader, so a guard cannot hash a different film than
    // the writer wrote.
    const identity = resolveFilmIdentity({ category: data.category, content, description: data.description });
    const { category, sourceId, text, format } = identity;
    const sourceUrl = typeof content.sourceUrl === 'string' ? content.sourceUrl : '';
    const templateVersion = typeof content.templateVersion === 'string' && content.templateVersion.trim()
      ? content.templateVersion.trim()
      : CURRENT_VIDEO_RENDERER_VERSION;
    const language = typeof content.language === 'string' ? content.language : 'ar';
    const style = typeof content.templateAssetKey === 'string'
      ? content.templateAssetKey
      : typeof content.style === 'string' ? content.style : '';
    const sourceHashValue = sourceHash({ sourceId, sourceUrl, text });
    const contentHashValue = videoContentHash({
      category,
      sourceId,
      text,
      format,
      templateVersion,
      language,
      style,
    });

    const options = data.options ?? {};
    const deriveMeasurements = options.deriveMeasurements !== false;
    const request = options.request ?? supabaseServerAdminRequest;

    if (deriveMeasurements) {
      content = {
        ...content,
        renderer: typeof content.renderer === 'string' ? content.renderer : 'template',
        // Kids suitability is tracked separately; YouTube distribution remains general.
        publicDistributionAudience: "general",
        templateVersion,
        sourceHash: sourceHashValue,
        contentHash: contentHashValue,
      };
    }

    // The row must be able to state its recitation before it exists, which is what the database's
    // before-insert guard checks. A writer that declares no audio writes hasRecitation: false; a
    // writer that declares audio and no source is refused here, in the writer, rather than by the
    // database with a message that cannot name the caller's own fields.
    const recitation = recitationDeclarationForWrite(content);
    if ("refused" in recitation) {
      throw new ServiceError(recitation.refused, "RECITATION_SOURCE_REQUIRED", 422);
    }
    content = recitation.content;
    // A placed film carries the same two hashes in content and in the columns, because the publish
    // gate reads both and a row whose two halves disagree is refused as surely as one with neither.
    if (!deriveMeasurements && identity.sourceId === FILM_SHA256_SOURCE_ID) {
      content = { ...content, sourceHash: sourceHashValue, contentHash: contentHashValue, templateVersion };
    }

    // A script that cannot render is refused here, in the form that wrote it, with the message the
    // render would have given - not hours later in a failed row. The ceiling itself is unchanged.
    assertNarrationFitsAutoCeiling(text);

    // The film, not the render: same words under a different automation key bind a different
    // template, so content_hash differs and the unique index lets a second copy through.
    const filmHashValue = filmContentHash(identity);
    await assertNoDuplicateFilm(request, filmHashValue, identity);

    const result = await request<VideoGenerationRequest[]>(
      '/rest/v1/video_generation_requests',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({
          title: data.title.trim(),
          description: data.description.trim(),
          category,
          content,
          // Written on every row, render or not: it describes the film, not the render.
          film_hash: filmHashValue,
          // The measurements are written only when this row is a template render. A caller that
          // opts out keeps exactly what it wrote - its status, its video_url, its provider - and
          // no hash or template version is invented for a film no template produced. Every other
          // caller gets them, because deriveMeasurements defaults to true.
          //
          // The exception is a film whose identity IS its own bytes: a handmade film placed through
          // the manual-episode route carries the sha256 a person approved, so the two hashes are
          // measurements of the file rather than of a render, and the publish gate needs them or it
          // refuses the film for having no complete approval fingerprint. The measurement was made;
          // it was only never written here.
          ...(deriveMeasurements || identity.sourceId === FILM_SHA256_SOURCE_ID
            ? {
                source_hash: sourceHashValue,
                content_hash: contentHashValue,
                template_version: templateVersion,
              }
            : {}),
          ...(options.videoUrl ? { video_url: options.videoUrl } : {}),
          ...(options.provider ? { provider: options.provider } : {}),
          ...(options.automationKey ? { automation_key: options.automationKey } : {}),
          ...(Number(options.durationSeconds) > 0 ? { duration: Math.round(Number(options.durationSeconds)) } : {}),
          status: options.status ?? 'pending',
          error_message: null,
          error_details: null,
          updated_at: new Date().toISOString(),
        }),
      },
    );
    return Array.isArray(result) ? result[0] ?? null : result ?? null;
  } catch (error) {
    // A refusal is not a failure to write: it is the answer. Returning null here would turn
    // "this film already exists" into "the queue is broken".
    if (error instanceof DuplicateFilmError) throw error;
    console.error('[video-automation] Failed to create video request:', error);
    return null;
  }
}

export async function getPendingVideoRequests(limit = 100): Promise<VideoGenerationRequest[]> {
  try {
    const rows = await supabaseServerAdminRequest<unknown>(
      `/rest/v1/video_generation_requests?status=eq.pending&order=created_at.asc&limit=${Math.max(1, Math.min(500, limit))}`,
    );
    if (!Array.isArray(rows)) {
      throw new Error("Pending video request query returned an invalid row set.");
    }
    return rows as VideoGenerationRequest[];
  } catch (error) {
    console.error('[video-automation] Failed to fetch pending requests:', error);
    throw error;
  }
}

/** Optimistic queue claim. The database condition prevents duplicate claims. */
export async function claimPendingVideoRequests(limit = 100): Promise<VideoGenerationRequest[]> {
  const pending = await getPendingVideoRequests(limit);
  const claimed: VideoGenerationRequest[] = [];
  for (const request of pending) {
    try {
      const result = await supabaseServerAdminRequest<VideoGenerationRequest[]>(
        `/rest/v1/video_generation_requests?id=eq.${encodeURIComponent(request.id)}&status=eq.pending&updated_at=eq.${encodeURIComponent(request.updated_at)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
          body: JSON.stringify({
            status: 'processing',
            error_message: null,
            error_details: null,
            updated_at: new Date().toISOString(),
          }),
        },
      );
      if (result?.[0]) claimed.push(result[0]);
    } catch (error) {
      console.error(`[video-automation] Failed to claim ${request.id}:`, error);
    }
  }
  return claimed;
}


export async function getAllVideoRequests(limit = 200, offset = 0): Promise<VideoGenerationRequest[]> {
  // Review finding P2: server-side pagination so older video requests stay reachable.
  const safeLimit = Math.max(1, Math.min(500, Number.isFinite(limit) ? Math.floor(limit) : 200));
  const safeOffset = Math.max(0, Number.isFinite(offset) ? Math.floor(offset) : 0);
  try {
    const rows = await supabaseServerAdminRequest<unknown>(
      `/rest/v1/video_generation_requests?order=created_at.desc&limit=${safeLimit}&offset=${safeOffset}`,
    );
    if (!Array.isArray(rows)) {
      throw new Error("Video request inventory query returned an invalid row set.");
    }
    return rows as VideoGenerationRequest[];
  } catch (error) {
    console.error('[video-automation] Failed to fetch video requests:', error);
    throw error;
  }
}

export async function updateVideoRequestStatus(
  videoId: string,
  status: 'pending' | 'processing' | 'completed' | 'failed',
  metadata?: { youtubeId?: string; facebookId?: string; videoUrl?: string },
  expectedStatus?: "failed",
  expectedUpdatedAt?: string,
): Promise<boolean> {
  try {
    const body: Record<string, unknown> = {
      status,
      updated_at: new Date().toISOString(),
    };
    if (metadata?.youtubeId) body.youtube_id = metadata.youtubeId;
    if (metadata?.facebookId) body.facebook_id = metadata.facebookId;
    if (metadata?.videoUrl) body.video_url = metadata.videoUrl;
    let expectedRowUpdatedAt: string | null = null;
    if (status === 'pending') {
      const existingContentRows = await supabaseServerAdminRequest<unknown>(
        '/rest/v1/video_generation_requests?id=eq.' + encodeURIComponent(videoId) + '&select=content,status,updated_at,video_url&limit=1',
      );
      if (!Array.isArray(existingContentRows)) {
        throw new Error("Video retry preflight query returned an invalid row set.");
      }
      const existingRow = existingContentRows[0] as { content: unknown; status: string; updated_at: string; video_url?: string | null } | undefined;
      if (!existingRow || (expectedStatus && existingRow.status !== expectedStatus)) return false;
      if (
        typeof existingRow.updated_at !== "string" ||
        !Number.isFinite(Date.parse(existingRow.updated_at)) ||
        (expectedUpdatedAt && existingRow.updated_at !== expectedUpdatedAt)
      ) return false;
      expectedRowUpdatedAt = existingRow.updated_at;
      const existing = existingRow.content;
      const content = existing && typeof existing === 'object' && !Array.isArray(existing)
        ? existing as Record<string, unknown> : {};
      // An admin retry withdraws the review of the file that is on the row. The row keeps the previous master
      // and the previous review as evidence of what was thrown away - before this it overwrote both, so
      // afterwards nobody could tell which file had been reviewed.
      const invalidated = invalidateApprovalForReplacedMaster({
        content,
        previousVideoUrl: existingRow.video_url ?? null,
        nextVideoUrl: null,
        invalidatedAt: new Date().toISOString(),
      });
      body.content = {
        ...(invalidated ?? content),
        // awaiting_human_review stays the status: the admin list and the delete route filter on it.
        approvalStatus: 'awaiting_human_review',
        approvalReviewedAt: null,
        qualityReview: null,
      };
      body.error_message = null;
      body.error_details = null;
      body.youtube_id = null;
      body.facebook_id = null;
      body.video_url = null;
      body.heygen_video_id = null;
      body.heygen_status = null;
      body.heygen_submitted_at = null;
      body.heygen_last_polled_at = null;
    }
    if (expectedStatus && !expectedRowUpdatedAt) return false;
    const filter = expectedStatus && expectedRowUpdatedAt
      ? `id=eq.${encodeURIComponent(videoId)}&status=eq.${encodeURIComponent(expectedStatus)}&updated_at=eq.${encodeURIComponent(expectedRowUpdatedAt)}`
      : `id=eq.${encodeURIComponent(videoId)}`;
    const updated = await supabaseServerAdminRequest<unknown>(
      `/rest/v1/video_generation_requests?${filter}`,
      { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(body) },
    );
    if (!Array.isArray(updated)) {
      throw new Error("Video request update returned an invalid row set.");
    }
    return updated.length > 0;
  } catch (error) {
    console.error('[video-automation] Failed to update video request:', error);
    throw error;
  }
}

// The word YouTube search matches is the one a viewer types, so the subject leads the
// title and the hook follows it. The previous order put a generic hook first, which
// pushed the searched phrase past the visible cut on the channel page and in search.
const YOUTUBE_CATEGORY_LABELS: Record<string, string> = {
  quran: 'تلاوة وتدبر',
  hadith: 'حديث شريف',
  dua: 'دعاء',
  adhkar: 'أذكار',
  story: 'قصة إسلامية',
};

export function generateYoutubeMetadata(request: VideoGenerationRequest) {
  const isShort = isVerticalVideo(request);
  const content = contentObject(request);
  const sourceLabel = typeof content.sourceLabel === 'string' ? content.sourceLabel : '';
  const qualityNote = 'محتوى تعليمي موثق بإيقاع واضح وترجمة نصية سهلة القراءة.';
  const subject = request.title.replace(/\s+/g, ' ').trim();
  const hook = pickTitleHook(request.category, request.id);
  // A row whose title is already specific and complete can opt out of the hook: with a
  // subject that carries its own separator, appending the hook produced a three-segment
  // title that reads like a search result rather than an episode.
  const hookSuppressed = content.titleHook === false;
  const title = fitTitle(subject ? (hookSuppressed ? subject : `${subject} | ${hook}`) : hook, 100);
  const seo = resolveSeoTerms(request.category, content.audience);
  // YouTube only shows the first three hashtags above the title, so the description
  // carries exactly those and keeps the rest out of the visible row.
  const visibleHashtags = seo.hashtags.slice(0, 3);
  const searchLine = [subject, YOUTUBE_CATEGORY_LABELS[request.category]].filter(Boolean).join(' — ');
  return {
    title,
    description: [searchLine, sourceSocialCaption(request), qualityNote, sourceLabel, isShort ? '#Shorts' : '', visibleHashtags.join(' ')].filter(Boolean).join('\n\n'),
    tags: [...seo.tags, ...(isShort ? ['shorts', 'ريلز'] : [])],
    categoryId: '27',
    isShort,
  };
}

export function generateFacebookMetadata(request: VideoGenerationRequest) {
  const content = contentObject(request);
  const hook = pickTitleHook(request.category, request.id);
  // Same opt-out as YouTube, so one flag on the row means the same thing on both platforms.
  const title = content.titleHook === false ? request.title : `${hook} | ${request.title}`;
  return { title: title.slice(0, 150), description: sourceSocialCaption(request) };
}

export async function generateQuranVideo(
  surahId: number,
  ayahStart: number,
  ayahEnd: number,
  reciterId?: string,
): Promise<VideoGenerationRequest | null> {
  return createVideoGenerationRequest({
    title: `تلاوة سورة رقم ${surahId} - الآيات ${ayahStart}-${ayahEnd}`,
    description: `تلاوة من القرآن الكريم - سورة رقم ${surahId}، من الآية ${ayahStart} إلى الآية ${ayahEnd}`,
    category: 'quran',
    content: {
      renderer: 'template',
      type: 'quran',
      surahId,
      ayahStart,
      ayahEnd,
      reciterId,
    },
  });
}

export async function generateHadithVideo(hadithId: string, bookId: string): Promise<VideoGenerationRequest | null> {
  return createVideoGenerationRequest({
    title: 'حديث شريف',
    description: 'حديث من السنة النبوية الشريفة',
    category: 'hadith',
    content: { renderer: 'template', type: 'hadith', hadithId, bookId },
  });
}

export async function generateStoryVideo(storyId: string): Promise<VideoGenerationRequest | null> {
  return createVideoGenerationRequest({
    title: 'قصة إسلامية',
    description: 'قصة إسلامية مؤثرة',
    category: 'story',
    content: { renderer: 'template', type: 'story', storyId },
  });
}

export async function generateDuaVideo(duaId: string): Promise<VideoGenerationRequest | null> {
  return createVideoGenerationRequest({
    title: 'دعاء مستجاب',
    description: 'دعاء من أدعية القرآن والسنة',
    category: 'dua',
    content: { renderer: 'template', type: 'dua', duaId },
  });
}

export async function generateAdhkarVideo(
  adhkarType: 'morning' | 'evening' | 'prayer',
): Promise<VideoGenerationRequest | null> {
  const titles = { morning: 'أذكار الصباح', evening: 'أذكار المساء', prayer: 'أذكار بعد الصلاة' };
  return createVideoGenerationRequest({
    title: titles[adhkarType],
    description: `مجموعة أذكار ${titles[adhkarType]}`,
    category: 'adhkar',
    content: { renderer: 'template', type: 'adhkar', adhkarType },
  });
}

export type YouTubeThumbnailOutcome =
  | { set: true }
  | { set: false; error: string };

/**
 * Give the upload its own cover instead of the frame YouTube picks for it.
 *
 * A vertical film gets a letterboxed still as its automatic thumbnail: the film inside a 16:9 box
 * with bars down both sides. Every video published before this existed carries that. The cover is
 * already uploaded next to the film, so this is one call with the bytes we have.
 */
export async function setYouTubeThumbnail(
  youtubeId: string,
  thumbnailUrl: string,
  accessToken: string,
): Promise<YouTubeThumbnailOutcome> {
  try {
    const imageResponse = await fetch(thumbnailUrl, { signal: AbortSignal.timeout(30_000) });
    if (!imageResponse.ok) {
      return { set: false, error: `cover download failed (HTTP ${imageResponse.status})` };
    }
    const contentType = imageResponse.headers.get("content-type") ?? "image/jpeg";
    if (!contentType.startsWith("image/")) {
      return { set: false, error: `cover is not an image (${contentType})` };
    }
    const bytes = await imageResponse.arrayBuffer();
    if (bytes.byteLength < 1024 || bytes.byteLength > 2 * 1024 * 1024) {
      return { set: false, error: `cover is ${bytes.byteLength} bytes; YouTube accepts up to 2 MB` };
    }
    const response = await fetch(
      `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(youtubeId)}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": contentType },
        body: bytes,
        signal: AbortSignal.timeout(60_000),
      },
    );
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      return { set: false, error: `thumbnails/set failed (HTTP ${response.status}): ${body.slice(0, 300)}` };
    }
    return { set: true };
  } catch (error) {
    return { set: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Set a cover on a video that is already uploaded, for the backfill. */
export async function setYouTubeThumbnailForVideo(
  youtubeId: string,
  coverUrl: string,
): Promise<YouTubeThumbnailOutcome> {
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(youtubeId)) return { set: false, error: "not a YouTube video id" };
  if (!/^https:\/\//.test(coverUrl)) return { set: false, error: "the cover must be an https URL" };
  try {
    const accessToken = await getYoutubeAccessToken();
    return await setYouTubeThumbnail(youtubeId, coverUrl, accessToken);
  } catch (error) {
    return { set: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Read a video's privacy state back from YouTube, and make it the state that was asked for.
 *
 * `videos.insert` answers with an id whether or not the video ends up public, and a private upload looks
 * exactly like a public one from the row's side. This reads `status.privacyStatus`, sets it when it
 * differs, and reads it again: only a second read that still disagrees throws, so a film that uploaded
 * successfully is never re-uploaded because of this check.
 */
async function ensureYouTubePrivacy(
  videoId: string,
  desired: "public" | "unlisted" | "private",
  accessToken: string,
  flags: { selfDeclaredMadeForKids: boolean },
): Promise<void> {
  const readStatus = async (): Promise<string | null> => {
    const response = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=status&id=${encodeURIComponent(videoId)}`,
      { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(20_000) },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as { items?: Array<{ status?: { privacyStatus?: string } }> };
    return body.items?.[0]?.status?.privacyStatus ?? null;
  };
  const observed = await readStatus();
  if (observed === null || observed === desired) return;
  console.log(
    `::warning::YouTube reported ${videoId} as ${observed} after an upload that asked for ${desired}; setting it and reading it back.`,
  );
  await fetch(`https://www.googleapis.com/youtube/v3/videos?part=status`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: videoId,
      status: { privacyStatus: desired, selfDeclaredMadeForKids: flags.selfDeclaredMadeForKids },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const after = await readStatus();
  if (after !== desired) {
    throw new Error(
      `YouTube video ${videoId} is ${after ?? "unreadable"} and would not become ${desired}; the film is uploaded but not visible on the channel.`,
    );
  }
}

export async function publishToYoutube(
  videoId: string,
  metadata: ReturnType<typeof generateYoutubeMetadata>,
  videoUrl: string,
  options: {
    selfDeclaredMadeForKids?: boolean;
    containsSyntheticMedia?: boolean;
    thumbnailUrl?: string | null;
    privacyStatus?: "public" | "unlisted" | "private";
    /**
     * The caption track, built from the same string the card draws.
     *
     * The pipeline used to upload none, so YouTube's speech recognition wrote the transcript. That made
     * the transcript a measurement of the audio rather than a statement of the content, and on
     * 2026-12-19 a film whose narration was the template's boilerplate had a transcript that said so
     * while the dhikr appeared nowhere. A real track cannot drift from the card, because it is the card.
     */
    captionTrack?: { text: string; sourceLine?: string | null; durationSeconds: number } | null;
    /**
     * The master's bytes, when the caller already read them. The publish path stages one copy for
     * the glyph gate and hands it here, so a publish reads the film once instead of twice from a
     * metered delivery account. Without it the URL is fetched as before.
     */
    videoBytes?: Uint8Array;
  } = {},
): Promise<string | { remoteId: string; thumbnail: YouTubeThumbnailOutcome | null; caption?: CaptionTrackOutcome }> {
  void videoId;
  const accessToken = await getYoutubeAccessToken();
  const source = assertRemoteVideoUrl(videoUrl, 'YouTube');
  const suppliedBytes = options.videoBytes;
  const videoBuffer: ArrayBuffer = suppliedBytes
    ? (suppliedBytes.buffer.slice(suppliedBytes.byteOffset, suppliedBytes.byteOffset + suppliedBytes.byteLength) as ArrayBuffer)
    : await (async () => {
        const videoResponse = await fetch(source, { signal: AbortSignal.timeout(60_000) });
        if (!videoResponse.ok) {
          throw new Error(`Could not download generated video (HTTP ${videoResponse.status})`);
        }
        return videoResponse.arrayBuffer();
      })();
  if (videoBuffer.byteLength < 1024) {
    throw new Error('Generated video download was empty or invalid');
  }

  const initResponse = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'video/mp4',
        'X-Upload-Content-Length': String(videoBuffer.byteLength),
      },
      body: JSON.stringify({
        snippet: {
          title: metadata.title.slice(0, 100),
          description: metadata.description.slice(0, 5000),
          tags: metadata.tags,
          categoryId: metadata.categoryId,
        },
        status: {
          privacyStatus: options.privacyStatus ?? resolveYouTubeUploadPrivacy(process.env.YOUTUBE_UPLOAD_PRIVACY),
          selfDeclaredMadeForKids: options.selfDeclaredMadeForKids === true,
          containsSyntheticMedia: options.containsSyntheticMedia === true,
        },
      }),
      signal: AbortSignal.timeout(30_000),
    },
  );
  const initBody = await initResponse.text();
  if (!initResponse.ok) {
    throw new Error(`YouTube upload initialization failed (HTTP ${initResponse.status}): ${initBody.slice(0, 500)}`);
  }
  const uploadLocation = initResponse.headers.get('location');
  if (!uploadLocation) {
    throw new Error('YouTube upload initialization succeeded without a resumable upload URL');
  }

  const uploadResponse = await fetch(uploadLocation, {
    method: 'PUT',
    headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(videoBuffer.byteLength) },
    body: videoBuffer,
    signal: AbortSignal.timeout(120_000),
  });
  const uploadBody = await uploadResponse.text();
  if (!uploadResponse.ok) {
    throw new Error(`YouTube video upload failed (HTTP ${uploadResponse.status}): ${uploadBody.slice(0, 500)}`);
  }

  let payload: { id?: string };
  try {
    payload = JSON.parse(uploadBody) as { id?: string };
  } catch {
    throw new Error('YouTube video upload returned an invalid JSON response');
  }
  if (!payload.id) {
    throw new Error('YouTube video upload completed without returning a video ID');
  }
  // The upload is recorded as published by its id, and until now nothing read the privacy back: on
  // 2026-12-18 a film uploaded and recorded published was not public on the channel, and the only way
  // anyone found out was that the channel looked empty. So the delivered state is read from the API, and
  // repaired if it is not what was asked for - a check on the artefact, not on the intent.
  const requestedPrivacy = options.privacyStatus ?? resolveYouTubeUploadPrivacy(process.env.YOUTUBE_UPLOAD_PRIVACY);
  await ensureYouTubePrivacy(payload.id, requestedPrivacy, accessToken, {
    selfDeclaredMadeForKids: options.selfDeclaredMadeForKids === true,
  });
  const cover = options.thumbnailUrl?.trim();
  // The film is already uploaded, so a caption that fails must not become a retry: the retry would
  // upload it a second time. The answer is recorded on the receipt instead.
  let caption: (CaptionTrackOutcome & { tracks?: Array<{ id: string; language: string; name: string; kind: string }> }) | null = null;
  if (options.captionTrack && options.captionTrack.text.trim()) {
    const outcome = await uploadYouTubeCaptionTrack(payload.id, accessToken, options.captionTrack);
    caption = outcome;
    if (outcome.set) {
      const listed = await listYouTubeCaptionTracks(payload.id, accessToken);
      if (listed.ok) caption = { ...outcome, tracks: listed.tracks };
      console.log(`::notice::YouTube ${payload.id} carries an uploaded caption track (${outcome.captionId ?? "id not returned"}); the transcript no longer depends on speech recognition.`);
    } else {
      console.log(`::warning::YouTube ${payload.id} uploaded without a caption track: ${outcome.error}`);
    }
  }
  if (!cover) return caption ? { remoteId: payload.id, thumbnail: null, caption } : payload.id;
  // The upload has already happened, so a cover that fails must not turn into a retry: the retry
  // would upload the film a second time. It is reported instead, and the backfill picks it up.
  const thumbnail = await setYouTubeThumbnail(payload.id, cover, accessToken);
  return { remoteId: payload.id, thumbnail, ...(caption ? { caption } : {}) };
}

type FacebookVideoApiResponse = {
  id?: string;
  video_id?: string;
  upload_url?: string;
  post_id?: string;
  success?: boolean;
  message?: string;
  error?: {
    message?: string;
    type?: string;
    code?: number | string;
    error_subcode?: number | string;
    fbtrace_id?: string;
  };
};

async function readFacebookApiResponse(response: Response): Promise<FacebookVideoApiResponse> {
  const body = await response.text().catch(() => "");
  if (!body) return {};
  try {
    return JSON.parse(body) as FacebookVideoApiResponse;
  } catch {
    return { message: body.slice(0, 300) };
  }
}

function facebookApiFailure(stage: string, status: number, payload: FacebookVideoApiResponse): Error {
  const provider = payload.error;
  const message = provider?.message || payload.message;
  const details = [
    provider?.type ? `type=${provider.type}` : "",
    provider?.code !== undefined ? `code=${provider.code}` : "",
    provider?.error_subcode !== undefined ? `subcode=${provider.error_subcode}` : "",
    provider?.fbtrace_id ? `trace=${provider.fbtrace_id}` : "",
  ].filter(Boolean);
  const responseHint = message ? `: ${message}` : " (Meta did not provide an error message)";
  const codes = details.length ? ` [${details.join(", ")}]` : "";
  return new Error(`${stage} failed (HTTP ${status})${responseHint}${codes}`);
}

export type FacebookPublishReceipt = {
  remoteId: string;
  videoId?: string;
};

async function publishToFacebookDetailed(
  videoId: string,
  metadata: ReturnType<typeof generateFacebookMetadata>,
  videoUrl: string,
  pageId: string,
  asReel = false,
): Promise<FacebookPublishReceipt | null> {
  void videoId;
  try {
    const env = getServerEnv();
    const credentials = await getFacebookPageCredentials();
    if (!credentials.isEnabled) {
      throw new Error("Facebook publishing is disabled. Connect the Page from the admin publishing center.");
    }
    const pageAccessToken = credentials.accessToken;
    const actualPageId = credentials.pageId || pageId;
    if (!pageAccessToken || !actualPageId) {
      throw new Error("Facebook Page credentials are incomplete. Reconnect the Page from the admin publishing center.");
    }
    if (asReel && credentials.reelsNextAllowedAt) {
      const cooldownUntil = Date.parse(credentials.reelsNextAllowedAt);
      if (Number.isFinite(cooldownUntil) && cooldownUntil > Date.now()) {
        throw facebookReelsCooldownDeferredError(credentials.reelsNextAllowedAt);
      }
    }
    const source = assertRemoteVideoUrl(videoUrl, 'Facebook');
    const version = env.FACEBOOK_GRAPH_API_VERSION || 'v26.0';

    if (asReel) {
      const startParams = new URLSearchParams({ upload_phase: 'start', access_token: pageAccessToken });
      const startResponse = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(actualPageId)}/video_reels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: startParams,
        signal: AbortSignal.timeout(20_000),
      });
      const startData = await readFacebookApiResponse(startResponse);
      if (!startResponse.ok || !startData.video_id || !startData.upload_url) {
        throw facebookApiFailure("Facebook Reel start", startResponse.status, {
          ...startData,
          message: startData.message || (!startData.video_id || !startData.upload_url
            ? "Meta response omitted video_id or upload_url"
            : undefined),
        });
      }

      const uploadResponse = await fetch(startData.upload_url, {
        method: 'POST',
        headers: { Authorization: `OAuth ${pageAccessToken}`, file_url: source },
        signal: AbortSignal.timeout(120_000),
      });
      const uploadData = await readFacebookApiResponse(uploadResponse);
      if (!uploadResponse.ok || uploadData.success !== true) {
        throw facebookApiFailure("Facebook Reel upload", uploadResponse.status, {
          ...uploadData,
          message: uploadData.message || (uploadData.success !== true
            ? "Meta upload response did not confirm success"
            : undefined),
        });
      }

      const finishParams = new URLSearchParams({ upload_phase: 'finish', video_id: startData.video_id, video_state: 'PUBLISHED', title: metadata.title, description: metadata.description, is_ai_generated: 'true', access_token: pageAccessToken });
      const finishResponse = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(actualPageId)}/video_reels`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: finishParams,
        signal: AbortSignal.timeout(20_000),
      });
      const finishData = await readFacebookApiResponse(finishResponse);
      if (!finishResponse.ok || finishData.success !== true) {
        throw facebookApiFailure("Facebook Reel publish", finishResponse.status, {
          ...finishData,
          message: finishData.message || (finishData.success !== true
            ? "Meta publish response did not confirm success"
            : undefined),
        });
      }
      // Pace Reels to at most one per scheduled publisher run. Meta has already
      // applied a rate restriction, so do not send a burst immediately after recovery.
      try {
        await setFacebookReelsNextAllowedAt(
          new Date(Date.now() + FACEBOOK_REELS_MIN_POST_INTERVAL_MS).toISOString(),
        );
      } catch {
        // Never turn a confirmed remote post into a retry just because pacing metadata failed.
        console.error('[video-automation] Unable to persist the next Facebook Reels publish time.');
      }
      // Preserve both Meta IDs: post_id powers the public Page permalink and
      // deletion API; START video_id is the object required by /video_insights.
      return {
        remoteId: finishData.post_id ?? startData.video_id,
        videoId: startData.video_id,
      };
    }

    const params = new URLSearchParams({ file_url: source, title: metadata.title, description: metadata.description, access_token: pageAccessToken });
    const response = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(actualPageId)}/videos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params,
      signal: AbortSignal.timeout(120_000),
    });
    const data = await readFacebookApiResponse(response);
    if (!response.ok) {
      throw facebookApiFailure("Facebook video publish", response.status, data);
    }
    if (!data.id) {
      throw new Error("Facebook video publish succeeded without returning a video ID.");
    }
    return { remoteId: data.id };
  } catch (error) {
    if (asReel && isFacebookReelsRateLimitResponseError(error)) {
      const rateLimitedUntil = resolveFacebookReelsNextAllowedAt(error)
        ?? new Date(Date.now() + FACEBOOK_REELS_RATE_LIMIT_COOLDOWN_MS).toISOString();
      try {
        await setFacebookReelsNextAllowedAt(rateLimitedUntil);
      } catch {
        // Keep the external provider failure visible even if cooldown persistence fails.
        console.error('[video-automation] Unable to persist the Facebook Reels rate-limit cooldown.');
      }
      const message = error instanceof Error ? error.message : String(error);
      const rateLimitedError = new Error(`${message} [facebook_reels_next_allowed_at=${rateLimitedUntil}]`);
      console.error('[video-automation] Facebook Reels rate-limited:', rateLimitedError.message);
      throw rateLimitedError;
    }
    // Preserve the stage-specific Meta error instead of returning an opaque null.
    console.error(
      '[video-automation] Failed to publish to Facebook:',
      error instanceof Error ? error.message : String(error),
    );
    throw error;
  }
}

export async function publishToFacebook(
  videoId: string,
  metadata: ReturnType<typeof generateFacebookMetadata>,
  videoUrl: string,
  pageId: string,
  asReel = false,
): Promise<string | null> {
  const result = await publishToFacebookDetailed(videoId, metadata, videoUrl, pageId, asReel);
  return result?.remoteId ?? null;
}

export async function publishFacebookReelWithIds(
  queueId: string,
  metadata: ReturnType<typeof generateFacebookMetadata>,
  videoUrl: string,
  pageId: string,
): Promise<FacebookPublishReceipt | null> {
  return publishToFacebookDetailed(queueId, metadata, videoUrl, pageId, true);
}
