import type { Video } from "@/features/videos/types/videos";
import { isZikrOwnedMedia } from "./video-media-contract";

/**
 * Whether the public listing has to say "unavailable".
 *
 * A failed first read is not an empty catalogue. When the database does not answer, readVideos
 * fills the list from the D1 table mirror, and those rows are the last body the database gave:
 * the same rows, filtered by the same rules. Discarding them because the first read failed is how
 * /videos and /en/videos showed the unavailable card to every visitor on 23 December while the
 * mirror held the films - the detail route reads the mirror by slug and rendered every film, the
 * listing read the mirror and then threw its rows away.
 *
 * So the page says "unavailable" only when the read failed AND there is nothing to show. A
 * database that answered with no published films is not unavailable either: that is an empty
 * catalogue, which is a different sentence and not this one.
 */
export function listingUnavailable(
  status: { failed: boolean },
  videos: readonly Video[],
): boolean {
  return status.failed && videos.length === 0;
}

/**
 * The films the hub shows, and the window they come from.
 *
 * The hub asks for 60 and showed 59 on 23 December, and the missing one was not a filter hiding a
 * broken film: the listing sliced its 60-row window BEFORE the caller filtered the rows down to
 * factory films, so a single row from another lane (zikr_clay_lane, «أنبياء الله — الحلقة ٤») sat in
 * the window, was filtered out one step later, and left a hole at the end. A published film that
 * belonged in the list was pushed out by a slot the hub would never show.
 *
 * So the window is filled after the filter, not before: take the rows the read returned, keep the
 * ones the hub will render, then apply the limit. `limit` is the hub's own number, and a shorter
 * result now means there are genuinely fewer films, not that a slot was spent.
 */
export function siteProducedWindow<
  T extends { id?: string; metadata?: Record<string, unknown>; youtubeId?: string },
>(
  videos: readonly T[],
  limit: number,
): T[] {
  return videos.filter((video) => isSiteProducedFilm(video)).slice(0, Math.max(0, Math.trunc(limit)));
}

/**
 * A film this site produced, as opposed to one it republished from somebody else's channel.
 *
 * This used to name one generator, zikr_internal_video_factory, and that was wrong in a way that
 * would have grown: the clay series is produced by our own lane and carries
 * `metadata.generator = zikr_clay_lane` with `metadata.zikrOwnedMedia = true`, so the hub filtered
 * every clay episode out of the video library - one row on 23 December, and the flagship series as
 * it publishes two a week.
 *
 * The rule is now the one this repo already keeps for exactly this question, `isZikrOwnedMedia`
 * (a factory row, or any row that marks itself as ours), plus the requirement that there is a film
 * to show. Measured against the table on 23 December: 112 factory rows and 1 clay row qualify, and
 * the 17 rows with no generator and no marker - tafsir-ya-sin-shaarawi, lecture-tawakkul,
 * story-of-musa-full and the rest, each carrying only a youtube_id - stay out, because those are
 * the republished embeds this predicate exists to keep out of the library.
 */
export function isSiteProducedFilm(video: {
  id?: string;
  metadata?: Record<string, unknown>;
  youtubeId?: string;
}): boolean {
  const metadata = video.metadata ?? {};
  if (!isZikrOwnedMedia(metadata)) return false;
  return (
    typeof metadata.generatedVideoUrl === "string" ||
    typeof metadata.sourceVideoUrl === "string" ||
    Boolean(video.youtubeId)
  );
}
