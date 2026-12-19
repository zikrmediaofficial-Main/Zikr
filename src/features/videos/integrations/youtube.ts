import { syncYoutubeAnalyticsSnapshot } from '@/features/videos/services/youtube-analytics-snapshot';
import { getServerEnv } from '@/lib/env';
import { after } from 'next/server';
import { supabaseServerAdminRequest } from '@/lib/supabase/admin-rest';
import {
  batchFeedPruneCandidates,
  planFeedPrune,
  prunableFromProbe,
  readProbeIds,
  type FeedPruneProbe,
} from '@/features/videos/services/youtube-feed-prune';
import { describeFeedFreshness, describeOlderThanCache, newestFeedPublishedAt } from '@/features/videos/services/youtube-feed-freshness';
import { createAdminClient } from '@/lib/supabase/server';

type YoutubeThumbnail = { url: string; width?: number; height?: number };
type YoutubeSnippet = {
  title: string;
  description?: string;
  publishedAt?: string;
  thumbnails?: Record<string, YoutubeThumbnail>;
  channelTitle?: string;
  resourceId?: { videoId?: string };
};
type YoutubeSearchItem = { id: { videoId?: string; channelId?: string }; snippet: YoutubeSnippet };
type YoutubePlaylistItem = { id: string; snippet: YoutubeSnippet; contentDetails?: { itemCount?: number } };
type YoutubeListResponse<T> = { items?: T[]; nextPageToken?: string; pageInfo?: { totalResults?: number } };
type YoutubeChannelItem = { id: string; snippet?: { title?: string; description?: string; customUrl?: string; thumbnails?: Record<string, YoutubeThumbnail> }; statistics?: { subscriberCount?: string; viewCount?: string; videoCount?: string } };

type YoutubeCacheRow = {
  video_id: string;
  channel_id: string;
  title: string;
  description: string;
  thumbnail_url: string | null;
  published_at: string | null;
  video_url: string;
  synced_at: string;
};

type YoutubeSyncStateRow = {
  id: number;
  channel_id: string | null;
  status: 'never_synced' | 'ok' | 'quota_exceeded' | 'error';
  last_attempted_at: string | null;
  last_success_at: string | null;
  next_allowed_sync_at: string | null;
  last_error: string | null;
  updated_at: string;
  playlists?: unknown;
};

export type YoutubeVideo = { id: string; title: string; description: string; publishedAt: string | null; thumbnailUrl: string | null };
export type YoutubePlaylist = { id: string; title: string; description: string; thumbnailUrl: string | null; itemCount: number | null };
export type YoutubeChannel = {
  id: string;
  name: string;
  description: string;
  handle: string | null;
  avatarUrl: string | null;
  pageUrl: string;
  subscriberCount: number | null;
  viewCount: number | null;
  videoCount: number | null;
};
export type YoutubeChannelFeed = {
  configured: boolean;
  channelId: string | null;
  channel: YoutubeChannel | null;
  videos: YoutubeVideo[];
  playlists: YoutubePlaylist[];
  error?: string;
  errorCode?: 'quota_exceeded' | 'http_error' | 'unknown';
  stale?: boolean;
};

export function normalizeCachedYoutubePlaylists(value: unknown): YoutubePlaylist[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap((candidate) => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
    const row = candidate as Record<string, unknown>;
    const id = typeof row.id === 'string' ? row.id.trim() : '';
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    if (!id || id.length > 128 || !title || title.length > 500 || seen.has(id)) return [];
    seen.add(id);
    const description = typeof row.description === 'string' ? row.description.slice(0, 5000) : '';
    let thumbnailUrl: string | null = null;
    if (typeof row.thumbnailUrl === 'string') {
      try {
        const url = new URL(row.thumbnailUrl);
        const allowedHost = url.hostname === 'youtube.com' || url.hostname.endsWith('.youtube.com')
          || url.hostname.endsWith('.ytimg.com') || url.hostname.endsWith('.ggpht.com');
        if (url.protocol === 'https:' && allowedHost) thumbnailUrl = url.toString();
      } catch {
        // Ignore malformed cached thumbnail URLs.
      }
    }
    const itemCount = typeof row.itemCount === 'number' && Number.isSafeInteger(row.itemCount) && row.itemCount >= 0
      ? row.itemCount
      : null;
    return [{ id, title, description, thumbnailUrl, itemCount }];
  }).slice(0, 25);
}

export function getCachedPlaylistsForChannel(
  row: { channel_id: string | null; playlists?: unknown } | null,
  channelId: string,
): YoutubePlaylist[] {
  return row?.channel_id === channelId
    ? normalizeCachedYoutubePlaylists(row.playlists)
    : [];
}

