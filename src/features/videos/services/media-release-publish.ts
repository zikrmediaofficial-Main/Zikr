/**
 * Put generated media on this repository's media release instead of a metered delivery account.
 *
 * Cloudinary's free plan reached its credit ceiling on 2026-12-20, and the factory worker was still
 * uploading every newly rendered film there: six films between 08:03Z and 08:34Z that morning, each
 * one a metered master and a reader-facing res.cloudinary.com URL. The release is public, answers
 * range requests so a player can stream from it, needs no billing account, and is the same
 * destination the episode-film path and the archive use.
 *
 * This module owns only the transport: find or create the release, upload one asset, verify the URL
 * is ours and the byte count matches. Callers decide what a failure means - the factory keeps
 * publishing on the old host rather than holding a film that is ready to go out.
 */
import { MEDIA_RELEASE_HOST, MEDIA_RELEASE_PATH_PREFIX } from "./video-media-contract";

export const MEDIA_RELEASE_TAG = "media-archive-2026-12-20";
export const MEDIA_RELEASE_REPO = "zikrmediaofficial-Main/Zikr";

export type MediaReleaseAsset = {
  name: string;
  url: string;
  bytes: number;
};

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: "Bearer " + token,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    // GitHub refuses a REST call with no User-Agent, and Node's fetch does not always send one.
    "User-Agent": "ZIKR-media-release",
  };
}

/**
 * What a film records on itself when the release upload fails and it goes to Cloudinary instead.
 *
 * The fallback is deliberate - a ready film must not be held because the release is briefly
 * unreachable - but it must not be silent. A warning in a run log is how fifty films end up on the
 * metered account with nobody able to say which of them were meant for the release, so the reason
 * is written onto the catalog row beside the URL it explains.
 */
export type MediaFallbackRecord = { host: "cloudinary"; reason: string; at: string };

export function mediaFallbackRecord(reason: unknown, at: string = new Date().toISOString()): MediaFallbackRecord {
  const text = reason instanceof Error ? reason.message : String(reason ?? "");
  return {
    host: "cloudinary",
    reason: text.trim().slice(0, 500) || "the release upload failed without a message",
    at,
  };
}

/** What a stored film says about where its bytes went. */
export type StoredGeneratedFilm = {
  secureUrl: string;
  bytes: number;
  posterUrl: string | null;
  releaseFallback: MediaFallbackRecord | null;
};

/**
 * Store one rendered film: the release first, Cloudinary only if the release fails.
 *
 * The order is the point. Until now the worker uploaded to Cloudinary first, unconditionally, and
 * then tried the release - so every film was POSTed to the metered account before anything else
 * happened, and a failure there threw before the release was ever attempted. That made Cloudinary a
 * prerequisite and the release an upgrade, which is why the archive kept refilling while the code
 * was said to have moved to the release. Now the release is the prerequisite and Cloudinary is the
 * fallback, and an environment with no Cloudinary credentials at all can still store a film.
 *
 * The uploaders are passed in rather than imported so the order and the fallback record are
 * testable without a network, a Cloudinary account or a repository token.
 */
/**
 * The release is the only destination, and a film that cannot reach it is not stored.
 *
 * Until 2027-01-01 a failed release upload fell back to Cloudinary, and that fallback is how the metered
 * account went over its limit while every run reported success: the film was stored, the row was written,
 * and the only sign was one console.error in a log nobody read. The account's own balance is the bill for
 * that silence. There is no second host now: a release failure is a MediaReleaseStorageError carrying the
 * release's own reason, and the row says it.
 *
 * `releaseFallback` stays on the stored shape because it is a key in records already written, and reading
 * an old row is not the same as writing a new one. It is null on every film stored from now on.
 */
export class MediaReleaseStorageError extends Error {
  /** The release's own words, so the row carries the cause rather than a summary of it. */
  readonly reason: string;
  constructor(reason: string) {
    super("the media release did not take the film: " + reason);
    this.name = "MediaReleaseStorageError";
    this.reason = reason;
  }
}

export async function storeGeneratedFilm(input: {
  uploadToRelease: () => Promise<{ videoUrl: string; posterUrl: string | null; bytes: number }>;
}): Promise<StoredGeneratedFilm> {
  try {
    const released = await input.uploadToRelease();
    return {
      secureUrl: released.videoUrl,
      bytes: released.bytes,
      posterUrl: released.posterUrl,
      releaseFallback: null,
    };
  } catch (error) {
    throw new MediaReleaseStorageError(error instanceof Error ? error.message : String(error));
  }
}

