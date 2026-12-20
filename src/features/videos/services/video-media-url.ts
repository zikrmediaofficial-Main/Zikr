import { MEDIA_RELEASE_HOST, isTrustedGeneratedMediaUrl } from "./video-media-contract";

const CLOUDINARY_VIDEO_HOST = "res.cloudinary.com";

/**
 * Only the trusted Cloudinary video delivery origin is accepted for server-side
 * social uploads. Queue rows are durable and admin-managed, so validating the
 * host here prevents a bad or compromised row from turning YouTube uploads into
 * arbitrary server-side HTTP fetches (including localhost and cloud metadata IPs).
 */
export function assertCloudinaryVideoUrl(
  videoUrl: string,
  target: string,
  cloudName: string | undefined = process.env.CLOUDINARY_CLOUD_NAME,
): string {
  let parsed: URL;
  try {
    parsed = new URL(videoUrl);
  } catch {
    throw new Error(target + " publishing requires an absolute Cloudinary video URL");
  }

  if (parsed.protocol !== "https:") {
    throw new Error(target + " publishing requires HTTPS media URLs");
  }
  // A master copied to our own GitHub release is as trusted as Cloudinary's, and it is the copy
  // that survives the metered account. Only the release host takes this path: a Cloudinary URL
  // still has to name the configured cloud below, so a foreign tenant is refused as before.
  if (parsed.hostname.toLowerCase() === MEDIA_RELEASE_HOST) {
    if (!isTrustedGeneratedMediaUrl(parsed)) {
      throw new Error(target + " publishing only accepts trusted Cloudinary video assets");
    }
    return parsed.toString();
  }
  if (
    parsed.hostname.toLowerCase() !== CLOUDINARY_VIDEO_HOST ||
    parsed.username ||
    parsed.password ||
    (parsed.port && parsed.port !== "443")
  ) {
    throw new Error(target + " publishing only accepts trusted Cloudinary video assets");
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (
    !cloudName?.trim() ||
    segments.length < 4 ||
    segments[0] !== cloudName.trim() ||
    segments[1] !== "video" ||
    segments[2] !== "upload"
  ) {
    throw new Error(target + " publishing requires a /video/upload asset from the configured Cloudinary cloud");
  }

  return parsed.toString();
}


/**
 * Detect a generated MP4 referenced by a pending social queue row.
 * Cloudinary transformation segments may appear before the version and public
 * ID, so the terminal filename is used for the generated "auto-" identity.
 */
export function isGeneratedCloudinaryVideoUrl(value: unknown, cloudName: string): boolean {
  if (typeof value !== "string" || !value.trim() || !cloudName.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    // A master copied to our own media release keeps the same "auto-" identity in its asset name,
    // so a queue row that points at the copy is still recognised as a generated film.
    if (parsed.hostname.toLowerCase() === MEDIA_RELEASE_HOST && isTrustedGeneratedMediaUrl(parsed)) {
      const fileName = (parsed.pathname.split("/").pop() ?? "").toLowerCase();
      const extensionIndex = fileName.lastIndexOf(".");
      if (extensionIndex <= 0) return false;
      return fileName.slice(extensionIndex + 1) === "mp4" && fileName.slice(0, extensionIndex).startsWith("auto-");
    }
    if (
      parsed.protocol !== "https:" ||
      parsed.hostname.toLowerCase() !== CLOUDINARY_VIDEO_HOST ||
      parsed.username ||
      parsed.password ||
      (parsed.port && parsed.port !== "443")
    ) {
      return false;
    }

    const segments = parsed.pathname.split("/").filter(Boolean);
    if (
      segments.length < 4 ||
      segments[0] !== cloudName ||
      segments[1] !== "video" ||
      segments[2] !== "upload"
    ) {
      return false;
    }

    const fileName = segments.at(-1) ?? "";
    const extensionIndex = fileName.lastIndexOf(".");
    if (extensionIndex <= 0) return false;
    const extension = fileName.slice(extensionIndex + 1).toLowerCase();
    const fileStem = fileName.slice(0, extensionIndex);
    return extension === "mp4" && fileStem.startsWith("auto-");
  } catch {
    return false;
  }
}


/**
 * Resolve the real first-frame poster for a Cloudinary-hosted generated video.
 * The image remains in Cloudinary; this does not create or persist a fake thumbnail.
 */
export const HOOK_FRAME_POSTER_SECONDS = 1.6;

export function isHookFramePosterEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return [env.VIDEO_THUMBNAIL_HOOK_FRAME_ENABLED, env.VIDEO_THUMBNAIL_HOOK_FRAME].some((v) => v === "true" || v === "1");
}

