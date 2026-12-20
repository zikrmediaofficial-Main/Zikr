/**
 * Repairs the retired app link in every video on the channel, not only the ones a
 * queue row still points at.
 *
 * Why it exists: refresh-published-links.ts works row-first. It repairs a video
 * because a published queue row names it, which is the right shape while the row
 * is the caption source. But the channel holds far more videos than the queue
 * holds rows — on 13 December 2026 it was 1,172 videos against 278 with a row —
 * so 859 videos still linked a host that no longer serves the app after every
 * row-linked one was clean. This pass starts from the channel.
 *
 * Three rules it keeps:
 *  - most-watched first, so a pass that stops early has fixed the videos a
 *    visitor is most likely to land on;
 *  - uploads first: it reserves 1,600 units for every YouTube upload that can
 *    still spend quota before the current quota day ends, plus a margin, and
 *    refuses to spend into that reserve. Uploads scheduled past the reset belong
 *    to the next quota day and do not reserve today's (see
 *    upload-quota-reserve.ts for why this is a boundary and not a 24-hour window);
 *  - link lines only: a video whose description would change by anything else is
 *    skipped and listed rather than rewritten.
 *
 * It is idempotent and resumable: a repaired description no longer matches, so
 * the next run picks up the next most-watched ones.
 *
 * REPAIR_LINK_QUOTA_UNITS is what THIS RUN may spend, not the day's ceiling. The
 * job cannot see what earlier runs already spent, so the operator passes the
 * day's remaining allowance; the upload reserve is subtracted from it here.
 */
import { supabaseServerAdminRequest } from "../../src/lib/supabase/admin-rest";
import { getYouTubeUploadRefreshToken } from "../../src/features/social/services/youtube-oauth-credentials";
import { canonicalPublicOrigin } from "../../src/lib/site";
import { reserveForUploads, type QueuedUploadRow } from "../../src/features/social/services/upload-quota-reserve";
import { describeChange, repairPublishedDescription, RETIRED_PUBLIC_HOSTS } from "../../src/features/social/services/published-link-repair";

const CHANNEL_ID = "UCIq_kU6XE1WuEmQXKaGF6ow";
const UPDATE_QUOTA_UNITS = 50;
const LIST_BATCH_SIZE = 50;

type Video = {
  id: string;
  snippet?: { description?: string; title?: string; categoryId?: string; tags?: string[]; defaultLanguage?: string; defaultAudioLanguage?: string };
  statistics?: { viewCount?: string };
};

type Summary = {
  dryRun: boolean;
  canonicalOrigin: string;
  channelVideos: number;
  candidates: number;
  repaired: number;
  skippedNonLinkChange: Array<{ id: string; unexplained: number }>;
  refused: Array<{ id: string; status: number; reason: string }>;
  failed: Array<{ id: string; status: number; reason: string }>;
  remaining: number;
  quotaSpent: number;
  quotaBudget: number;
  reservedForUploads: number;
  /** Every queued YouTube row the queue returned, reserved or not. */
  pendingUploads: number;
  /** How many of those can still spend upload quota before the quota day ends. */
  uploadsReservingQuota: number;
  quotaDayEndsAt: string;
  uploadsNotReserved: Array<{ id: string; reason: string }>;
};

