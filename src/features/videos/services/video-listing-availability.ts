import type { Video } from "@/features/videos/types/videos";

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
export function internalGeneratedWindow<T extends { metadata?: Record<string, unknown>; youtubeId?: string }>(
  videos: readonly T[],
  limit: number,
): T[] {
  return videos.filter((video) => isInternalGeneratedVideo(video)).slice(0, Math.max(0, Math.trunc(limit)));
}

/** A film the site's own factory produced, as opposed to an imported, clay-lane or fallback row. */
export function isInternalGeneratedVideo(video: {
  metadata?: Record<string, unknown>;
  youtubeId?: string;
}): boolean {
  const metadata = video.metadata ?? {};
  return (
    metadata.generator === "zikr_internal_video_factory" &&
    (typeof metadata.generatedVideoUrl === "string" ||
      typeof metadata.sourceVideoUrl === "string" ||
      Boolean(video.youtubeId))
  );
}
