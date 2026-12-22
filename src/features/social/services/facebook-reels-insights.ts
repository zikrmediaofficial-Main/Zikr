import { getServerEnv } from "@/lib/env";
import { readStoredFacebookCredential } from "@/features/social/services/facebook-credentials";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { requireSocialQueueRows } from "@/features/social/services/social-queue-selection";
import { resolveSocialPublishCutoff } from "@/features/social/services/facebook-queue-recovery-policy";
import {
  buildSocialInsightsQueueCursorFilter,
  readSocialInsightsScanCursor,
  writeSocialInsightsScanCursor,
  type SocialInsightsScanCursor,
} from "@/features/social/services/social-insights-scan-cursor";

type QueueRow = {
  id: string;
  title: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

type GraphInsight = {
  name?: string;
  period?: string;
  values?: Array<{ value?: unknown }>;
};

type GraphInsightsResponse = {
  data?: GraphInsight[];
  error?: {
    message?: string;
    code?: number;
    error_subcode?: number;
    type?: string;
  };
};

export class FacebookReelsInsightsApiError extends Error {
  readonly code: number | null;
  readonly subcode: number | null;
  readonly type: string | null;
  constructor(input: { message: string; code?: number; subcode?: number; type?: string }) {
    super(input.message);
    this.name = "FacebookReelsInsightsApiError";
    this.code = Number.isInteger(input.code) ? input.code! : null;
    this.subcode = Number.isInteger(input.subcode) ? input.subcode! : null;
    this.type = typeof input.type === "string" ? input.type.slice(0, 80) : null;
  }
}

export type FacebookReelsInsightFailureReason = { code: string; message: string; count: number };

/** One read that succeeded, with the play count it returned: the proof a green run owes. */
export type FacebookReelsInsightsSample = { videoId: string; plays: number | null };

export type FacebookReelsInsightsSyncResult = {
  configured: boolean;
  reason?: "not_connected" | "permission_missing" | "connection_unavailable";
  candidates: number;
  fetched: number;
  updated: number;
  failed: number;
  /** The most common causes behind `failed`, biggest first, at most three. */
  failureReasons?: FacebookReelsInsightFailureReason[];
  /**
   * Successful reads whose metrics carried at least one positive number. "No failures" and
   * "no reads" printed the same summary for a month; this is the count that tells them apart.
   */
  readWithValues?: number;
  /** Up to three successful reads with their play count, so a run can show what it read. */
  samples?: FacebookReelsInsightsSample[];
};

export const FACEBOOK_REELS_INSIGHT_METRICS = [
  "fb_reels_total_plays",
  "blue_reels_play_count",
  "fb_reels_replay_count",
  "post_video_avg_time_watched",
  "post_video_view_time",
  "post_video_followers",
  "post_video_social_actions",
] as const;

const REFRESH_INTERVAL_MS = 6 * 60 * 60 * 1000;
const MAX_BATCH = 25;
const GRAPH_TIMEOUT_MS = 15_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function facebookReelId(metadata: Record<string, unknown> | null): string | null {
  const results = metadata?.platformResults;
  if (!isRecord(results)) return null;
  const reel = results.facebook_reels;
  if (!isRecord(reel) || reel.ok !== true) return null;

  // New queue rows persist a numeric videoId for /video_insights. Older rows
  // only retain the FINISH post_id (pageId_postId), which must reach the Page
  // posts resolver after Graph reports that post insights are unsupported.
  const videoId = typeof reel.videoId === "string" ? reel.videoId.trim() : "";
  if (/^[0-9]{8,20}$/.test(videoId)) return videoId;

  const remoteId = typeof reel.remoteId === "string" ? reel.remoteId.trim() : "";
  return /^(?:[0-9]{8,20}|[0-9]{8,20}_[0-9]{8,20})$/.test(remoteId)
    ? remoteId
    : null;
}

/**
 * True when the id facebookReelId() returns is the Page post id a Reel was published
 * under, not a video id. Only rows that stored a real video id can be read directly.
 */
export function facebookReelIdIsPostId(metadata: Record<string, unknown> | null): boolean {
  const results = metadata?.platformResults;
  if (!isRecord(results)) return false;
  const reel = results.facebook_reels;
  if (!isRecord(reel) || reel.ok !== true) return false;
  const videoId = typeof reel.videoId === "string" ? reel.videoId.trim() : "";
  return !/^[0-9]{8,20}$/.test(videoId);
}

export function shouldRefreshFacebookReelsInsights(
  metadata: Record<string, unknown> | null,
  now: number,
): boolean {
  const platformInsights = metadata?.platformInsights;
  if (!isRecord(platformInsights) || !isRecord(platformInsights.facebookReels)) return true;
  const capturedAt = platformInsights.facebookReels.capturedAt;
  if (typeof capturedAt !== "string") return true;
  const timestamp = Date.parse(capturedAt);
  return !Number.isFinite(timestamp) || now - timestamp >= REFRESH_INTERVAL_MS;
}

/**
 * Maps a Page post id to the video id of the Reel published under it, from a Page
 * Reels edge payload. A Reel is a video object: `/{page-id}/posts` does not carry
 * it, but `/{page-id}/video_reels` returns the video `id` next to its `post_id`.
 */
export function resolveFacebookReelVideoIdFromReelsPayload(
  payload: unknown,
  postId: string,
): string | null {
  if (!isRecord(payload) || !Array.isArray(payload.data)) return null;
  const normalize = (value: string) => value.trim().split("_").pop() ?? value.trim();
  const target = normalize(postId);
  for (const row of payload.data) {
    if (!isRecord(row) || typeof row.id !== "string") continue;
    const videoId = row.id.trim();
    if (!/^[0-9]{8,}$/.test(videoId)) continue;
    const rowPostId = typeof row.post_id === "string" ? normalize(row.post_id) : "";
    if (rowPostId !== "" && rowPostId === target) return videoId;
    if (normalize(videoId) === target) return videoId;
  }
  return null;
}

let pageReelVideoIndexCache: {
  pageId: string;
  promise: Promise<Map<string, string>>;
} | null = null;

// Reels are video objects, not feed posts, so the Page posts edge does not list them and a
// post id cannot be resolved from it. The Page Reels edge does list them, with the video id
// and the post id on the same row. 100 per page and 10 pages reaches back about a hundred
// days of publishing, well past the insights window the sync reads.
const REEL_INDEX_PAGE_SIZE = 100;
const REEL_INDEX_MAX_PAGES = 10;

async function loadFacebookPageReelVideoIndex(
  pageId: string,
  pageAccessToken: string,
): Promise<Map<string, string>> {
  const version = getServerEnv().FACEBOOK_GRAPH_API_VERSION?.trim() || "v26.0";
  const index = new Map<string, string>();
  let after: string | null = null;

  for (let page = 0; page < REEL_INDEX_MAX_PAGES; page += 1) {
    const url = new URL(
      "https://graph.facebook.com/" + version + "/" + encodeURIComponent(pageId) + "/video_reels",
    );
    url.searchParams.set("fields", "id,post_id,created_time");
    url.searchParams.set("limit", String(REEL_INDEX_PAGE_SIZE));
    url.searchParams.set("access_token", pageAccessToken);
    if (after) url.searchParams.set("after", after);
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || (isRecord(payload) && payload.error)) {
      const error = isRecord(payload) && isRecord(payload.error) ? payload.error : {};
      const providerMessage = typeof error.message === "string"
        ? error.message
            .replaceAll(pageAccessToken, "[redacted]")
            .replace(/\b\d{8,}\b/g, "[id]")
            .replace(/https?:\/\/\S+/gi, "[url]")
            .slice(0, 220)
        : "No provider message returned.";
      throw new FacebookReelsInsightsApiError({
        message: "Meta could not list Page Reels to resolve Reel video IDs (HTTP " + response.status + "): " + providerMessage,
        code: typeof error.code === "number" ? error.code : undefined,
        subcode: typeof error.error_subcode === "number" ? error.error_subcode : undefined,
        type: typeof error.type === "string" ? error.type : undefined,
      });
    }
    if (isRecord(payload) && Array.isArray(payload.data)) {
      for (const row of payload.data) {
        if (!isRecord(row) || typeof row.id !== "string") continue;
        const videoId = row.id.trim();
        if (!/^[0-9]{8,}$/.test(videoId)) continue;
        index.set(videoId, videoId);
        const postId = typeof row.post_id === "string" ? row.post_id.trim() : "";
        if (!postId) continue;
        index.set(postId, videoId);
        index.set(postId.split("_").pop() ?? postId, videoId);
      }
    }
    const paging = isRecord(payload) && isRecord(payload.paging) ? payload.paging : {};
    const cursors = isRecord(paging.cursors) ? paging.cursors : {};
    after = typeof cursors.after === "string" ? cursors.after : null;
    if (!after) break;
  }
  return index;
}