function bounded(name: string, fallback: number, min: number, max: number) {
  // An unset variable must fall back, not read as zero: Number("") is 0, which
  // silently turned a missing budget into the smallest one allowed.
  const raw = (process.env[name] ?? "").trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

async function accessToken(): Promise<string> {
  const clientId = process.env.YOUTUBE_CLIENT_ID?.trim();
  const clientSecret = process.env.YOUTUBE_CLIENT_SECRET?.trim();
  const refreshToken = (await getYouTubeUploadRefreshToken())?.trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Needs YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET and a stored YouTube refresh token.");
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  const payload = (await response.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!response.ok || !payload.access_token) {
    throw new Error("Google refused the stored YouTube refresh token (HTTP " + response.status + (payload.error ? ", " + payload.error : "") + ").");
  }
  return payload.access_token;
}

/** The queue rows that could still spend upload quota, for the reserve calculation. */
async function queuedUploadRows(): Promise<QueuedUploadRow[]> {
  return supabaseServerAdminRequest<QueuedUploadRow[]>(
    "/rest/v1/social_publish_queue?status=in.(queued,processing)&target_platforms=cs.%7Byoutube%7D&select=id,status,scheduled_at,published_at,metadata&limit=200",
  );
}

async function channelVideoIds(token: string): Promise<string[]> {
  const channel = (await (
    await fetch(`https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${CHANNEL_ID}`, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    })
  ).json()) as { items?: Array<{ contentDetails?: { relatedPlaylists?: { uploads?: string } } }> };
  const uploads = channel.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new Error("The channel has no uploads playlist; is the stored grant still valid?");
  const ids: string[] = [];
  let pageToken = "";
  do {
    const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
    url.searchParams.set("part", "contentDetails");
    url.searchParams.set("maxResults", String(LIST_BATCH_SIZE));
    url.searchParams.set("playlistId", uploads);
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
    const payload = (await response.json().catch(() => ({}))) as {
      items?: Array<{ contentDetails?: { videoId?: string } }>;
      nextPageToken?: string;
    };
    if (!response.ok) throw new Error("playlistItems failed (HTTP " + response.status + ")");
    for (const item of payload.items ?? []) if (item.contentDetails?.videoId) ids.push(item.contentDetails.videoId);
    pageToken = payload.nextPageToken ?? "";
  } while (pageToken);
  return ids;
}

