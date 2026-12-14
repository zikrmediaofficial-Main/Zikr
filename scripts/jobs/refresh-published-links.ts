/**
 * Rewrites the app link inside already-published video descriptions so it
 * points at the live public host, and drops the repeated link line.
 *
 * Why it exists: every caption published before the fix carried the retired
 * Vercel host, and rows whose source line already named the public URL printed
 * it a second time at the end (owner report 88081601). The caption builder is
 * fixed for new rows; this job repairs the ones already on the platforms.
 *
 * YouTube charges 50 quota units per videos.update, so the run is bounded by a
 * quota budget and stops cleanly when Google reports quotaExceeded. It is
 * idempotent: a repaired row no longer matches the query, so the next run
 * picks up where this one stopped.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { getYouTubeUploadRefreshToken } from "../../src/features/social/services/youtube-oauth-credentials";
import { canonicalPublicOrigin } from "../../src/lib/site";
import { RETIRED_PUBLIC_HOSTS, repairPublishedDescription, rowNeedsReconcile } from "../../src/features/social/services/published-link-repair";

type QueueRow = {
  id: string;
  title: string | null;
  body: string | null;
  metadata: Record<string, unknown> | null;
};

type YouTubeSnippet = {
  title?: string;
  description?: string;
  categoryId?: string;
  tags?: string[];
  defaultLanguage?: string;
  defaultAudioLanguage?: string;
};

type YouTubeVideo = { id: string; snippet?: YouTubeSnippet };

type Summary = {
  dryRun: boolean;
  canonicalOrigin: string;
  rowsScanned: number;
  videosFound: number;
  videosMissing: number;
  alreadyClean: number;
  updated: number;
  failed: number;
  duplicateLinksRemoved: number;
  quotaExceeded: boolean;
  queueRowsUpdated: number;
  rowsPendingReconcile: number;
  failures: Array<{ id: string; reason: string }>;
};

const LIST_BATCH_SIZE = 50;
const UPDATE_QUOTA_UNITS = 50;

// An unset variable has to fall back. `Number("")` is 0, which is finite, so the old guard let
// an unset REFRESH_LINK_LIMIT through as zero and the clamp turned it into a limit of one: every
// run repaired a single row however many were waiting.
function boundedNumber(name: string, fallback: number, min: number, max: number) {
  const raw = (process.env[name] ?? "").trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function remoteYouTubeId(row: QueueRow): string | null {
  const results = row.metadata?.platformResults;
  if (!results || typeof results !== "object") return null;
  const youtube = (results as Record<string, unknown>).youtube;
  if (!youtube || typeof youtube !== "object") return null;
  const remoteId = (youtube as Record<string, unknown>).remoteId;
  return typeof remoteId === "string" && remoteId.trim() ? remoteId.trim() : null;
}

async function youtubeAccessToken(): Promise<string> {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  const refreshToken = (await getYouTubeUploadRefreshToken())?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Refreshing published descriptions needs YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET and a stored YouTube refresh token.");
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  const payload = await response.json().catch(() => ({})) as { access_token?: string; error?: string };
  if (!response.ok || !payload.access_token) {
    throw new Error("Google refused the stored YouTube refresh token (HTTP " + response.status + (payload.error ? ", " + payload.error : "") + "); reauthorize the channel before retrying.");
  }
  return payload.access_token;
}

function quotaExceeded(body: unknown): boolean {
  const text = JSON.stringify(body ?? {});
  return text.includes("quotaExceeded") || text.includes("dailyLimitExceeded");
}

async function listVideos(accessToken: string, ids: string[]): Promise<YouTubeVideo[]> {
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("id", ids.join(","));
  url.searchParams.set("maxResults", String(LIST_BATCH_SIZE));
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + accessToken },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const payload = await response.json().catch(() => ({})) as { items?: YouTubeVideo[]; error?: unknown };
  if (!response.ok) {
    throw new Error("YouTube videos.list failed (HTTP " + response.status + "): " + JSON.stringify(payload.error ?? {}).slice(0, 300));
  }
  return Array.isArray(payload.items) ? payload.items : [];
}

async function updateDescription(accessToken: string, video: YouTubeVideo, description: string) {
  const snippet = video.snippet ?? {};
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet");
  const response = await fetch(url, {
    method: "PUT",
    headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: video.id,
      snippet: {
        title: snippet.title,
        description,
        categoryId: snippet.categoryId,
        ...(Array.isArray(snippet.tags) && snippet.tags.length > 0 ? { tags: snippet.tags } : {}),
        ...(snippet.defaultLanguage ? { defaultLanguage: snippet.defaultLanguage } : {}),
        ...(snippet.defaultAudioLanguage ? { defaultAudioLanguage: snippet.defaultAudioLanguage } : {}),
      },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  const payload = await response.json().catch(() => ({})) as { error?: unknown };
  return { ok: response.ok, status: response.status, payload };
}

function describeUpdateFailure(status: number, payload: unknown): string {
  const error = (payload as { error?: { message?: string; errors?: Array<{ reason?: string; message?: string }> } } | undefined)?.error;
  const reason = error?.errors?.[0]?.reason ?? "";
  const message = error?.errors?.[0]?.message ?? error?.message ?? "";
  const detail = [reason, message].filter(Boolean).join(": ").slice(0, 200);
  return "HTTP " + status + (detail ? " " + detail : "");
}

async function main(): Promise<Summary> {
  const canonicalOrigin = canonicalPublicOrigin();
  const dryRun = (process.env.REFRESH_LINK_DRY_RUN ?? "").trim().toLowerCase() === "true";
  const quotaBudget = boundedNumber("REFRESH_LINK_QUOTA_UNITS", 9500, UPDATE_QUOTA_UNITS, 10000);
  const maxUpdates = Math.floor(quotaBudget / UPDATE_QUOTA_UNITS);
  const limit = boundedNumber("REFRESH_LINK_LIMIT", maxUpdates, 1, 200);

  const summary: Summary = {
    dryRun,
    canonicalOrigin,
    rowsScanned: 0,
    videosFound: 0,
    videosMissing: 0,
    alreadyClean: 0,
    updated: 0,
    failed: 0,
    duplicateLinksRemoved: 0,
    quotaExceeded: false,
    queueRowsUpdated: 0,
    rowsPendingReconcile: 0,
    failures: [],
  };

  const retiredFilter = RETIRED_PUBLIC_HOSTS[0];
  const rows = await supabaseServerAdminRequest<QueueRow[]>(
    "/rest/v1/social_publish_queue?status=eq.published&target_platforms=cs.%7Byoutube%7D"
    + "&body=like.*" + encodeURIComponent(retiredFilter) + "*"
    + "&select=id,title,body,metadata&order=scheduled_at.asc&limit=" + limit,
  );
  summary.rowsScanned = rows.length;
  if (rows.length === 0) {
    console.log("[refresh-published-links] Nothing to repair.", JSON.stringify(summary));
    return summary;
  }

  const rowByVideoId = new Map<string, QueueRow>();
  for (const row of rows) {
    const videoId = remoteYouTubeId(row);
    if (videoId) rowByVideoId.set(videoId, row);
  }

  const accessToken = await youtubeAccessToken();
  const ids = [...rowByVideoId.keys()];

  for (let offset = 0; offset < ids.length; offset += LIST_BATCH_SIZE) {
    const batch = ids.slice(offset, offset + LIST_BATCH_SIZE);
    const videos = await listVideos(accessToken, batch);
    summary.videosFound += videos.length;
    summary.videosMissing += batch.length - videos.length;
    for (const video of videos) {
      const row = rowByVideoId.get(video.id);
      const repair = repairPublishedDescription({
        description: video.snippet?.description ?? row?.body ?? "",
        canonicalOrigin,
      });
      if (!repair.changed) {
        summary.alreadyClean += 1;
        // The video is already correct, but the row is the caption source and
        // this row still matches the retired-host filter. Reconciling it costs
        // no YouTube quota, and leaving it stale is what let a repaired video be
        // republished with the old caption.
        if (row && rowNeedsReconcile(row.body, video.snippet?.description ?? "")) {
          if (dryRun) {
            summary.rowsPendingReconcile += 1;
            console.log("[refresh-published-links] dry run would reconcile row", row.id, video.id);
            continue;
          }
          await supabaseServerAdminRequest(
            "/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id),
            { method: "PATCH", body: JSON.stringify({ body: video.snippet?.description ?? "" }) },
          );
          summary.queueRowsUpdated += 1;
        }
        continue;
      }
      if (dryRun) {
        summary.updated += 1;
        summary.duplicateLinksRemoved += repair.duplicateLinksRemoved;
        console.log("[refresh-published-links] dry run would repair", video.id, JSON.stringify({
          hostReplacements: repair.hostReplacements,
          duplicateLinksRemoved: repair.duplicateLinksRemoved,
        }));
        continue;
      }
      const result = await updateDescription(accessToken, video, repair.description);
      if (!result.ok) {
        if (quotaExceeded(result.payload)) {
          summary.quotaExceeded = true;
          break;
        }
        summary.failed += 1;
        summary.failures.push({ id: video.id, reason: describeUpdateFailure(result.status, result.payload) });
        continue;
      }
      summary.updated += 1;
      summary.duplicateLinksRemoved += repair.duplicateLinksRemoved;
      if (row) {
        await supabaseServerAdminRequest(
          "/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(row.id),
          { method: "PATCH", body: JSON.stringify({ body: repair.description }) },
        );
        summary.queueRowsUpdated += 1;
      }
    }
    if (summary.quotaExceeded) break;
  }

  console.log("[refresh-published-links]", JSON.stringify(summary));
  if (summary.quotaExceeded) {
    console.log("[refresh-published-links] YouTube quota for the day is spent; remaining rows stay matched for the next run.");
  }
  return summary;
}

main().catch((error) => {
  console.error("[refresh-published-links] Failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