async function getFacebookPageReelVideoIndex(
  pageId: string,
  pageAccessToken: string,
): Promise<Map<string, string>> {
  if (!pageReelVideoIndexCache || pageReelVideoIndexCache.pageId !== pageId) {
    pageReelVideoIndexCache = {
      pageId,
      promise: loadFacebookPageReelVideoIndex(pageId, pageAccessToken),
    };
  }
  const cache = pageReelVideoIndexCache;
  try {
    return await cache.promise;
  } catch (error) {
    pageReelVideoIndexCache = null;
    throw error;
  }
}

async function resolveFacebookReelVideoId(
  reelId: string,
  pageId: string,
  pageAccessToken: string,
): Promise<{ videoId: string | null; reason: "not-in-page-reel-window" | null }> {
  const index = await getFacebookPageReelVideoIndex(pageId, pageAccessToken);
  const key = reelId.trim();
  const normalized = key.split("_").pop() ?? key;
  const videoId = index.get(key) ?? index.get(normalized) ?? null;
  if (!videoId) return { videoId: null, reason: "not-in-page-reel-window" as const };
  return { videoId, reason: null };
}

function safeMetricValue(value: unknown): number | Record<string, number> | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (!isRecord(value)) return null;
  const entries = Object.entries(value).filter(
    (entry): entry is [string, number] =>
      typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] >= 0,
  );
  return entries.length ? Object.fromEntries(entries) : null;
}