export function isMediaReleaseAssetUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" &&
      parsed.hostname === MEDIA_RELEASE_HOST &&
      parsed.pathname.startsWith(MEDIA_RELEASE_PATH_PREFIX);
  } catch {
    return false;
  }
}

async function releaseIdFor(token: string, repo: string, tag: string): Promise<number> {
  const headers = githubHeaders(token);
  const api = "https://api.github.com/repos/" + repo;
  const lookup = await fetch(api + "/releases/tags/" + encodeURIComponent(tag), { headers });
  if (lookup.ok) {
    const found = await lookup.json() as { id?: number };
    if (typeof found.id === "number") return found.id;
    throw new Error("Media release " + tag + " has no id.");
  }
  if (lookup.status !== 404) {
    throw new Error("Could not read media release " + tag + " (HTTP " + lookup.status + ").");
  }
  const created = await fetch(api + "/releases", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({
      tag_name: tag,
      name: "Media archive",
      body: "Every film master the platform serves, so no view is billed to a metered delivery account.",
    }),
  });
  if (!created.ok) {
    throw new Error("Could not create media release " + tag + " (HTTP " + created.status + ").");
  }
  const payload = await created.json() as { id?: number };
  if (typeof payload.id !== "number") throw new Error("Media release " + tag + " came back without an id.");
  return payload.id;
}

/**
 * Upload one asset to the media release and return its public URL.
 *
 * An asset that already exists is read back rather than replaced: a film that has been approved on
 * a hash must not quietly change bytes underneath its approval.
 */
export async function uploadMediaReleaseAsset(options: {
  token: string;
  name: string;
  bytes: Uint8Array;
  contentType: string;
  repo?: string;
  tag?: string;
}): Promise<MediaReleaseAsset> {
  const repo = options.repo ?? MEDIA_RELEASE_REPO;
  const tag = options.tag ?? MEDIA_RELEASE_TAG;
  const headers = githubHeaders(options.token);
  const api = "https://api.github.com/repos/" + repo;
  const releaseId = await releaseIdFor(options.token, repo, tag);
  const size = options.bytes.byteLength;
  if (size <= 0) throw new Error("Refusing to upload an empty asset to the media release.");

  const uploadUrl =
    "https://uploads.github.com/repos/" + repo + "/releases/" + releaseId +
    "/assets?name=" + encodeURIComponent(options.name);
  // A Blob part has to be an ArrayBuffer or a view over one; `Uint8Array` alone does not say which
  // buffer the caller handed us, so the body is copied into a plain ArrayBuffer of its own.
  const bodyBytes = new ArrayBuffer(size);
  new Uint8Array(bodyBytes).set(options.bytes);
  const response = await fetch(uploadUrl, {
    method: "POST",
    headers: { ...headers, "Content-Type": options.contentType },
    body: new Blob([bodyBytes], { type: options.contentType }),
  });
  let payload = await response.json().catch(() => null) as
    { browser_download_url?: string; size?: number; errors?: Array<{ code?: string }> } | null;

  const conflicts = Array.isArray(payload?.errors) && payload.errors.some(error => error.code === "already_exists");
  if (response.status === 422 && conflicts) {
    const listed = await fetch(api + "/releases/" + releaseId + "/assets?per_page=100", { headers });
    const assets = await listed.json().catch(() => null) as Array<{ name?: string; browser_download_url?: string; size?: number }> | null;
    const found = Array.isArray(assets) ? assets.find(asset => asset.name === options.name) : null;
    if (!found) {
      throw new Error("The media release refuses the name " + options.name + " and holds no asset by it.");
    }
    payload = found;
  } else if (!response.ok) {
    throw new Error("Media release upload failed (HTTP " + response.status + "): " + JSON.stringify(payload).slice(0, 300));
  }

  const url = payload?.browser_download_url ?? "";
  if (!isMediaReleaseAssetUrl(url)) {
    throw new Error("The media release returned an unexpected URL: " + String(url));
  }
  if (typeof payload?.size === "number" && payload.size !== size) {
    throw new Error("The media release holds " + payload.size + " bytes where the upload had " + size + ".");
  }
  return { name: options.name, url, bytes: size };
}
