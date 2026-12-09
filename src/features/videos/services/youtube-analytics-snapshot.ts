import { getServerEnv } from '@/lib/env';
import { supabaseServerAdminRequest } from '@/lib/supabase/admin-rest';
import { getYouTubeRefreshToken } from '@/features/social/services/youtube-oauth-credentials';

/**
 * Channel watch time, which the Data API does not expose and the subscriber and view
 * counts cannot stand in for. The channel's own credential already carries
 * yt-analytics.readonly, so this runs inside the app's existing YouTube sync: the
 * snapshot lands in site_settings, which keeps it out of the schema.
 */
export const ANALYTICS_SNAPSHOT_KEY = 'youtube_analytics_snapshot';
const ANALYTICS_ENDPOINT = 'https://youtubeanalytics.googleapis.com/v2/reports';
const SNAPSHOT_MAX_AGE_MS = 20 * 60 * 60 * 1000;

export type YoutubeAnalyticsSnapshot = {
  capturedAt: string;
  periodStart: string;
  periodEnd: string;
  watchHours: number;
  views: number;
  averageViewMinutes: number;
  subscriberCount: number | null;
};

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The 365-day window YouTube itself measures the 4,000-hour threshold over. */
export function buildAnalyticsWindow(now: Date): { startDate: string; endDate: string } {
  const end = new Date(now.getTime());
  const start = new Date(now.getTime() - 364 * 24 * 60 * 60 * 1000);
  return { startDate: isoDay(start), endDate: isoDay(end) };
}

export function buildAnalyticsReportPath(window: { startDate: string; endDate: string }): string {
  const params = new URLSearchParams({
    ids: 'channel==MINE',
    startDate: window.startDate,
    endDate: window.endDate,
    metrics: 'estimatedMinutesWatched,views,averageViewDuration',
  });
  return `${ANALYTICS_ENDPOINT}?${params.toString()}`;
}

/** Reads YouTube's column layout instead of assuming a fixed order. */
export function summarizeAnalyticsReport(
  payload: unknown,
  window: { startDate: string; endDate: string },
  capturedAt: string,
): YoutubeAnalyticsSnapshot | null {
  const body = payload as { columnHeaders?: Array<{ name?: string }>; rows?: Array<Array<number>> } | null;
  const headers = Array.isArray(body?.columnHeaders) ? body!.columnHeaders! : [];
  const row = Array.isArray(body?.rows) ? body!.rows![0] : null;
  if (!row || headers.length === 0) return null;
  const value = (name: string): number => {
    const index = headers.findIndex((header) => header?.name === name);
    if (index < 0) return 0;
    const cell = Number(row[index]);
    return Number.isFinite(cell) ? cell : 0;
  };
  const minutesWatched = value('estimatedMinutesWatched');
  return {
    capturedAt,
    periodStart: window.startDate,
    periodEnd: window.endDate,
    watchHours: Math.round((minutesWatched / 60) * 10) / 10,
    views: Math.round(value('views')),
    averageViewMinutes: Math.round(value('averageViewDuration') / 6) / 10,
    subscriberCount: null,
  };
}

async function readStoredSnapshot(): Promise<YoutubeAnalyticsSnapshot | null> {
  const rows = await supabaseServerAdminRequest<Array<{ value?: unknown }>>(
    `/rest/v1/site_settings?select=value&key=eq.${ANALYTICS_SNAPSHOT_KEY}&limit=1`,
  );
  const value = Array.isArray(rows) ? rows[0]?.value : null;
  if (!value || typeof value !== 'object') return null;
  const snapshot = value as Partial<YoutubeAnalyticsSnapshot>;
  return typeof snapshot.capturedAt === 'string' ? (snapshot as YoutubeAnalyticsSnapshot) : null;
}

async function writeSnapshot(snapshot: YoutubeAnalyticsSnapshot): Promise<void> {
  await supabaseServerAdminRequest('/rest/v1/site_settings?on_conflict=key', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([{ key: ANALYTICS_SNAPSHOT_KEY, value: snapshot }]),
  });
}

async function accessToken(): Promise<string | null> {
  const { YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET } = getServerEnv();
  const refreshToken = await getYouTubeRefreshToken();
  if (!YOUTUBE_CLIENT_ID || !YOUTUBE_CLIENT_SECRET || !refreshToken) return null;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: YOUTUBE_CLIENT_ID,
      client_secret: YOUTUBE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) return null;
  const payload = (await response.json().catch(() => ({}))) as { access_token?: string };
  return payload.access_token ?? null;
}

/**
 * Refreshes the channel snapshot when the stored one is stale. Never throws: a failed
 * analytics pull must not fail the feed sync that calls it.
 */
export async function syncYoutubeAnalyticsSnapshot(now = new Date()): Promise<YoutubeAnalyticsSnapshot | null> {
  try {
    const stored = await readStoredSnapshot();
    if (stored && now.getTime() - new Date(stored.capturedAt).getTime() < SNAPSHOT_MAX_AGE_MS) return stored;
    const token = await accessToken();
    if (!token) return stored;
    const window = buildAnalyticsWindow(now);
    const response = await fetch(buildAnalyticsReportPath(window), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return stored;
    const snapshot = summarizeAnalyticsReport(await response.json().catch(() => null), window, now.toISOString());
    if (!snapshot) return stored;
    await writeSnapshot(snapshot);
    return snapshot;
  } catch (error) {
    console.error('[youtube-analytics] snapshot refresh failed:', error instanceof Error ? error.message : error);
    return null;
  }
}