export function parseFacebookReelsInsights(data: GraphInsight[]): Record<string, number | Record<string, number>> {
  const allowed = new Set<string>(FACEBOOK_REELS_INSIGHT_METRICS);
  const result: Record<string, number | Record<string, number>> = {};
  for (const metric of data) {
    if (!metric.name || !allowed.has(metric.name)) continue;
    const value = safeMetricValue(metric.values?.[0]?.value);
    if (value !== null) result[metric.name] = value;
  }
  return result;
}

const REEL_PLAY_METRICS = ["fb_reels_total_plays", "blue_reels_play_count"] as const;

/** The play count a read returned, or null when the provider sent none of the play metrics. */
export function facebookReelPlays(metrics: Record<string, number | Record<string, number>>): number | null {
  for (const name of REEL_PLAY_METRICS) {
    const value = metrics[name];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return null;
}

/** True when a read returned any positive number, which is what "real numbers" means here. */
export function facebookReelMetricsCarryValues(
  metrics: Record<string, number | Record<string, number>>,
): boolean {
  return Object.values(metrics).some((value) => typeof value === "number" && Number.isFinite(value) && value > 0);
}

async function fetchReelInsights(videoId: string, pageAccessToken: string): Promise<Record<string, number | Record<string, number>>> {
  const version = getServerEnv().FACEBOOK_GRAPH_API_VERSION?.trim() || "v26.0";
  const url = new URL(
    "https://graph.facebook.com/" + version + "/" + encodeURIComponent(videoId) + "/video_insights",
  );
  url.searchParams.set("metric", FACEBOOK_REELS_INSIGHT_METRICS.join(","));
  url.searchParams.set("period", "lifetime");
  url.searchParams.set("access_token", pageAccessToken);

  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
  });
  const payload = (await response.json().catch(() => ({}))) as GraphInsightsResponse;
  if (!response.ok || payload.error) {
    // Meta's message is useful for API migrations. Redact credentials and numeric
    // object IDs before surfacing a short diagnostic to worker logs.
    const providerMessage = typeof payload.error?.message === "string"
      ? payload.error.message
          .replaceAll(pageAccessToken, "[redacted]")
          .replace(/\b\d{8,}\b/g, "[id]")
          .replace(/https?:\/\/\S+/gi, "[url]")
          .slice(0, 220)
      : "No provider message returned.";
    throw new FacebookReelsInsightsApiError({
      message: "Meta Facebook Reels insights request failed (HTTP " + response.status + "): " + providerMessage,
      code: payload.error?.code,
      subcode: payload.error?.error_subcode,
      type: payload.error?.type,
    });
  }
  return parseFacebookReelsInsights(Array.isArray(payload.data) ? payload.data : []);
}