async function videosByIds(token: string, ids: string[]): Promise<Video[]> {
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet,statistics");
  url.searchParams.set("id", ids.join(","));
  url.searchParams.set("maxResults", String(LIST_BATCH_SIZE));
  const response = await fetch(url, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
  const payload = (await response.json().catch(() => ({}))) as { items?: Video[]; error?: unknown };
  if (!response.ok) throw new Error("videos.list failed (HTTP " + response.status + "): " + JSON.stringify(payload.error ?? {}).slice(0, 300));
  return Array.isArray(payload.items) ? payload.items : [];
}

async function updateDescription(token: string, video: Video, description: string) {
  const snippet = video.snippet ?? {};
  const url = new URL("https://www.googleapis.com/youtube/v3/videos");
  url.searchParams.set("part", "snippet");
  const response = await fetch(url, {
    method: "PUT",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify({
      id: video.id,
      // Everything but the description travels back unchanged. A videos.update
      // replaces the whole snippet, so dropping tags or the category here would
      // quietly strip them from 860 videos.
      snippet: {
        title: snippet.title,
        description,
        categoryId: (snippet as { categoryId?: string }).categoryId,
        ...(Array.isArray((snippet as { tags?: string[] }).tags) && (snippet as { tags?: string[] }).tags!.length > 0
          ? { tags: (snippet as { tags?: string[] }).tags }
          : {}),
        ...((snippet as { defaultLanguage?: string }).defaultLanguage
          ? { defaultLanguage: (snippet as { defaultLanguage?: string }).defaultLanguage }
          : {}),
        ...((snippet as { defaultAudioLanguage?: string }).defaultAudioLanguage
          ? { defaultAudioLanguage: (snippet as { defaultAudioLanguage?: string }).defaultAudioLanguage }
          : {}),
      },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(25_000),
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: { message?: string; errors?: Array<{ reason?: string; message?: string }> } };
  const reason = payload.error?.errors?.[0]?.reason ?? payload.error?.errors?.[0]?.message ?? payload.error?.message ?? "";
  return { ok: response.ok, status: response.status, reason: reason.slice(0, 160) };
}

async function main(): Promise<Summary> {
  const canonicalOrigin = canonicalPublicOrigin();
  // The mode must be stated. It used to be an inverted flag - absence of REPAIR_LINK_DRY_RUN meant a
  // LIVE repair - so a forgotten variable spent real quota on the channel, and the wake prompt that
  // drove this job said "the real run with REPAIR_LINK_DRY_RUN=false" while the code read the absence
  // as live. A rehearsal must never be the thing you get by forgetting something.
  const legacyFlag = (process.env.REPAIR_LINK_DRY_RUN ?? "").trim();
  if (legacyFlag) {
    throw new Error(
      "REPAIR_LINK_DRY_RUN is retired and must not be set (it was ".concat(legacyFlag, "). Set REPAIR_LINK_MODE=dry for a rehearsal or REPAIR_LINK_MODE=live to repair."),
    );
  }
  const mode = (process.env.REPAIR_LINK_MODE ?? "").trim().toLowerCase();
  if (mode !== "dry" && mode !== "live") {
    throw new Error(
      'REPAIR_LINK_MODE must be stated as "dry" (rehearse, change nothing) or "live" (repair). ' +
        "It is required because the old flag read a missing variable as a live repair.",
    );
  }
  const dryRun = mode === "dry";
  const quotaBudget = bounded("REPAIR_LINK_QUOTA_UNITS", 9_000, UPDATE_QUOTA_UNITS, 10_000);
  const pendingUploads = await queuedUploadRows();
  const reserve = reserveForUploads(pendingUploads, new Date());
  const reservedForUploads = reserve.reservedForUploads;
  const spendable = Math.max(0, quotaBudget - reservedForUploads);
  const maxUpdates = Math.floor(spendable / UPDATE_QUOTA_UNITS);

  const summary: Summary = {
    dryRun,
    canonicalOrigin,
    channelVideos: 0,
    candidates: 0,
    repaired: 0,
    skippedNonLinkChange: [],
    refused: [],
    failed: [],
    remaining: 0,
    quotaSpent: 0,
    quotaBudget,
    reservedForUploads,
    pendingUploads: reserve.seen,
    uploadsReservingQuota: reserve.reserving,
    quotaDayEndsAt: reserve.quotaDayEndsAt,
    uploadsNotReserved: reserve.ignored,
  };

  if (maxUpdates === 0) {
    // Standing down used to return here, before the channel was listed, so the run printed
    // candidates: 0 and the backlog read as empty when it was 635. A pass that cannot spend must
    // still say what is waiting.
    console.log(
      "[repair-channel-links] No quota left after reserving uploads; measuring the backlog without repairing:",
      JSON.stringify({ reservedForUploads, quotaBudget }),
    );
  }

  const token = await accessToken();
  const ids = await channelVideoIds(token);
  summary.channelVideos = ids.length;

  const videos: Video[] = [];
  for (let offset = 0; offset < ids.length; offset += LIST_BATCH_SIZE) {
    const batch = ids.slice(offset, offset + LIST_BATCH_SIZE);
    videos.push(...(await videosByIds(token, batch)));
    summary.quotaSpent += 1;
  }

  const retired = RETIRED_PUBLIC_HOSTS[0];
  // Two classes of broken caption: the retired host, and a description that ends
  // with more than one link on the live origin. The second class exists because
  // the dedupe rule used to require an identical URL, so a second path on the
  // same host survived; those videos no longer contain the retired host and a
  // host-keyed pass would never see them again.
  const canonicalCount = (text: string) => text.split(canonicalOrigin).length - 1;
  const candidates = videos
    .filter((video) => {
      const description = video.snippet?.description ?? "";
      return description.includes(retired) || canonicalCount(description) > 1;
    })
    .sort((a, b) => Number(b.statistics?.viewCount ?? 0) - Number(a.statistics?.viewCount ?? 0));
  summary.candidates = candidates.length;
  summary.remaining = candidates.length;

  for (const video of candidates) {
    if (summary.repaired >= maxUpdates) break;
    const current = video.snippet?.description ?? "";
    const repair = repairPublishedDescription({ description: current, canonicalOrigin });
    if (!repair.changed) continue;
    const change = describeChange({ before: current, after: repair.description, canonicalOrigin });
    if (!change.linkOnly) {
      summary.skippedNonLinkChange.push({ id: video.id, unexplained: change.unexplained.length });
      continue;
    }
    if (dryRun) {
      summary.repaired += 1;
      continue;
    }
    const result = await updateDescription(token, video, repair.description);
    summary.quotaSpent += UPDATE_QUOTA_UNITS;
    if (result.ok) {
      summary.repaired += 1;
      summary.remaining -= 1;
      continue;
    }
    // 403/404 is the channel telling us it will not be edited: private, deleted,
    // or not ours to change. Counted, never silently skipped.
    if (result.status === 403 || result.status === 404) {
      summary.refused.push({ id: video.id, status: result.status, reason: result.reason });
    } else {
      summary.failed.push({ id: video.id, status: result.status, reason: result.reason });
    }
    summary.remaining -= 1;
  }

  console.log("[repair-channel-links]", JSON.stringify(summary));
  return summary;
}

main().catch((error) => {
  console.error("[repair-channel-links] Failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
