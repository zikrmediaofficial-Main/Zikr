/**
 * Posting a film to TikTok.
 *
 * TikTok will not pull from a host it has not verified, and our media host is not
 * a verified URL prefix, so the bytes are uploaded in chunks against the upload
 * URL TikTok hands back. The flow is: refresh the access token, ask the creator
 * info (which decides the privacy level and the length cap), initialise the post,
 * PUT the chunks, then poll the status until TikTok finishes processing.
 *
 * An unaudited app is forced to private viewing by TikTok regardless of what we
 * ask for, so a private result is the expected outcome until their review passes.
 */
export const TIKTOK_API = "https://open.tiktokapis.com";
export const TIKTOK_MAX_CAPTION = 2200;
export const TIKTOK_CHUNK_BYTES = 10 * 1024 * 1024;
const MIN_CHUNK_BYTES = 5 * 1024 * 1024;
const MAX_CHUNK_BYTES = 64 * 1024 * 1024;

export type TikTokPrivacy = "PUBLIC_TO_EVERYONE" | "MUTUAL_FOLLOW_FRIENDS" | "SELF_ONLY";

export function tiktokCaption(text: string): string {
  const trimmed = (text ?? "").trim();
  return trimmed.length <= TIKTOK_MAX_CAPTION ? trimmed : trimmed.slice(0, TIKTOK_MAX_CAPTION);
}

/** TikTok wants 5–64 MB chunks and an even split; a single chunk under 5 MB is allowed. */
export function planChunks(totalBytes: number): { chunkSize: number; count: number } {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) throw new Error("TikTok upload needs a non-empty file");
  if (totalBytes < MIN_CHUNK_BYTES) return { chunkSize: totalBytes, count: 1 };
  const count = Math.ceil(totalBytes / TIKTOK_CHUNK_BYTES);
  const chunkSize = Math.ceil(totalBytes / count);
  if (chunkSize > MAX_CHUNK_BYTES) throw new Error("TikTok upload exceeds the 64 MB chunk ceiling");
  return { chunkSize, count };
}

export function pickPrivacy(allowed: readonly string[]): TikTokPrivacy {
  // SELF_ONLY is what an unaudited app gets anyway; asking for it keeps the
  // request honest about what will actually happen.
  if (allowed.includes("SELF_ONLY")) return "SELF_ONLY";
  if (allowed.includes("MUTUAL_FOLLOW_FRIENDS")) return "MUTUAL_FOLLOW_FRIENDS";
  return "PUBLIC_TO_EVERYONE";
}

export type TikTokRefreshResult =
  | { ok: true; accessToken: string; refreshToken: string; expiresIn: number }
  | { ok: false; error: string };

export async function refreshTikTokAccessToken(input: {
  clientKey: string;
  clientSecret: string;
  refreshToken: string;
  fetchImpl?: typeof fetch;
}): Promise<TikTokRefreshResult> {
  const body = new URLSearchParams({
    client_key: input.clientKey,
    client_secret: input.clientSecret,
    grant_type: "refresh_token",
    refresh_token: input.refreshToken,
  });
  const response = await (input.fetchImpl ?? fetch)(`${TIKTOK_API}/v2/oauth/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" },
    body: body.toString(),
  });
  const text = await response.text();
  let parsed: { access_token?: string; refresh_token?: string; expires_in?: number; error?: string; error_description?: string };
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: `token endpoint returned non-JSON: ${text.slice(0, 160)}` };
  }
  if (!parsed.access_token || !parsed.refresh_token) {
    return { ok: false, error: `${parsed.error ?? "refresh_failed"}: ${parsed.error_description ?? text.slice(0, 160)}` };
  }
  return {
    ok: true,
    accessToken: parsed.access_token,
    refreshToken: parsed.refresh_token,
    expiresIn: typeof parsed.expires_in === "number" ? parsed.expires_in : 0,
  };
}

async function tiktokJson<T>(path: string, accessToken: string, body: unknown, fetchImpl: typeof fetch = fetch): Promise<T> {
  const response = await fetchImpl(`${TIKTOK_API}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify(body),
  });
  return (await response.json()) as T;
}

export type TikTokCreatorInfo = {
  privacy_level_options?: string[];
  max_video_post_duration_sec?: number;
  comment_disabled?: boolean;
  duet_disabled?: boolean;
  stitch_disabled?: boolean;
};