/**
 * Reads lifetime statistics for ZIKR's own published Facebook Page Reels.
 * It never republishes content, and it will not call Meta until the connected
 * Page token explicitly includes read_insights and pages_read_engagement.
 */
type ExistingFacebookInsightRow = { queue_id: string; captured_at: string };

async function getFacebookReelCandidates(limit: number): Promise<{
  candidates: Array<{ queueId: string; videoId: string; fromPostId: boolean }>;
  nextCursor: SocialInsightsScanCursor | null;
}> {
  const candidates: Array<{ queueId: string; videoId: string; fromPostId: boolean }> = [];
  const now = Date.now();
  const pageSize = 250;
  const maxRows = 5_000;
  const publishAfter = resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER);
  const startCursor = await readSocialInsightsScanCursor("facebook_reels");
  let queryCursor = startCursor;
  let nextCursor = startCursor;
  let wrapped = false;
  let scannedRows = 0;

  while (scannedRows < maxRows && candidates.length < limit) {
    const cursorFilter = buildSocialInsightsQueueCursorFilter(queryCursor);
    const rows = await supabaseServerAdminRequest<QueueRow[]>(
      "/rest/v1/social_publish_queue?content_type=like.*_video&created_at=gte." +
        encodeURIComponent(publishAfter) +
        "&select=id,title,metadata,created_at&order=created_at.asc,id.asc&limit=" +
        pageSize + cursorFilter,
    );
    const batch = requireSocialQueueRows<QueueRow>(rows, "Facebook Reels queue candidate query");
    if (batch.length === 0) {
      if (startCursor && !wrapped) {
        queryCursor = null;
        wrapped = true;
        continue;
      }
      break;
    }
    for (const row of batch) {
      if (
        !row ||
        typeof row.id !== "string" ||
        !row.id.trim() ||
        typeof row.created_at !== "string" ||
        !Number.isFinite(Date.parse(row.created_at))
      ) {
        throw new Error("Facebook Reels queue candidate page contains an invalid cursor row.");
      }
    }

    const withVideoIds = batch.flatMap((row) => {
      const videoId = facebookReelId(row.metadata);
      return videoId ? [{ row, videoId }] : [];
    });
    const existing = withVideoIds.length > 0
      ? await supabaseServerAdminRequest<ExistingFacebookInsightRow[]>(
          "/rest/v1/social_post_insights?platform=eq.facebook_reels&queue_id=in.(" +
            withVideoIds.map((item) => item.row.id).join(",") +
            ")&select=queue_id,captured_at",
        )
      : [];
    const validatedExisting = requireSocialQueueRows<ExistingFacebookInsightRow>(
      existing,
      "Facebook Reels insight freshness query",
    );
    const capturedAtByQueueId = new Map(
      validatedExisting.map((row) => [row.queue_id, row.captured_at]),
    );
    const videoIdByQueueId = new Map(
      withVideoIds.map((item) => [item.row.id, item.videoId]),
    );

    for (const row of batch) {
      const rowCursor = { createdAt: row.created_at, id: row.id };
      if (
        wrapped &&
        startCursor &&
        rowCursor.createdAt === startCursor.createdAt &&
        rowCursor.id === startCursor.id
      ) {
        return { candidates, nextCursor };
      }
      scannedRows += 1;
      nextCursor = rowCursor;
      const videoId = videoIdByQueueId.get(row.id);
      if (!videoId) continue;
      const capturedAt = capturedAtByQueueId.get(row.id);
      const timestamp = capturedAt ? Date.parse(capturedAt) : Number.NaN;
      if (Number.isFinite(timestamp) && now - timestamp < REFRESH_INTERVAL_MS) continue;
      candidates.push({ queueId: row.id, videoId, fromPostId: facebookReelIdIsPostId(row.metadata) });
      if (candidates.length >= limit || scannedRows >= maxRows) {
        return { candidates, nextCursor };
      }
    }

    if (batch.length < pageSize) {
      if (startCursor && !wrapped) {
        queryCursor = null;
        wrapped = true;
        continue;
      }
      break;
    }
    const last = batch[batch.length - 1];
    queryCursor = { createdAt: last.created_at, id: last.id };
  }

  return { candidates, nextCursor };
}

