/**
 * What a queue row's video_url should be once the row is published.
 *
 * The public /videos hub renders "watch attached video" straight from a published row's
 * video_url (src/app/(ar)/videos/page.tsx). Rows are created with a Cloudinary delivery URL,
 * so every published post that still carried one handed readers a metered Cloudinary link -
 * the last reader-facing path back to an account whose credits are spent.
 *
 * Once the provider confirms a YouTube publication, the row's public link should be that
 * publication. The rule is deliberately narrow:
 *
 *  - only a res.cloudinary.com URL is replaced, because that is the leak this fixes;
 *  - a row that already points somewhere else (YouTube, Facebook, an article) keeps it;
 *  - a row with no confirmed YouTube id keeps what it has rather than being blanked, because
 *    a published post with no link is worse than one whose link still plays.
 */

export const YOUTUBE_WATCH_URL_PREFIX = "https://www.youtube.com/watch?v=";

const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;
const CLOUDINARY_DELIVERY_URL = /^https:\/\/res\.cloudinary\.com\//i;

function confirmedYoutubeRemoteId(youtubeResult: unknown): string | null {
  if (!youtubeResult || typeof youtubeResult !== "object") return null;
  const result = youtubeResult as { ok?: unknown; remoteId?: unknown; platform?: unknown };
  if (result.ok !== true) return null;
  // A result that names a different provider is not this row's playback source: a Facebook
  // publication that happens to carry a YouTube-looking id must not rewrite the row.
  if (typeof result.platform === "string" && result.platform.trim().toLowerCase() !== "youtube") return null;
  const remoteId = typeof result.remoteId === "string" ? result.remoteId.trim() : "";
  return YOUTUBE_VIDEO_ID.test(remoteId) ? remoteId : null;
}

/**
 * Returns the video_url to write alongside a published status, or null when the row must keep
 * whatever it already has.
 */
export function youtubeWatchUrlForPublishedQueueRow(
  currentVideoUrl: string | null | undefined,
  youtubeResult: unknown,
): string | null {
  const remoteId = confirmedYoutubeRemoteId(youtubeResult);
  if (!remoteId) return null;
  const current = typeof currentVideoUrl === "string" ? currentVideoUrl.trim() : "";
  if (!CLOUDINARY_DELIVERY_URL.test(current)) return null;
  return YOUTUBE_WATCH_URL_PREFIX + encodeURIComponent(remoteId);
}
