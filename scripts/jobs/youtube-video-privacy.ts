/**
 * Read, and optionally change, the privacy status of videos on the connected channel.
 *
 * This exists because a video went public with notdef Arabic on 2026-12-13 and there was no
 * way to inspect or withdraw it except by hand in the YouTube Studio. Reading is the default;
 * the only mutations it can perform are `private` and `unlisted`, both reversible, and both
 * named explicitly by the caller. It will not delete a video.
 *
 * Usage:
 *   tsx scripts/jobs/youtube-video-privacy.ts --ids=YWGLWNqouIY
 *   tsx scripts/jobs/youtube-video-privacy.ts --ids=YWGLWNqouIY --set-private
 *   tsx scripts/jobs/youtube-video-privacy.ts --ids=YWGLWNqouIY --set-unlisted
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (or the NEXT_PUBLIC_/service-role pair the other
 * workers use), YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET. The refresh token is read from
 * youtube_oauth_credentials, the same row the publisher uses.
 */

const API = "https://www.googleapis.com/youtube/v3";

function arg(name: string): string | null {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`));
  if (hit) return hit.slice(name.length + 3);
  return process.argv.includes(`--${name}`) ? "" : null;
}

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

async function supabase(path: string): Promise<unknown> {
  const url = env("SUPABASE_URL").replace(/\/$/, "") + path;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SERVICE_KEY?.trim();
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set.");
  const response = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!response.ok) throw new Error(`Supabase ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

async function accessToken(): Promise<string> {
  const rows = (await supabase(
    "/rest/v1/youtube_oauth_credentials?provider=eq.youtube&select=refresh_token,channel_id&limit=1",
  )) as Array<{ refresh_token?: string; channel_id?: string }>;
  const refreshToken = rows?.[0]?.refresh_token?.trim();
  if (!refreshToken) throw new Error("No YouTube refresh token is stored; the channel is not connected.");
  const body = new URLSearchParams({
    client_id: env("YOUTUBE_CLIENT_ID"),
    client_secret: env("YOUTUBE_CLIENT_SECRET"),
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const payload = (await response.json()) as { access_token?: string; error_description?: string };
  if (!response.ok || !payload.access_token) {
    throw new Error(`Token refresh failed: ${payload.error_description ?? response.status}`);
  }
  return payload.access_token;
}

type VideoItem = {
  id: string;
  snippet?: { title?: string; publishedAt?: string; channelTitle?: string };
  status?: { privacyStatus?: string; uploadStatus?: string; publishAt?: string };
  contentDetails?: { duration?: string };
};

function isoSeconds(duration: string | undefined): number | null {
  const match = duration?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
}

/**
 * The channel's own uploads playlist, which is the only listing that includes videos the
 * channel has set to private. `videos.list` answers for the ids you name and cannot enumerate,
 * so a private upload from an interrupted run is invisible to it. The uploads playlist id is
 * "UU" + the channel id with its "UC" prefix removed.
 */
async function listUploads(token: string, sinceIso: string | null): Promise<VideoItem[]> {
  const rows = (await supabase(
    "/rest/v1/youtube_oauth_credentials?provider=eq.youtube&select=channel_id&limit=1",
  )) as Array<{ channel_id?: string }>;
  const channelId = rows?.[0]?.channel_id?.trim();
  if (!channelId || !channelId.startsWith("UC")) throw new Error("No UC channel id is stored.");
  const uploads = "UU" + channelId.slice(2);
  const auth = { Authorization: `Bearer ${token}` };
  const collected: Array<{ id: string; publishedAt: string | null }> = [];
  let pageToken: string | undefined;
  let reachedSince = false;
  for (let page = 0; page < 10 && !reachedSince; page += 1) {
    const url = new URL(`${API}/playlistItems`);
    url.searchParams.set("part", "contentDetails");
    url.searchParams.set("playlistId", uploads);
    url.searchParams.set("maxResults", "50");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    const response = await fetch(url, { headers: auth });
    const payload = (await response.json()) as {
      items?: Array<{ contentDetails?: { videoId?: string; videoPublishedAt?: string } }>;
      nextPageToken?: string;
      error?: { message?: string };
    };
    if (!response.ok) throw new Error(`playlistItems failed: ${payload.error?.message ?? response.status}`);
    for (const item of payload.items ?? []) {
      const id = item.contentDetails?.videoId;
      const publishedAt = item.contentDetails?.videoPublishedAt ?? null;
      if (!id) continue;
      if (sinceIso && publishedAt && publishedAt < sinceIso) { reachedSince = true; continue; }
      collected.push({ id, publishedAt });
    }
    pageToken = payload.nextPageToken;
    if (!pageToken) break;
  }
  if (collected.length === 0) return [];
  const listed = await fetch(
    `${API}/videos?part=snippet,status,contentDetails&id=${collected.map((row) => row.id).join(",")}`,
    { headers: auth },
  );
  const detail = (await listed.json()) as { items?: VideoItem[]; error?: { message?: string } };
  if (!listed.ok) throw new Error(`videos.list failed: ${detail.error?.message ?? listed.status}`);
  return detail.items ?? [];
}

function describe(item: VideoItem): string {
  const seconds = isoSeconds(item.contentDetails?.duration);
  return JSON.stringify({
    id: item.id,
    title: item.snippet?.title ?? null,
    publishedAt: item.snippet?.publishedAt ?? null,
    privacyStatus: item.status?.privacyStatus ?? null,
    uploadStatus: item.status?.uploadStatus ?? null,
    duration: item.contentDetails?.duration ?? null,
    durationSeconds: seconds,
    isShortSized: seconds !== null && seconds <= 60,
  });
}

async function main(): Promise<void> {
  const setPrivate = arg("set-private") !== null;
  const setUnlisted = arg("set-unlisted") !== null;
  // One mutation, named explicitly: the caller says which status it wants and nothing else
  // can be reached from here. `delete` is still not a thing this script can do.
  const targetStatus = setUnlisted ? "unlisted" : setPrivate ? "private" : null;
  const since = arg("since");
  const token = await accessToken();
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  if (since !== null) {
    // Listing mode: every upload on the channel, private ones included, back to --since.
    const sinceIso = since ? new Date(since).toISOString() : null;
    const uploads = await listUploads(token, sinceIso);
    for (const item of uploads) console.log(describe(item));
    console.log(`listed ${uploads.length} upload(s)` + (sinceIso ? ` published at or after ${sinceIso}` : ""));
    return;
  }

  const ids = (arg("ids") ?? "").split(",").map((id) => id.trim()).filter(Boolean);
  if (ids.length === 0) throw new Error("Pass --ids=ID[,ID] or --since=ISO.");

  const listed = await fetch(`${API}/videos?part=snippet,status,contentDetails&id=${ids.join(",")}`, {
    headers: auth,
  });
  const payload = (await listed.json()) as { items?: VideoItem[]; error?: { message?: string } };
  if (!listed.ok) throw new Error(`videos.list failed: ${payload.error?.message ?? listed.status}`);

  const before = payload.items ?? [];
  // A vertical upload of 60 seconds or less is a Short; the API has no explicit flag.
  for (const item of before) console.log(describe(item));
  if (before.length === 0) console.log("no items returned for the given ids");

  if (!targetStatus) return;

  for (const item of before) {
    if (item.status?.privacyStatus === targetStatus) {
      console.log(JSON.stringify({ id: item.id, action: `already ${targetStatus}` }));
      continue;
    }
    const updated = await fetch(`${API}/videos?part=status`, {
      method: "PUT",
      headers: auth,
      body: JSON.stringify({ id: item.id, status: { privacyStatus: targetStatus } }),
    });
    const result = (await updated.json()) as VideoItem & { error?: { message?: string } };
    if (!updated.ok) throw new Error(`videos.update failed for ${item.id}: ${result.error?.message ?? updated.status}`);
    console.log(
      JSON.stringify({
        id: item.id,
        action: `set ${targetStatus}`,
        previous: item.status?.privacyStatus ?? null,
        now: result.status?.privacyStatus ?? null,
      }),
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