export async function queryCreatorInfo(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<TikTokCreatorInfo> {
  const parsed = await tiktokJson<{ data?: TikTokCreatorInfo; error?: { code?: string; message?: string } }>(
    "/v2/post/publish/creator_info/query/",
    accessToken,
    {},
    fetchImpl,
  );
  if (parsed.error?.code && parsed.error.code !== "ok") {
    throw new Error(`creator info refused: ${parsed.error.code} ${parsed.error.message ?? ""}`.trim());
  }
  return parsed.data ?? {};
}

export type TikTokInitResult = { publishId: string; uploadUrl: string };

export async function initVideoPost(input: {
  accessToken: string;
  caption: string;
  totalBytes: number;
  privacy: TikTokPrivacy;
  disableComment?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<TikTokInitResult> {
  const { chunkSize, count } = planChunks(input.totalBytes);
  const parsed = await tiktokJson<{
    data?: { publish_id?: string; upload_url?: string };
    error?: { code?: string; message?: string };
  }>(
    "/v2/post/publish/video/init/",
    input.accessToken,
    {
      post_info: {
        title: tiktokCaption(input.caption),
        privacy_level: input.privacy,
        disable_comment: input.disableComment ?? false,
        disable_duet: false,
        disable_stitch: false,
      },
      source_info: { source: "FILE_UPLOAD", video_size: input.totalBytes, chunk_size: chunkSize, total_chunk_count: count },
    },
    input.fetchImpl,
  );
  const publishId = parsed.data?.publish_id;
  const uploadUrl = parsed.data?.upload_url;
  if (!publishId || !uploadUrl) {
    throw new Error(`TikTok refused the post: ${parsed.error?.code ?? "unknown"} ${parsed.error?.message ?? ""}`.trim());
  }
  return { publishId, uploadUrl };
}

export async function uploadChunks(input: {
  uploadUrl: string;
  bytes: Uint8Array;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const { chunkSize, count } = planChunks(input.bytes.byteLength);
  for (let index = 0; index < count; index += 1) {
    const start = index * chunkSize;
    const end = Math.min(start + chunkSize, input.bytes.byteLength);
    const slice = input.bytes.subarray(start, end);
    const response = await (input.fetchImpl ?? fetch)(input.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": "video/mp4",
        "Content-Length": String(slice.byteLength),
        "Content-Range": `bytes ${start}-${end - 1}/${input.bytes.byteLength}`,
      },
      body: new Uint8Array(slice) as unknown as BodyInit,
    });
    if (!response.ok) {
      throw new Error(`TikTok chunk ${index + 1} of ${count} failed with ${response.status}`);
    }
  }
}

export type TikTokPostStatus = { status: string; failReason?: string; publiclyAvailablePostId?: string };

export async function fetchPostStatus(input: {
  accessToken: string;
  publishId: string;
  fetchImpl?: typeof fetch;
}): Promise<TikTokPostStatus> {
  const parsed = await tiktokJson<{
    data?: { status?: string; fail_reason?: string; publicaly_available_post_id?: string[] };
    error?: { code?: string; message?: string };
  }>("/v2/post/publish/status/fetch/", input.accessToken, { publish_id: input.publishId }, input.fetchImpl);
  const ids = parsed.data?.publicaly_available_post_id;
  return {
    status: parsed.data?.status ?? parsed.error?.code ?? "UNKNOWN",
    failReason: parsed.data?.fail_reason ?? parsed.error?.message,
    publiclyAvailablePostId: Array.isArray(ids) && ids.length > 0 ? String(ids[0]) : undefined,
  };
}

/**
 * The draft flow: the film is uploaded to the creator's TikTok inbox and they
 * finish the post in the app.
 *
 * It is a different scope (`video.upload`), a different endpoint, and a different
 * terminal state from Direct Post. It carries no caption, no privacy level and no
 * interaction settings, because those are chosen in TikTok's editing flow. The
 * only success it reports is `SEND_TO_USER_INBOX`: sent and waiting, not published.
 *
 * Until the app passes the Direct Post audit, this is the only path that can put a
 * film in front of anyone at all, and it is the one that leaves the final decision
 * with the account owner, which is what TikTok's guidelines ask for.
 */
export const TIKTOK_DRAFT_SCOPE = "video.upload";
export const TIKTOK_DRAFT_SENT_STATUS = "SEND_TO_USER_INBOX";

export async function initDraftUpload(input: {
  accessToken: string;
  totalBytes: number;
  fetchImpl?: typeof fetch;
}): Promise<TikTokInitResult> {
  const { chunkSize, count } = planChunks(input.totalBytes);
  const parsed = await tiktokJson<{
    data?: { publish_id?: string; upload_url?: string };
    error?: { code?: string; message?: string };
  }>(
    "/v2/post/publish/inbox/video/init/",
    input.accessToken,
    {
      source_info: {
        source: "FILE_UPLOAD",
        video_size: input.totalBytes,
        chunk_size: chunkSize,
        total_chunk_count: count,
      },
    },
    input.fetchImpl,
  );
  const publishId = parsed.data?.publish_id;
  const uploadUrl = parsed.data?.upload_url;
  if (!publishId || !uploadUrl) {
    throw new Error(`TikTok refused the draft: ${parsed.error?.code ?? "unknown"} ${parsed.error?.message ?? ""}`.trim());
  }
  return { publishId, uploadUrl };
}