export function buildYoutubeSyncAttemptState(input: {
  channelId: string;
  attemptedAt: string;
  nextAllowedSyncAt: string;
  lastSuccessAt: string | null;
  cachedPlaylists: YoutubePlaylist[];
}) {
  return {
    id: 1,
    channel_id: input.channelId,
    status: 'never_synced' as const,
    last_attempted_at: input.attemptedAt,
    last_success_at: input.lastSuccessAt,
    next_allowed_sync_at: input.nextAllowedSyncAt,
    last_error: null,
    // Persist the channel-scoped snapshot when claiming the sync. On a channel
    // change this is [], preventing the previous channel's playlists from
    // being relabeled as the new channel if the provider request fails.
    playlists: input.cachedPlaylists,
  };
}

type YoutubeSyncClaimResult = {
  data: { id: number } | null;
  error: { code?: string; message?: string } | null;
};

export async function claimYoutubeSyncAttempt(input: {
  expectedUpdatedAt: string | null;
  update: () => Promise<YoutubeSyncClaimResult>;
  insert: () => Promise<YoutubeSyncClaimResult>;
}): Promise<boolean> {
  const result = input.expectedUpdatedAt ? await input.update() : await input.insert();
  if (result.error) {
    if (!input.expectedUpdatedAt && result.error.code === '23505') return false;
    throw new Error(result.error.message || 'Failed to claim YouTube sync state.');
  }
  return Boolean(result.data);
}

export type YoutubeSyncHealth = {
  configured: boolean;
  status: YoutubeSyncStateRow['status'];
  lastAttemptedAt: string | null;
  lastSuccessAt: string | null;
  nextAllowedSyncAt: string | null;
  lastError: string | null;
};

const CACHE_TTL_MS = 15 * 60 * 1000;
/** A cache older than this is shown as cached data, so an upstream outage is visible. */
export const STALE_AFTER_MS = 2 * 60 * 60 * 1000;

/** True when the last successful sync is old enough that the block is showing cached data. */
export function isYoutubeCacheStale(lastSuccessAt: string | null | undefined, now: number = Date.now()): boolean {
  const lastSuccess = lastSuccessAt ? new Date(lastSuccessAt).getTime() : 0;
  return !lastSuccess || Number.isNaN(lastSuccess) || now - lastSuccess > STALE_AFTER_MS;
}
const QUOTA_COOLDOWN_MS = 6 * 60 * 60 * 1000;
const ERROR_COOLDOWN_MS = 15 * 60 * 1000;
const CACHE_LIMIT = 100;
// Thirty minutes, not ten. YouTube answered our egress with 403 on every attempt from 19:58
// UTC on, and a block that is being tested every ten minutes is a block that can become a ban.
// Slowing down is not a fix; it is what keeps the door open for the fix.
const SYNC_LOCK_MS = 30 * 60 * 1000;

export function normalizeYoutubeChannelInput(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments[0] === 'channel' && segments[1]) return segments[1];
    if (segments[0]?.startsWith('@')) return segments[0];
    if (segments[0] === 'c' && segments[1]) return segments[1];
    if (segments[0] === 'user' && segments[1]) return segments[1];
  } catch {
    // Plain channel ids and handles are handled below.
  }
  return trimmed.replace(/^@?/, match => (trimmed.startsWith('@') ? match : ''));
}

function safeYoutubeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "Unknown YouTube API error.");
  return message
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[provider request redacted]")
    .replace(/([?&](?:key|access_token)=)[^&\s]+/gi, "$1[REDACTED]")
    .slice(0, 300);
}

function getYoutubeErrorCode(error: unknown): YoutubeChannelFeed['errorCode'] {
  const message = error instanceof Error ? error.message : String(error ?? '');
  if (/\b429\b|quota exceeded|quotaExceeded|dailyLimitExceeded|rateLimitExceeded|userRateLimitExceeded/i.test(message)) return 'quota_exceeded';
  if (/YouTube API failed \(HTTP \d{3}\)/i.test(message)) return 'http_error';
  return 'unknown';
}

export function isYoutubeQuotaError(feed: Pick<YoutubeChannelFeed, 'error' | 'errorCode'>) {
  return feed.errorCode === 'quota_exceeded' || /\b429\b|quota exceeded|quotaExceeded|dailyLimitExceeded/i.test(feed.error ?? '');
}

function pickThumbnail(snippet: YoutubeSnippet) {
  return snippet.thumbnails?.maxres?.url ?? snippet.thumbnails?.high?.url ?? snippet.thumbnails?.medium?.url ?? snippet.thumbnails?.default?.url ?? null;
}

