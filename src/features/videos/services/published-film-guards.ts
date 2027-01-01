import { hasDeadProbeRebuildMarker } from "./dead-master-rebuild-policy";
import { isMediaReleaseAssetUrl } from "./media-release-publish";

/** The catalog slug a generation request publishes under. */
export function catalogSlugForRequestId(id: string): string {
  return "zikr-" + id.toLowerCase().replace(/[^a-z0-9-]/g, "");
}

/**
 * A request whose film is already on the site must not be claimed again.
 *
 * The retry pool is `status in (pending, retry_wait)`, and a request keeps that status after its
 * film publishes: nothing moves it out. So the worker re-claims films that readers are already
 * watching, renders them again, and lets the publish path rewrite the live catalog row with the new
 * render - which, when that render fell back to Cloudinary, moved a release-hosted film back onto
 * the metered host. Measured on 2026-12-20: zikr-57c0230e and zikr-1de536df were claimed again at
 * 16:18 and only escaped because the audioRights gate refused them.
 *
 * Claiming one can only ever produce a duplicate of a live film, so the pool drops them and says so.
 */
export function splitAlreadyPublishedRequests<T extends { id: string; status?: string | null; video_url?: string | null; content?: unknown }>(
  requests: readonly T[],
  publishedSlugs: ReadonlySet<string>,
): { claimable: T[]; skipped: T[] } {
  const claimable: T[] = [];
  const skipped: T[] = [];
  for (const request of requests) {
    const published = publishedSlugs.has(catalogSlugForRequestId(request.id));
    // One exception, and it is narrow: a published film whose master has been PROVED dead by the rebuild
    // tool, which left the probe as evidence on the row. Everything else about this guard is unchanged -
    // a published film with no such marker is still skipped, which is what stops a second copy of a live
    // film being rendered. See hasDeadProbeRebuildMarker for what "proved dead" means.
    if (published && !hasDeadProbeRebuildMarker(request)) skipped.push(request);
    else claimable.push(request);
  }
  return { claimable, skipped };
}

/**
 * Whether a re-render refresh must leave a published row's media alone.
 *
 * True when the row already serves a media-release master and the new render is not on the release:
 * that combination means the release upload failed and the render is on Cloudinary. Writing it onto
 * the row would take a film that plays from our own archive and put it back on the metered host -
 * which is what happened to zikr-1878b2a5 at 11:43 on 2026-12-20, while its own audit still said
 * release_ready. A live release master outranks a newer render on the other host.
 */
export function shouldPreserveReleaseMaster(input: {
  currentMediaUrl: string | null | undefined;
  incomingVideoUrl: string | null | undefined;
}): boolean {
  const current = (input.currentMediaUrl ?? "").trim();
  const incoming = (input.incomingVideoUrl ?? "").trim();
  if (!current || !incoming) return false;
  return isMediaReleaseAssetUrl(current) && !isMediaReleaseAssetUrl(incoming);
}