/**
 * Reads lifetime statistics for ZIKR's own published Facebook Page Reels.
 * It never republishes content and stores metrics outside social_publish_queue.
 * Meta is called only when the OAuth-managed Page token explicitly includes
 * read_insights and pages_read_engagement.
 */
export async function syncFacebookReelsInsights(limit = MAX_BATCH): Promise<FacebookReelsInsightsSyncResult> {
  const credential = await readStoredFacebookCredential();
  if (!credential?.page_id || !credential.page_access_token) {
    return { configured: false, reason: "not_connected", candidates: 0, fetched: 0, updated: 0, failed: 0 };
  }
  const expiry = credential.expires_at ? Date.parse(credential.expires_at) : Number.NaN;
  if (
    credential.connection_status !== "connected" ||
    (credential.expires_at && Number.isFinite(expiry) && expiry <= Date.now())
  ) {
    return { configured: false, reason: "connection_unavailable", candidates: 0, fetched: 0, updated: 0, failed: 0 };
  }
  const permissions = new Set(credential.granted_permissions ?? []);
  if (!permissions.has("read_insights") || !permissions.has("pages_read_engagement")) {
    return { configured: false, reason: "permission_missing", candidates: 0, fetched: 0, updated: 0, failed: 0 };
  }

  const boundedLimit = Math.max(1, Math.min(100, Math.floor(limit) || 1));
  const scan = await getFacebookReelCandidates(boundedLimit);
  const { candidates, nextCursor } = scan;
  if (!candidates.length) {
    await writeSocialInsightsScanCursor("facebook_reels", nextCursor);
    return { configured: true, candidates: 0, fetched: 0, updated: 0, failed: 0 };
  }

  // The Page Reels edge is the only source for a post id -> video id mapping, and Meta's
  // reference marks it unreadable even though the live API serves it. If it stops answering,
  // every row that needs it fails on its own inside an otherwise ordinary run: that is exactly
  // how this broke the first time, twenty-four quiet failures with one repeated cause. So the
  // edge is checked once, before any row is read, and it fails the run by name with a count.
  const rowsNeedingVideoIds = candidates.filter((candidate) => candidate.fromPostId).length;
  if (rowsNeedingVideoIds > 0) {
    let reelIndex: Map<string, string>;
    try {
      reelIndex = await getFacebookPageReelVideoIndex(credential.page_id, credential.page_access_token);
    } catch (error) {
      const providerMessage = error instanceof Error ? error.message : "Unknown Page Reels edge error";
      throw new FacebookReelsInsightsApiError({
        message: "The Page Reels edge did not answer, so " + rowsNeedingVideoIds + " Facebook Reel rows could not be resolved to a video id. " + providerMessage,
        code: error instanceof FacebookReelsInsightsApiError ? error.code ?? undefined : undefined,
        type: "ZikrPageReelsEdgeUnavailable",
      });
    }
    if (reelIndex.size === 0) {
      throw new FacebookReelsInsightsApiError({
        message: "The Page Reels edge returned no reels for page " + credential.page_id + ", so " + rowsNeedingVideoIds + " Facebook Reel rows could not be resolved to a video id.",
        type: "ZikrPageReelsEdgeEmpty",
      });
    }
  }

  let fetched = 0;
  let updated = 0;
  let failed = 0;
  let readWithValues = 0;
  const samples: FacebookReelsInsightsSample[] = [];
  // Why each item failed, counted by cause. The run fails on any provider failure, and a
  // failure that says only "details are in the log" makes every reader open a log to learn
  // the same one thing seventeen times. The cause is the part that gets fixed.
  const failureReasons = new Map<string, { code: string; message: string; count: number }>();

  for (let index = 0; index < candidates.length; index += 4) {
    const group = candidates.slice(index, index + 4);
    const results = await Promise.all(group.map(async (candidate) => {
      try {
        let videoId = candidate.videoId;
        // A queue row published before the Reels publisher stored a video id only carries
        // the Page post id. /video_insights on a post id is the deprecated singular statuses
        // read, so the video id is resolved from the Page Reels edge before insights are asked
        // for, instead of spending a rejected request to discover it.
        if (candidate.fromPostId) {
          const resolution = await resolveFacebookReelVideoId(
            candidate.videoId,
            credential.page_id,
            credential.page_access_token,
          );
          if (!resolution.videoId) {
            console.error(
              "[social-worker] Facebook Reel post could not be resolved to a video id:",
              resolution.reason ?? "resolver-returned-nothing",
              "post=" + candidate.videoId,
            );
            throw new Error(
              "Facebook Reel post " + candidate.videoId + " has no video id in the Page Reels index; insights were not read.",
            );
          }
          videoId = resolution.videoId;
        }
        let metrics: Record<string, number | Record<string, number>>;
        try {
          metrics = await fetchReelInsights(videoId, credential.page_access_token);
        } catch (error) {
          const providerError = error instanceof FacebookReelsInsightsApiError ? error : null;
          const isPostIdMismatch = providerError?.code === 12 ||
            /singular statuses API is deprecated/i.test(providerError?.message ?? "");
          if (!isPostIdMismatch || candidate.fromPostId) throw error;
          const resolution = await resolveFacebookReelVideoId(
            candidate.videoId,
            credential.page_id,
            credential.page_access_token,
          );
          if (!resolution.videoId || resolution.videoId === candidate.videoId) {
            console.error(
              "[social-worker] Facebook Reel post could not be resolved to a video id:",
              resolution.reason ?? "resolver-returned-the-same-id",
              "post=" + candidate.videoId,
            );
            throw error;
          }
          videoId = resolution.videoId;
          metrics = await fetchReelInsights(videoId, credential.page_access_token);
        }
        return { candidate: { ...candidate, videoId }, metrics, error: false };
      } catch (error) {
        const providerError = error instanceof FacebookReelsInsightsApiError ? error : null;
        console.error(
          "[social-worker] Facebook Reels insights unavailable:",
          error instanceof Error ? error.message : "Unknown Meta insights error",
          providerError?.code ? "code=" + providerError.code : "",
          providerError?.subcode ? "subcode=" + providerError.subcode : "",
          providerError?.type ? "type=" + providerError.type : "",
        );
        const code = providerError?.code !== undefined ? String(providerError.code) : "unknown";
        const message = (error instanceof Error ? error.message : "Unknown Meta insights error").slice(0, 160);
        const key = code + "|" + message;
        const tally = failureReasons.get(key) ?? { code, message, count: 0 };
        tally.count += 1;
        failureReasons.set(key, tally);
        return { candidate, metrics: {}, error: true };
      }
    }));

    const capturedAt = new Date().toISOString();
    const upserts = results.flatMap((result) => {
      if (result.error) {
        failed += 1;
        return [];
      }
      fetched += 1;
      return [{
        queue_id: result.candidate.queueId,
        platform: "facebook_reels",
        video_id: result.candidate.videoId,
        metrics: result.metrics,
        captured_at: capturedAt,
        source: "meta-graph-api",
        scope: "page-video-insights",
        period: "lifetime",
        status: Object.keys(result.metrics).length ? "available" : "no-metrics-returned",
        updated_at: capturedAt,
      }];
    });

    if (upserts.length > 0) {
      await supabaseServerAdminRequest(
        "/rest/v1/social_post_insights?on_conflict=queue_id,platform",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Prefer: "resolution=merge-duplicates,return=minimal",
          },
          body: JSON.stringify(upserts),
        },
      );
      updated += upserts.length;
    }

    // The read is recorded twice: as a count of reads that came back with a real number, and
    // as up to three of those reads with the number itself. A run that reports neither can
    // only be trusted on its failures, and the month this broke was the month it read nothing.
    for (const result of results) {
      if (result.error) continue;
      if (facebookReelMetricsCarryValues(result.metrics)) readWithValues += 1;
      if (samples.length < 3) {
        samples.push({ videoId: result.candidate.videoId, plays: facebookReelPlays(result.metrics) });
      }
    }
  }

  await writeSocialInsightsScanCursor("facebook_reels", nextCursor);
  return {
    configured: true,
    candidates: candidates.length,
    fetched,
    updated,
    failed,
    // The three most common causes, biggest first: enough to say what broke without
    // turning the summary into a log.
    failureReasons: [...failureReasons.values()].sort((a, b) => b.count - a.count).slice(0, 3),
    readWithValues,
    samples,
  };
}