/**
 * Delete cached rows for videos the channel no longer serves.
 *
 * Only called after a listing that actually returned videos, and each candidate is deleted only
 * when a videos.list call about that exact id succeeded and did not return it. A failed, throttled
 * or unreadable probe leaves the row where it is: an afternoon of 503s must not empty the block,
 * and an older video missing from a 24-row window is not evidence of anything.
 */
async function pruneUnservedCachedVideos(channelId: string, freshIds: ReadonlySet<string>): Promise<number> {
  const supabase = createAdminClient();
  const cached = await readCachedVideos(channelId);
  const candidates = planFeedPrune(cached.map((video) => video.id), freshIds);
  if (candidates.length === 0) return 0;

  let pruned = 0;
  for (const batch of batchFeedPruneCandidates(candidates)) {
    let probe: FeedPruneProbe;
    try {
      const body = await youtubeFetch<unknown>('videos', { part: 'status', id: batch.join(',') });
      const ids = readProbeIds(body);
      probe = ids === null
        ? { ok: false, availableIds: null, reason: 'videos.list returned a body that does not name any video' }
        : { ok: true, availableIds: ids };
    } catch (error) {
      probe = { ok: false, availableIds: null, reason: safeYoutubeErrorMessage(error) };
    }
    if (!probe.ok) {
      console.warn(`[youtube] kept ${batch.length} cached rows, could not confirm they are gone: ${probe.reason}`);
      continue;
    }
    const prunable = prunableFromProbe(batch, probe);
    if (prunable.length === 0) continue;
    const { error } = await supabase
      .from('youtube_feed_cache')
      .delete()
      .eq('channel_id', channelId)
      .in('video_id', prunable);
    if (error) {
      console.warn(`[youtube] could not prune ${prunable.length} cached rows: ${error.message}`);
      continue;
    }
    pruned += prunable.length;
  }
  return pruned;
}

