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