/**
 * Crop a poster for a 16:9 card.
 *
 * The generated frames are 1080x1920 portrait, so a 16:9 box that simply centres
 * one shows the middle 31% of it and cuts the hook line and the corner mark off
 * the top. Measured on the live shelf at 287x160, asking Cloudinary for a 16:9
 * fill from the top keeps the headline line and the mark on all four posters,
 * where the centred crop leaves fragments of them. Costs one transformation
 * component in the URL: no re-render, no upload.
 */
export const POSTER_CARD_CROP = "c_fill,ar_16:9,g_north";

/**
 * YouTube's own poster for a film that is also published there.
 *
 * Every published film carries a youtube_id, and i.ytimg.com serves that poster from YouTube's
 * own cache at no cost to anyone. The card used to ask Cloudinary for a frame of the master
 * instead: one image transformation, one delivery, on a metered free plan whose delivery credits
 * are nearly spent, for an image YouTube already has. A row with no id keeps its stored poster,
 * which is the only case where asking Cloudinary for a frame is still the right answer.
 *
 * hqdefault rather than maxresdefault: hqdefault always exists, and maxresdefault is missing on
 * older uploads, where the browser draws a broken image instead of a poster. hqdefault is 4:3 and
 * letterboxed; the card crops to 16:9 with object-cover, so the bars fall outside the box.
 */
export function youtubeThumbnailFor(youtubeId: string | null | undefined): string | null {
  const id = typeof youtubeId === 'string' ? youtubeId.trim() : '';
  if (!id || !/^[A-Za-z0-9_-]{6,32}$/.test(id)) return null;
  return 'https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/hqdefault.jpg';
}

/**
 * Move a stored Cloudinary first-frame poster to the hook frame.
 *
 * Every generated video fades in from black, so the frame Cloudinary serves for
 * so_0 is a black rectangle: measured on the four videos the home shelf shows
 * today, so_0 has a mean luminance of 0.0 to 0.1 against 27.8 to 52.6 at 1.6s.
 * The stored thumbnail_url already points at so_0, so the shelf can be fixed
 * without re-rendering or re-uploading anything: same asset, a different second.
 */
export function hookFramePoster(posterUrl: string | null | undefined): string | null {
  if (typeof posterUrl !== "string" || !posterUrl.trim()) return null;
  if (!posterUrl.includes("/video/upload/so_0/")) return posterUrl;
  return posterUrl.replace(
    "/video/upload/so_0/",
    "/video/upload/so_" + HOOK_FRAME_POSTER_SECONDS + "," + POSTER_CARD_CROP + "/",
  );
}

/**
 * Poster for a rendered video. Default is the first frame (so_0), which sits
 * inside the fade-in and is usually dark. With VIDEO_THUMBNAIL_HOOK_FRAME_ENABLED
 * it uses the frame at 1.6s, after the fade-in and while the opening hook line is
 * on screen, so the thumbnail carries the hook text. Same Cloudinary URL
 * validation as the default poster; no upload and no extra network call.
 */
export function resolveVideoPoster(videoUrl: string | null | undefined, env: Record<string, string | undefined> = process.env): string | null {
  const poster = resolveCloudinaryVideoPoster(videoUrl);
  if (!poster || !isHookFramePosterEnabled(env)) return poster;
  return poster.replace("/video/upload/so_0/", "/video/upload/so_" + HOOK_FRAME_POSTER_SECONDS + "/");
}

export function resolveCloudinaryVideoPoster(videoUrl: string | null | undefined): string | null {
  if (typeof videoUrl !== "string" || !videoUrl.trim()) return null;
  try {
    const parsed = new URL(videoUrl.trim());
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? "";
    if (
      parsed.protocol !== "https:" ||
      parsed.hostname.toLowerCase() !== CLOUDINARY_VIDEO_HOST ||
      parsed.username ||
      parsed.password ||
      (parsed.port && parsed.port !== "443") ||
      !cloudName
    ) return null;
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (segments.length < 5 || segments[0] !== cloudName || segments[1] !== "video" || segments[2] !== "upload") return null;
    if (!/\.(mp4|webm|mov|m4v)$/i.test(segments.at(-1) ?? "")) return null;
    const posterPath = parsed.pathname
      .replace("/video/upload/", "/video/upload/so_0/")
      .replace(/\.(mp4|webm|mov|m4v)$/i, ".jpg");
    return parsed.origin + posterPath;
  } catch {
    return null;
  }
}
