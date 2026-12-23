import { isGeneralAudienceVideoMetadata, isSiteHiddenVideoMetadata } from "./video-audience-visibility";
import { resolveVideoMediaUrl } from "./video-media-contract";

/**
 * The one question both public reads ask: may this row be listed and rendered?
 *
 * The list and the detail read used to ask different questions of the same table. The list filtered
 * published and siteHidden; the detail also applied the audience check and the media check. A row that was
 * published without media therefore appeared in /videos and answered 404 at its own URL, and the two reads
 * could never be reconciled because neither was wrong on its own terms.
 *
 * Seven rows were in that state on 20 December: adhkar-after-prayer, adhkar-morning-evidence,
 * general-digital-worship, general-verify-before-sharing, quran-reflection-al-asr, story-musa-courage and
 * story-yusuf-patience - published, every media field null, no youtube_id. The list offered them and the
 * detail refused them. This predicate is the fix at the predicate: a slug that cannot render cannot be
 * listed, and the detail page reaches the same answer by calling the same function.
 *
 * Do not add a filter beside it. A second condition in either read is how the two drifted apart.
 *
 * It lives in its own module, with no server-only import and no data read, so a test can call it with
 * fixture rows. A guard that reads this file's source can only see that some name is mentioned; calling
 * the function sees what it does. That distinction cost this repository a deploy on 20 December, when a
 * source-reading guard was widened to accept a second spelling instead of being replaced with a
 * behavioural one.
 */
export function isPubliclyRenderableVideo(row: Record<string, unknown>): boolean {
  return Boolean(resolveVideoMediaUrl(row));
}

export function isPubliclyServedVideo(row: Record<string, unknown>): boolean {
  if (row.published !== true) return false;
  if (isSiteHiddenVideoMetadata(row.metadata)) return false;
  if (!isGeneralAudienceVideoMetadata(row.metadata)) return false;
  return isPubliclyRenderableVideo(row);
}

/**
 * The selection `getPublishedVideoSlugs` makes, as a value rather than as a query.
 *
 * Kept here so the list's rule can be exercised against fixtures: a siteHidden row must not appear, a
 * published visible row must, and neither answer needs to know how the query is written or how the
 * predicate is spelled.
 */
export function selectPubliclyServedVideoSlugs(
  rows: Array<Record<string, unknown>>,
): Array<{ slug: string }> {
  return rows
    .filter((row) => typeof row.slug === "string" && row.slug.trim())
    .filter(isPubliclyServedVideo)
    .map((row) => ({ slug: (row.slug as string).trim() }));
}