export type FacebookPageAudienceSnapshot = {
  status: "connected" | "not_connected" | "permission_missing" | "unavailable";
  pageName: string | null;
  followers: number | null;
  likes: number | null;
  capturedAt: string | null;
};

/** Read-only Page audience totals. No posts are created or modified. */
export async function getFacebookPageAudienceSnapshot(): Promise<FacebookPageAudienceSnapshot> {
  const credential = await readStoredFacebookCredential();
  if (!credential?.page_id || !credential.page_access_token || credential.connection_status !== "connected") {
    return { status: "not_connected", pageName: null, followers: null, likes: null, capturedAt: null };
  }
  const permissions = new Set(credential.granted_permissions ?? []);
  if (!permissions.has("pages_read_engagement")) {
    return { status: "permission_missing", pageName: credential.page_name, followers: null, likes: null, capturedAt: null };
  }
  try {
    const version = getServerEnv().FACEBOOK_GRAPH_API_VERSION?.trim() || "v26.0";
    const url = new URL("https://graph.facebook.com/" + version + "/" + encodeURIComponent(credential.page_id));
    url.searchParams.set("fields", "name,followers_count,fan_count");
    url.searchParams.set("access_token", credential.page_access_token);
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12_000) });
    const payload = await response.json().catch(() => ({})) as { name?: string; followers_count?: number; fan_count?: number; error?: unknown };
    if (!response.ok || payload.error) return { status: response.status === 403 ? "permission_missing" : "unavailable", pageName: credential.page_name, followers: null, likes: null, capturedAt: null };
    const valid = (value: unknown): number | null => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
    return { status: "connected", pageName: payload.name ?? credential.page_name, followers: valid(payload.followers_count), likes: valid(payload.fan_count), capturedAt: new Date().toISOString() };
  } catch {
    return { status: "unavailable", pageName: credential.page_name, followers: null, likes: null, capturedAt: null };
  }
}

/** The audience snapshot to render when reading it threw. */
export function unavailableFacebookPageAudienceSnapshot(): FacebookPageAudienceSnapshot {
  return { status: "unavailable", pageName: null, followers: null, likes: null, capturedAt: null };
}