async function youtubeFetch<T>(path: string, params: Record<string, string | number | undefined>) {
  const { YOUTUBE_API_KEY } = getServerEnv();
  if (!YOUTUBE_API_KEY) throw new Error('YOUTUBE_API_KEY is missing.');
  const searchParams = new URLSearchParams();
  Object.entries({ ...params, key: YOUTUBE_API_KEY }).forEach(([key, value]) => {
    if (value !== undefined && value !== '') searchParams.set(key, String(value));
  });
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${searchParams.toString()}`, { cache: 'no-store', signal: controller.signal });
    if (!response.ok) {
      const payload = await response.json().catch(() => null) as
        | { error?: { errors?: Array<{ reason?: string }> } }
        | null;
      const allowedReasons = new Set([
        "quotaExceeded",
        "dailyLimitExceeded",
        "rateLimitExceeded",
        "userRateLimitExceeded",
      ]);
      const reason = payload?.error?.errors
        ?.map((entry) => entry.reason)
        .find((entry): entry is string => typeof entry === "string" && allowedReasons.has(entry));
      throw new Error(
        `YouTube API failed (HTTP ${response.status}${reason ? `; reason=${reason}` : ""}).`,
      );
    }
    return response.json() as Promise<T>;
  } finally { clearTimeout(timeoutId); }
}

async function resolveYoutubeChannelId(input: string) {
  const candidate = normalizeYoutubeChannelInput(input);
  if (/^UC[A-Za-z0-9_-]{22}$/.test(candidate)) return candidate;

  if (candidate.startsWith('@')) {
    const response = await youtubeFetch<YoutubeListResponse<{ id: string }>>('channels', { part: 'id', forHandle: candidate });
    const id = response.items?.[0]?.id;
    if (id) return id;
  }

  const response = await youtubeFetch<YoutubeListResponse<YoutubeSearchItem>>('search', { part: 'snippet', q: candidate.replace(/^@/, ''), type: 'channel', maxResults: 1 });
  const id = response.items?.[0]?.id?.channelId;
  if (id) return id;
  throw new Error(`YouTube channel was not found for ${input}.`);
}

function toVideo(row: YoutubeCacheRow): YoutubeVideo {
  return { id: row.video_id, title: row.title, description: row.description, publishedAt: row.published_at, thumbnailUrl: row.thumbnail_url };
}

function toYoutubeChannel(row: Record<string, unknown> | null): YoutubeChannel | null {
  if (!row || row.platform !== 'youtube' || !row.external_id) return null;
  return {
    id: String(row.external_id),
    name: String(row.name ?? 'ZIKR | ذِكرٌ'),
    description: String(row.description ?? ''),
    handle: row.handle ? String(row.handle) : null,
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    pageUrl: String(row.page_url ?? 'https://www.youtube.com/@ZikrMediaOfficial'),
    subscriberCount: row.subscribers_count == null ? null : Number(row.subscribers_count),
    viewCount: row.view_count == null ? null : Number(row.view_count),
    videoCount: row.video_count == null ? null : Number(row.video_count),
  };
}

/**
 * Cache policy for the cached feed reads. The /videos hub opts in so the route can be
 * revalidated; the sync paths keep the uncached default because they decide what to
 * write back.
 */
const FEED_READ_CACHE = { cache: 'force-cache', next: { revalidate: 300 } } as const;

async function readCachedChannel(channelId: string, cacheable = false): Promise<YoutubeChannel | null> {
  const rows = await supabaseServerAdminRequest<Array<Record<string, unknown>>>(
    `/rest/v1/social_platform_profiles?platform=eq.youtube&external_id=eq.${encodeURIComponent(channelId)}&select=*&limit=1`,
    cacheable ? FEED_READ_CACHE : undefined,
  );
  return toYoutubeChannel((rows?.[0] ?? null) as Record<string, unknown> | null);
}

async function readCachedVideos(channelId: string, cacheable = false): Promise<YoutubeVideo[]> {
  const rows = await supabaseServerAdminRequest<YoutubeCacheRow[]>(
    `/rest/v1/youtube_feed_cache?channel_id=eq.${encodeURIComponent(channelId)}&select=video_id,channel_id,title,description,thumbnail_url,published_at,video_url,synced_at&order=published_at.desc&limit=${CACHE_LIMIT}`,
    cacheable ? FEED_READ_CACHE : undefined,
  );
  return (rows ?? []).map(toVideo);
}

type YoutubeSyncSnapshot = YoutubeSyncHealth & { cachedPlaylists: YoutubePlaylist[]; updatedAt: string | null };

async function readSyncHealth(channelId: string, cacheable = false): Promise<YoutubeSyncSnapshot> {
  const rows = await supabaseServerAdminRequest<YoutubeSyncStateRow[]>(
    '/rest/v1/youtube_sync_state?id=eq.1&select=id,channel_id,status,last_attempted_at,last_success_at,next_allowed_sync_at,last_error,updated_at,playlists&limit=1',
    cacheable ? FEED_READ_CACHE : undefined,
  );
  const row = (rows?.[0] ?? null) as YoutubeSyncStateRow | null;
  const sameChannel = row?.channel_id === channelId;
  return {
    configured: true,
    status: sameChannel && row ? row.status : 'never_synced',
    lastAttemptedAt: sameChannel ? row?.last_attempted_at ?? null : null,
    lastSuccessAt: sameChannel ? row?.last_success_at ?? null : null,
    nextAllowedSyncAt: sameChannel ? row?.next_allowed_sync_at ?? null : null,
    lastError: sameChannel && row?.last_error ? safeYoutubeErrorMessage(row.last_error) : null,
    cachedPlaylists: getCachedPlaylistsForChannel(row, channelId),
    // Keep the singleton row revision even when the configured channel changed;
    // the compare-and-set claim must protect the whole row, not only one channel.
    updatedAt: row?.updated_at ?? null,
  };
}

export async function getYoutubeSyncHealth(): Promise<YoutubeSyncHealth> {
  // The channel id is what makes the feed readable; the API key is optional now that
  // the public channel feed can fill the cache, so health must not report an
  // unconfigured feed just because no key is set.
  const { YOUTUBE_CHANNEL_ID } = getServerEnv();
  if (!YOUTUBE_CHANNEL_ID) return { configured: false, status: 'never_synced', lastAttemptedAt: null, lastSuccessAt: null, nextAllowedSyncAt: null, lastError: null };
  try {
    const health = await readSyncHealth(YOUTUBE_CHANNEL_ID);
    return {
      configured: health.configured,
      status: health.status,
      lastAttemptedAt: health.lastAttemptedAt,
      lastSuccessAt: health.lastSuccessAt,
      nextAllowedSyncAt: health.nextAllowedSyncAt,
      lastError: health.lastError,
    };
  } catch (error) {
    return { configured: true, status: 'error', lastAttemptedAt: null, lastSuccessAt: null, nextAllowedSyncAt: null, lastError: safeYoutubeErrorMessage(error instanceof Error ? error.message : 'Failed to read YouTube sync state.') };
  }
}

/**
 * Run a feed sync after the response has been sent, so a visitor's page view never
 * waits on YouTube. Outside a request scope (build, scripts, tests) there is nothing
 * to attach to and the next request picks the sync up.
 */
function scheduleYoutubeFeedSync(maxResults: number): void {
  // Never schedule during the build: a static render has no response to attach to,
  // and whether the sync window happened to be open would otherwise decide whether
  // the route prerenders — a build that changes shape with the clock.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  try {
    after(() => syncYoutubeFeed(maxResults).catch(() => undefined));
  } catch {
    // No request scope to defer into; the cooldown still bounds the next attempt.
  }
}

/**
 * The channel this site follows. The Worker secret is set after the build, so a
 * prerender would otherwise render an empty block; the sync row already records the
 * channel id, and it is public either way.
 */
async function resolveConfiguredChannelId(): Promise<string | null> {
  const { YOUTUBE_CHANNEL_ID } = getServerEnv();
  if (YOUTUBE_CHANNEL_ID) return YOUTUBE_CHANNEL_ID;
  try {
    const rows = await supabaseServerAdminRequest<Array<{ channel_id: string | null }>>(
      '/rest/v1/youtube_sync_state?id=eq.1&select=channel_id&limit=1',
      FEED_READ_CACHE,
    );
    const recorded = rows?.[0]?.channel_id ?? null;
    return typeof recorded === 'string' && recorded.trim() ? recorded.trim() : null;
  } catch {
    return null;
  }
}

export async function getYoutubeChannelFeed(maxResults = 24): Promise<YoutubeChannelFeed> {
  // Only the channel id is required: the public channel feed needs no credential,
  // so the block renders the channel's videos even without an API key.
  const YOUTUBE_CHANNEL_ID = await resolveConfiguredChannelId();
  if (!YOUTUBE_CHANNEL_ID) return { configured: false, channelId: null, channel: null, videos: [], playlists: [] };
  try {
    const [videos, health, channel] = await Promise.all([
      readCachedVideos(YOUTUBE_CHANNEL_ID, true),
      readSyncHealth(YOUTUBE_CHANNEL_ID, true),
      readCachedChannel(YOUTUBE_CHANNEL_ID, true),
    ]);
    const nextAllowed = health.nextAllowedSyncAt ? new Date(health.nextAllowedSyncAt).getTime() : 0;
    // Nothing cached yet: fill it now, because an empty block is worse than a slow one.
    if (videos.length === 0) return await syncYoutubeFeed(maxResults);
    // Cached rows exist: serve them and let the refresh run after the response.
    if (nextAllowed <= Date.now()) scheduleYoutubeFeedSync(maxResults);
    // A refresh that keeps failing behind the response would otherwise leave the block
    // silently frozen, so an old cache is reported as cached data.
    const stale = isYoutubeCacheStale(health.lastSuccessAt);
    return { configured: true, channelId: YOUTUBE_CHANNEL_ID, channel, videos: videos.slice(0, maxResults), playlists: health.cachedPlaylists, ...(stale ? { stale: true } : {}) };
  } catch (error) {
    return { configured: true, channelId: YOUTUBE_CHANNEL_ID, channel: null, videos: [], playlists: [], error: safeYoutubeErrorMessage(error), errorCode: 'unknown' };
  }
}

export async function syncYoutubeFeed(maxResults = 24): Promise<YoutubeChannelFeed> {
  const { YOUTUBE_CHANNEL_ID, YOUTUBE_API_KEY } = getServerEnv();
  if (!YOUTUBE_CHANNEL_ID) return { configured: false, channelId: null, channel: null, videos: [], playlists: [], error: 'YouTube is not configured.' };
  // No Data API key: the channel's public feed carries the same latest videos with
  // their ids, titles and publish times, so the block stays current without one.
  if (!YOUTUBE_API_KEY) return syncYoutubeFeedFromPublicFeed(maxResults);

  const channelId = await resolveYoutubeChannelId(YOUTUBE_CHANNEL_ID);

  const supabase = createAdminClient();
  const health = await readSyncHealth(channelId);
  const now = Date.now();
  const nextAllowed = health.nextAllowedSyncAt ? new Date(health.nextAllowedSyncAt).getTime() : 0;
  const lastAttempted = health.lastAttemptedAt ? new Date(health.lastAttemptedAt).getTime() : 0;
  if (nextAllowed > now || (lastAttempted > now - SYNC_LOCK_MS && !health.lastSuccessAt)) {
    const [cached, channel] = await Promise.all([readCachedVideos(channelId), readCachedChannel(channelId)]);
    return { configured: true, channelId, channel, videos: cached.slice(0, maxResults), playlists: health.cachedPlaylists, stale: true, error: health.lastError ?? 'YouTube sync is temporarily throttled.', errorCode: health.status === 'quota_exceeded' ? 'quota_exceeded' : 'unknown' };
  }

  const attemptAt = new Date().toISOString();
  const syncLockState = buildYoutubeSyncAttemptState({
    channelId,
    attemptedAt: attemptAt,
    nextAllowedSyncAt: new Date(now + SYNC_LOCK_MS).toISOString(),
    lastSuccessAt: health.lastSuccessAt,
    cachedPlaylists: health.cachedPlaylists,
  });
  const claimAcquired = await claimYoutubeSyncAttempt({
    expectedUpdatedAt: health.updatedAt,
    update: async () => {
      const { data, error } = await supabase
        .from('youtube_sync_state')
        .update(syncLockState)
        .eq('id', 1)
        .eq('updated_at', health.updatedAt)
        .select('id')
        .maybeSingle();
      return { data, error };
    },
    insert: async () => {
      const { data, error } = await supabase
        .from('youtube_sync_state')
        .insert(syncLockState)
        .select('id')
        .maybeSingle();
      return { data, error };
    },
  });
  if (!claimAcquired) {
    const [cached, channel] = await Promise.all([readCachedVideos(channelId), readCachedChannel(channelId)]);
    return {
      configured: true,
      channelId,
      channel,
      videos: cached.slice(0, maxResults),
      playlists: health.cachedPlaylists,
      stale: true,
      error: 'YouTube sync is already in progress.',
      errorCode: 'unknown',
    };
  }

  try {
    const [videosResponse, playlistsResponse, channelResponse] = await Promise.all([
      youtubeFetch<YoutubeListResponse<YoutubeSearchItem>>('search', { part: 'snippet', channelId, maxResults, order: 'date', type: 'video' }),
      youtubeFetch<YoutubeListResponse<YoutubePlaylistItem>>('playlists', { part: 'snippet,contentDetails', channelId, maxResults: Math.min(maxResults, 25) }),
      youtubeFetch<YoutubeListResponse<YoutubeChannelItem>>('channels', { part: 'snippet,statistics', id: channelId }),
    ]);

    const syncedAt = new Date().toISOString();
    const videoRows = (videosResponse.items ?? []).flatMap((item) => {
      const id = item.id.videoId;
      if (!id) return [];
      return [{ video_id: id, channel_id: channelId, title: item.snippet.title, description: item.snippet.description ?? '', thumbnail_url: pickThumbnail(item.snippet), published_at: item.snippet.publishedAt ?? null, video_url: `https://www.youtube.com/watch?v=${id}`, synced_at: syncedAt }];
    });
    if (videoRows.length > 0) {
      const { error } = await supabase.from('youtube_feed_cache').upsert(videoRows, { onConflict: 'video_id' });
      if (error) throw error;
      // A listing that returned videos is the only kind that may lead to a prune; an empty one is
      // indistinguishable from a broken response, and cannot-tell is not gone.
      await pruneUnservedCachedVideos(channelId, new Set(videoRows.map((row) => row.video_id))).catch((error) => {
        console.warn('[youtube] feed prune skipped:', safeYoutubeErrorMessage(error));
      });
    }

    const channelItem = channelResponse.items?.[0];
    const channelProfile = channelItem ? {
      platform: 'youtube',
      external_id: channelId,
      handle: channelItem.snippet?.customUrl ?? null,
      name: channelItem.snippet?.title ?? 'ZIKR | ذِكرٌ',
      description: channelItem.snippet?.description ?? '',
      category: 'media',
      avatar_url: channelItem.snippet?.thumbnails?.high?.url ?? channelItem.snippet?.thumbnails?.default?.url ?? null,
      page_url: channelItem.snippet?.customUrl ? `https://www.youtube.com/${channelItem.snippet.customUrl.replace(/^\//, '')}` : `https://www.youtube.com/channel/${channelId}`,
      subscribers_count: channelItem.statistics?.subscriberCount ? Number(channelItem.statistics.subscriberCount) : null,
      view_count: channelItem.statistics?.viewCount ? Number(channelItem.statistics.viewCount) : null,
      video_count: channelItem.statistics?.videoCount ? Number(channelItem.statistics.videoCount) : null,
      synced_at: syncedAt,
      status: 'ok',
      last_error: null,
    } : null;
    if (channelProfile) {
      const { error: profileError } = await supabase.from('social_platform_profiles').upsert(channelProfile, { onConflict: 'platform' });
      if (profileError) throw profileError;
    }

    // Watch time is not in the Data API, so the channel's analytics snapshot is refreshed
    // alongside the feed. The call never throws, so a failed pull cannot fail the sync.
    await syncYoutubeAnalyticsSnapshot();

    const videos = await readCachedVideos(channelId);
    const channel = toYoutubeChannel(channelProfile);
    const playlists: YoutubePlaylist[] = (playlistsResponse.items ?? []).map((item) => ({ id: item.id, title: item.snippet.title, description: item.snippet.description ?? '', thumbnailUrl: pickThumbnail(item.snippet), itemCount: item.contentDetails?.itemCount ?? null }));
    const { error: successStateError } = await supabase
      .from('youtube_sync_state')
      .update({ status: 'ok', last_attempted_at: attemptAt, last_success_at: syncedAt, next_allowed_sync_at: new Date(Date.now() + CACHE_TTL_MS).toISOString(), last_error: null, playlists })
      .eq('id', 1)
      .eq('channel_id', channelId)
      .eq('last_attempted_at', attemptAt);
    if (successStateError) throw successStateError;
    return { configured: true, channelId, channel, videos: videos.slice(0, maxResults), playlists, stale: false };
  } catch (error) {
    const errorCode = getYoutubeErrorCode(error);
    const cooldown = errorCode === 'quota_exceeded' ? QUOTA_COOLDOWN_MS : ERROR_COOLDOWN_MS;
    const message = safeYoutubeErrorMessage(error);
    await supabase
      .from('youtube_sync_state')
      .update({ status: errorCode === 'quota_exceeded' ? 'quota_exceeded' : 'error', next_allowed_sync_at: new Date(Date.now() + cooldown).toISOString(), last_error: errorCode === 'quota_exceeded' ? 'YouTube API quota is temporarily exhausted.' : message.slice(0, 500) })
      .eq('id', 1)
      .eq('channel_id', channelId)
      .eq('last_attempted_at', attemptAt);
    const [cached, channel] = await Promise.all([readCachedVideos(channelId), readCachedChannel(channelId)]);
    return { configured: true, channelId, channel, videos: cached.slice(0, maxResults), playlists: health.cachedPlaylists, stale: cached.length > 0 || health.cachedPlaylists.length > 0, error: errorCode === 'quota_exceeded' ? 'YouTube API quota is temporarily exhausted; cached content remains available.' : message, errorCode };
  }
}

