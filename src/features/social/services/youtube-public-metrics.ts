/**
 * Public YouTube metrics without an API key.
 *
 * The Worker has no YOUTUBE_API_KEY, so the Data API paths that used to refresh post
 * insights and the channel profile returned early and wrote nothing. Insight capture
 * stopped on 8 Dec and the YouTube profile row froze on 4 Dec while the Facebook row
 * kept syncing. This reads the same public numbers from the pages YouTube serves to
 * anyone, which is what the Atom feed already does for the video list.
 *
 * What it will not do: invent a number. A missing count stays null, and the row's
 * source says where the value came from.
 */
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const REQUEST_TIMEOUT_MS = 15_000;

export type PublicVideoMetrics = {
  views: number | null;
  likes: number | null;
  /** The player's own verdict on this video: "OK" when it plays for a signed-out reader. */
  playability: string | null;
};

/**
 * Statuses that mean "this video is not available to a signed-out reader" rather than
 * "the read failed". A private, removed, age-restricted or members-only video answers
 * with one of these; the page is fine and the video is not, which is a fact about the
 * video and not a provider outage.
 */
const NOT_PUBLICLY_PLAYABLE = new Set([
  "LOGIN_REQUIRED",
  "UNPLAYABLE",
  "ERROR",
  "CONTENT_CHECK_REQUIRED",
  "AGE_CHECK_REQUIRED",
  "AGE_VERIFICATION_REQUIRED",
]);

export function isNotPubliclyPlayable(playability: string | null): boolean {
  return playability != null && NOT_PUBLICLY_PLAYABLE.has(playability);
}

function toCount(raw: string | undefined): number | null {
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** "1.2K subscribers" and "259 subscribers" both reach a number; "No subscribers" does not. */
export function parseCompactCount(text: string): number | null {
  const match = text.replace(/,/g, "").match(/([\d.]+)\s*([KMB])?/i);
  if (!match) return null;
  const base = Number(match[1]);
  if (!Number.isFinite(base)) return null;
  const scale = match[2]?.toUpperCase();
  const multiplier = scale === "K" ? 1_000 : scale === "M" ? 1_000_000 : scale === "B" ? 1_000_000_000 : 1;
  return Math.round(base * multiplier);
}

/**
 * The consent cookie matters: without it YouTube answers some requests with a redirect
 * loop instead of the page, which is how the first backfill attempt died on its second
 * video. A failed read is retried twice before it counts as a miss.
 */
async function fetchPage(url: string, attempt = 1): Promise<string> {
  try {
    const response = await fetch(url, {
      headers: {
        "user-agent": BROWSER_UA,
        "accept-language": "en-US,en;q=0.9",
        cookie: "CONSENT=YES+cb.20240101-00-p0.en+FX+000",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`YouTube public page request failed (HTTP ${response.status}) for ${url}`);
    }
    return await response.text();
  } catch (error) {
    if (attempt < 3) {
      await new Promise((resolve) => setTimeout(resolve, 1_200 * attempt));
      return fetchPage(url, attempt + 1);
    }
    throw error;
  }
}

/** Public view and like counts from the watch page's own player response. */
export async function fetchPublicVideoMetrics(videoId: string): Promise<PublicVideoMetrics> {
  const html = await fetchPage(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`);
  const views = toCount(html.match(/"viewCount":"(\d+)"/)?.[1]);
  const likes = toCount(html.match(/"likeCount":"(\d+)"/)?.[1]);
  const playability = html.match(/"playabilityStatus":\{"status":"([A-Z_]+)"/)?.[1] ?? null;
  return { views, likes, playability };
}

/** The subscriber line the channel page prints for anyone. */
export async function fetchPublicChannelSubscribers(channelId: string): Promise<number | null> {
  const html = await fetchPage(`https://www.youtube.com/channel/${encodeURIComponent(channelId)}`);
  const match = html.match(/([\d.,]+[KMB]?)\s+subscribers/i);
  return match ? parseCompactCount(match[1]) : null;
}

/**
 * Refresh the channel's public profile row from the channel page. Only the subscriber
 * count is public there, so the other counts keep their last known value rather than
 * being blanked; synced_at moves either way, which is what the staleness guard reads.
 */
export async function resolveYoutubeChannelId(explicit?: string | null): Promise<string | null> {
  const given = (explicit ?? "").trim();
  if (given) return given;
  const fromEnv = (process.env.YOUTUBE_CHANNEL_ID ?? "").trim();
  if (fromEnv) return fromEnv;
  // The sync row records the channel this site follows, which is what the build uses
  // when the Worker secret is absent.
  const rows = await supabaseServerAdminRequest<Array<{ channel_id: string | null }>>(
    "/rest/v1/youtube_sync_state?id=eq.1&select=channel_id&limit=1",
  );
  const recorded = rows?.[0]?.channel_id?.trim();
  return recorded ? recorded : null;
}

export async function refreshYoutubePublicProfile(explicitChannelId?: string | null): Promise<{ subscribers: number | null; synced: boolean }> {
  const channelId = await resolveYoutubeChannelId(explicitChannelId);
  if (!channelId) {
    console.error("[youtube-profile] no channel id in the environment or in youtube_sync_state; skipping.");
    return { subscribers: null, synced: false };
  }
  const subscribers = await fetchPublicChannelSubscribers(channelId);
  const syncedAt = new Date().toISOString();
  // The row carries identity columns (name, handle, page_url) this path does not know,
  // so the existing row is the base and only the measured fields move.
  const existing = await supabaseServerAdminRequest<Array<Record<string, unknown>>>(
    "/rest/v1/social_platform_profiles?platform=eq.youtube&select=*&limit=1",
  );
  const base = existing?.[0] ?? {};
  const row = {
    ...base,
    platform: "youtube",
    external_id: channelId,
    name: (base.name as string | undefined) ?? "ZIKR | ذِكرٌ",
    description: (base.description as string | undefined) ?? "",
    category: (base.category as string | undefined) ?? "media",
    subscribers_count: subscribers ?? (base.subscribers_count as number | null | undefined) ?? null,
    view_count: (base.view_count as number | null | undefined) ?? null,
    video_count: (base.video_count as number | null | undefined) ?? null,
    synced_at: syncedAt,
    status: subscribers === null ? "degraded" : "ok",
    last_error: subscribers === null ? "Public channel page did not print a subscriber count." : null,
  };
  await supabaseServerAdminRequest("/rest/v1/social_platform_profiles?on_conflict=platform", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([row]),
  });
  return { subscribers, synced: true };
}
