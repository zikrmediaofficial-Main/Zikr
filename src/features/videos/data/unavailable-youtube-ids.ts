/**
 * YouTube ids whose video is gone, checked against YouTube rather than assumed from a
 * broken image.
 *
 * A card with a black thumbnail is not proof of anything: a 1097-byte `hqdefault.jpg` is what
 * ytimg returns for an id that no longer exists, and the listing cannot tell that apart from a
 * frame that happens to be dark. So the ids below were each asked for directly, through
 * YouTube's own oEmbed endpoint, on 2026-12-14:
 *
 *   https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=<id>&format=json
 *
 * 404 there means the video is not available - removed, private, or never published. Of the 43
 * published rows whose poster is hosted on ytimg, 9 answered 404. Their detail pages already
 * answer 404, so the card was offering a tap that lands on nothing.
 *
 * The fix is not a fallback image. A row that points at a deleted video says so and is marked,
 * the same way a queue row that points at a 404 render is marked. `scripts/check-youtube-
 * availability.mjs` re-asks YouTube for every id in this list and fails if one of them comes
 * back alive, so this file cannot quietly keep calling a live video dead.
 *
 * Delete an id from this list when the video is restored, and add one only after the endpoint
 * says 404 - not because the thumbnail looked black.
 */
export const UNAVAILABLE_YOUTUBE_IDS: ReadonlySet<string> = new Set([
  "5gG3QkN7dR4", // quran-duas-collection
  "8DdBmNP4PNA", // tafsir-al-fatihah-shaarawi
  "9nF2xq8dK1E", // lecture-tawakkul
  "HqWQ6kzN4C8", // story-of-musa-full
  "KxW0jQY3F3Q", // tafsir-ya-sin-shaarawi
  "T3Yv4zKMp9g", // morning-evening-adhkar
  "WpLqF4S8g2E", // story-of-yusuf-full
  "aJ2fVM8fcGU", // tafsir-al-baqarah-uthaymin
  "v4Dq8zNm7yA", // importance-of-prayer
]);

/** True when the row points at a YouTube video that no longer exists. */
export function isYoutubeVideoUnavailable(youtubeId?: string | null): boolean {
  if (!youtubeId) return false;
  return UNAVAILABLE_YOUTUBE_IDS.has(youtubeId);
}