const YOUTUBE_PUBLIC_FEED_URL = 'https://www.youtube.com/feeds/videos.xml';

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export type YoutubePublicFeedEntry = {
  videoId: string;
  title: string;
  publishedAt: string | null;
  thumbnailUrl: string | null;
};

/**
 * Read the channel's public Atom feed. No credential is involved, and it carries
 * the latest videos with their ids, titles, publish times and thumbnails, which is
 * everything youtube_feed_cache stores for the /videos block.
 */
export function parseYoutubePublicFeed(xml: string): YoutubePublicFeedEntry[] {
  const entries: YoutubePublicFeedEntry[] = [];
  for (const block of xml.split('<entry>').slice(1)) {
    const videoId = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(block)?.[1]?.trim();
    if (!videoId) continue;
    const title = /<title>([\s\S]*?)<\/title>/.exec(block)?.[1] ?? '';
    const publishedAt = /<published>([^<]+)<\/published>/.exec(block)?.[1]?.trim() ?? null;
    const thumbnailUrl = /<media:thumbnail[^>]*url="([^"]+)"/.exec(block)?.[1] ?? null;
    entries.push({ videoId, title: decodeXmlEntities(title.trim()), publishedAt, thumbnailUrl });
  }
  return entries;
}

export async function syncYoutubeFeedFromPublicFeed(maxResults = 24): Promise<YoutubeChannelFeed> {
  const { YOUTUBE_CHANNEL_ID } = getServerEnv();
  if (!YOUTUBE_CHANNEL_ID) return { configured: false, channelId: null, channel: null, videos: [], playlists: [], error: 'YouTube is not configured.' };

  const channelId = await resolveYoutubeChannelId(YOUTUBE_CHANNEL_ID);
  const supabase = createAdminClient();
  const health = await readSyncHealth(channelId);
  const now = Date.now();
  const nextAllowed = health.nextAllowedSyncAt ? new Date(health.nextAllowedSyncAt).getTime() : 0;
  if (nextAllowed > now) {
    const [cached, channel] = await Promise.all([readCachedVideos(channelId), readCachedChannel(channelId)]);
    return { configured: true, channelId, channel, videos: cached.slice(0, maxResults), playlists: health.cachedPlaylists, stale: true };
  }

  const attemptAt = new Date().toISOString();
  const syncLockState = buildYoutubeSyncAttemptState({
    channelId,
    attemptedAt: attemptAt,
    nextAllowedSyncAt: new Date(now + SYNC_LOCK_MS).toISOString(),
    lastSuccessAt: health.lastSuccessAt,
    cachedPlaylists: health.cachedPlaylists,
  });
  const claimAcquired = await claimYoutubeSyncAttempt({
    expectedUpdatedAt: health.updatedAt,
    update: async () => {
      const { data, error } = await supabase
        .from('youtube_sync_state')
        .update(syncLockState)
        .eq('id', 1)
        .eq('updated_at', health.updatedAt)
        .select('id')
        .maybeSingle();
      return { data, error };
    },
    insert: async () => {
      const { data, error } = await supabase.from('youtube_sync_state').insert(syncLockState).select('id').maybeSingle();
      return { data, error };
    },
  });
  if (!claimAcquired) {
    const [cached, channel] = await Promise.all([readCachedVideos(channelId), readCachedChannel(channelId)]);
    return { configured: true, channelId, channel, videos: cached.slice(0, maxResults), playlists: health.cachedPlaylists, stale: true, error: 'YouTube sync is already in progress.', errorCode: 'unknown' };
  }

  // What the cache already holds, so a copy that is older than it can be refused instead of stored.
  const cachedBeforeSync = await readCachedVideos(channelId);
  let newestCachedAt: number | null = null;
  for (const video of cachedBeforeSync) {
    const at = video.publishedAt ? Date.parse(video.publishedAt) : NaN;
    if (Number.isFinite(at) && (newestCachedAt === null || at > newestCachedAt)) newestCachedAt = at;
  }

  try {
    const response = await fetch(`${YOUTUBE_PUBLIC_FEED_URL}?channel_id=${encodeURIComponent(channelId)}`, {
      headers: { 'user-agent': 'zikr-site/1.0 (+https://zikrmediaofficial.dpdns.org)' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`YouTube public feed responded ${response.status}.`);
    const entries = parseYoutubePublicFeed(await response.text());
    if (entries.length === 0) throw new Error('YouTube public feed returned no entries.');
    const olderThanCache = describeOlderThanCache(entries, newestCachedAt);
    if (olderThanCache) throw new Error(`YouTube public feed served a copy older than the cache: ${olderThanCache}.`);

    const syncedAt = new Date().toISOString();
    const videoRows = entries.map((entry) => ({
      video_id: entry.videoId,
      channel_id: channelId,
      title: entry.title,
      description: '',
      thumbnail_url: entry.thumbnailUrl,
      published_at: entry.publishedAt,
      video_url: `https://www.youtube.com/watch?v=${entry.videoId}`,
      synced_at: syncedAt,
    }));
    const { error: cacheError } = await supabase.from('youtube_feed_cache').upsert(videoRows, { onConflict: 'video_id' });
    if (cacheError) throw cacheError;

    const { error: successStateError } = await supabase
      .from('youtube_sync_state')
      .update({
        status: 'ok',
        last_attempted_at: attemptAt,
        last_success_at: syncedAt,
        next_allowed_sync_at: new Date(Date.now() + CACHE_TTL_MS).toISOString(),
        last_error: null,
      })
      .eq('id', 1)
      .eq('channel_id', channelId)
      .eq('last_attempted_at', attemptAt);
    if (successStateError) throw successStateError;

    const [videos, channel] = await Promise.all([readCachedVideos(channelId), readCachedChannel(channelId)]);
    // Fresh sync, but a channel that has not published in hours is stale to a reader whatever the
    // fetch returned, and saying so is the difference between "current" and "we last heard this".
    const freshness = describeFeedFreshness(entries, Date.now());
    return { configured: true, channelId, channel, videos: videos.slice(0, maxResults), playlists: health.cachedPlaylists, stale: freshness !== null, error: freshness ?? undefined };
  } catch (error) {
    const message = safeYoutubeErrorMessage(error);
    await supabase
      .from('youtube_sync_state')
      .update({
        status: 'error',
        next_allowed_sync_at: new Date(Date.now() + ERROR_COOLDOWN_MS).toISOString(),
        last_error: message.slice(0, 500),
      })
      .eq('id', 1)
      .eq('channel_id', channelId)
      .eq('last_attempted_at', attemptAt);
    const [cached, channel] = await Promise.all([readCachedVideos(channelId), readCachedChannel(channelId)]);
    return { configured: true, channelId, channel, videos: cached.slice(0, maxResults), playlists: health.cachedPlaylists, stale: cached.length > 0, error: message, errorCode: 'unknown' };
  }
}
