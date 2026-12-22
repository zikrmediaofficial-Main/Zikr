import { hasCompleteKidsVideoSeriesMetadata, isAutomatedKidsVideoApprovalRecorded, masterFileIdentity } from "../../videos/services/video-publish-approval";
import { normalizeVideoAudience, normalizeVideoMarker } from "../../videos/services/video-audience-visibility";
import { isTrustedGeneratedMediaUrl } from "../../videos/services/video-media-contract";

export type VideoCatalogPublicationDecision =
  | { status: "approved" }
  | { status: "pending"; reason: string }
  | { status: "blocked"; reason: string };

export type VideoCatalogPublicationRow = {
  published: boolean | null;
  metadata: unknown;
};

export type VideoCatalogPublicationInput = {
  contentId: string | null;
  queuedVideoUrl: string | null;
  requestAudience: unknown;
  queueAudience: unknown;
  queueKidsContentQaStatus: unknown;
  /**
   * Whether the bytes this row would publish were verified against the approval, by digest.
   *
   * This replaced an equality between two hashes derived from the master URL. On 2026-12-21 the media
   * archive moved the masters to the GitHub release, the rows were reconciled to the release URL, and
   * the derived hashes stopped matching while the film had not changed - so a repair created four
   * refusals. A file is identified by its digest, and that is decided before this function runs
   * (verifyApprovedMasterBytes); this function is told the verdict and refuses without one.
   */
  masterBytesVerified: boolean;
  masterBytesReason?: string | null;
  row: VideoCatalogPublicationRow | null;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

/**
 * Which side of a master disagreement is stale, in the words a person needs.
 *
 * Two approved hosts can hold one film, and since 2026-12-20 one of them is the media archive. When
 * the two names are not one film, the host tells you which row the archive left behind: a queue row
 * still on the render host against a catalog on the archive host is a queue row that predates the
 * move, and the reverse is a catalog that was never reconciled. Naming the side is the difference
 * between a refusal someone can act on and one that only reports that something is wrong.
 */
function masterDisagreementReason(queuedVideoUrl: string, catalogVideoUrl: string): string {
  const queuedHost = hostOf(queuedVideoUrl);
  const catalogHost = hostOf(catalogVideoUrl);
  const detail = " queue=" + (queuedVideoUrl || "(none)") + ", catalog=" + (catalogVideoUrl || "(none)") + ".";
  if (catalogHost === "github.com" && queuedHost === "res.cloudinary.com") {
    return "The queue row is the stale side: it still names the Cloudinary render while the catalog records a different film on the archive host." + detail;
  }
  if (queuedHost === "github.com" && catalogHost === "res.cloudinary.com") {
    return "The catalog is the stale side: it still names the Cloudinary render while the queue row names a different film on the archive host." + detail;
  }
  return "The catalog's master URL and the queued source media are not the same film." + detail;
}

function normalizeAudience(value: unknown): "kids" | "general" | null {
  return normalizeVideoAudience(value, false);
}

/**
 * A master this channel may hand to another platform.
 *
 * Since 2026-12-20 a factory film is born on our own media release, so a check that only accepted
 * res.cloudinary.com would refuse every new film its social delivery - and the YouTube upload is
 * the fallback that keeps a film playable when the release is not. The host allowlist is the
 * contract's own, which pins the release path and still refuses every other host.
 */
function isTrustedMasterVideoUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (!isTrustedGeneratedMediaUrl(parsed)) return false;
    if (parsed.hostname.toLowerCase() !== "res.cloudinary.com") return true;
    const segments = parsed.pathname.split("/").filter(Boolean);
    return !parsed.username &&
      !parsed.password &&
      (!parsed.port || parsed.port === "443") &&
      segments.length >= 4 &&
      Boolean(segments[0]) &&
      segments[1] === "video" &&
      segments[2] === "upload";
  } catch {
    return false;
  }
}



/** The public catalog slug for an internal video generation request. */
export function generatedVideoCatalogSlug(requestId: string): string {
  return "zikr-" + requestId.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
}

/**
 * Social must publish the same media the public catalog shows.
 *
 * A request that is rendered twice (a retry, or the duplicate/purge recovery
 * path) gets a new Cloudinary master, while the already-published catalog row
 * keeps the first one. The queue then carried the new master and the
 * publication gate blocked the row forever on a URL mismatch (hadith 20788,
 * 2026-12-02). Resolve to the catalog master whenever it is a trusted
 * Cloudinary video, so the queued item and the catalog always agree.
 */
const ABSOLUTE_HTTPS_URL = /^https:\/\/[^\s]+$/i;

/**
 * A value the reader will silently drop must not reach the table.
 *
 * The Facebook card reader runs video_url and image_url through a check that returns null for
 * anything that is not an absolute https URL, and a null there renders a bare card with no cover
 * and no watch link - no error, no log, just a card that looks half-built. On 2026-12-20 a write
 * with a site-relative path did exactly that: the row looked written and the page quietly lost the
 * cover and the link. So the writer refuses what the reader cannot use.
 */
export function assertQueueMediaUrl(value: string, field = "video_url"): string {
  const trimmed = value.trim();
  if (trimmed && !ABSOLUTE_HTTPS_URL.test(trimmed)) {
    throw new Error(
      `${field} must be an absolute https URL; the reader drops anything else and renders a bare card (got "${trimmed}")`,
    );
  }
  return trimmed;
}

/**
 * A caption is what the channel will say, and an affiliate block must never be part of it.
 *
 * 109 published rows carry one today: a three-line block ending in an affiliate URL, added by a
 * generator that no longer does it. The block is live in the descriptions those rows produced, so
 * the cleanup is on the platform, not in the record. This guard is the other half - it refuses a
 * composed caption that contains the host or the hashtag, so no future row can be written with one.
 * Source assertions already cover the two modules that injected it; this covers the caption itself,
 * whatever builds it.
 */
const AFFILIATE_CAPTION_MARKERS: Array<{ pattern: RegExp; why: string }> = [
  { pattern: /uplcm\.com/i, why: "an affiliate host" },
  { pattern: /#رابط_إعلاني/, why: "the affiliate hashtag" },
];

export function assertQueueCaption(body: string): string {
  const hit = AFFILIATE_CAPTION_MARKERS.find(({ pattern }) => pattern.test(body));
  if (hit) {
    throw new Error(
      `a caption must not carry ${hit.why} (matched ${String(hit.pattern)}); the caption is what the channel will say`,
    );
  }
  return body;
}

export function resolveSocialVideoMediaUrl(input: {
  queuedVideoUrl: string | null | undefined;
  catalogVideoUrl: string | null | undefined;
}): string {
  const queued = input.queuedVideoUrl?.trim() ?? "";
  const catalog = input.catalogVideoUrl?.trim() ?? "";
  if (catalog && isTrustedMasterVideoUrl(catalog) && catalog !== queued) return assertQueueMediaUrl(catalog);
  return assertQueueMediaUrl(queued);
}

/**
 * Social publishing must not race the site's content-publishing queue. A
 * generated video is eligible only after its catalog row is public and its
 * durable media/QA metadata still matches the queue item. Kids require both
 * automated QA markers and a matching source-locked automated QA approval before external delivery.
 */
export function evaluateVideoCatalogPublication(
  input: VideoCatalogPublicationInput,
): VideoCatalogPublicationDecision {
  const contentId = input.contentId?.trim() ?? "";
  const queuedVideoUrl = input.queuedVideoUrl?.trim() ?? "";
  if (!contentId || !queuedVideoUrl) {
    return { status: "blocked", reason: "The social video queue item is missing its request ID or source URL." };
  }
  if (!input.row) {
    return { status: "pending", reason: "The generated video has not been registered in the public catalog yet." };
  }
  if (input.row.published !== true) {
    return { status: "pending", reason: "The video catalog row is not published yet." };
  }

  const metadata = asRecord(input.row.metadata);
  if (!metadata) return { status: "blocked", reason: "The public video catalog metadata is missing or invalid." };

  const audience = normalizeAudience(metadata.audience);
  const requestAudience = input.requestAudience == null ? "general" : normalizeAudience(input.requestAudience);
  const queueAudience = input.queueAudience == null ? null : normalizeAudience(input.queueAudience);
  if (!audience || (input.queueAudience != null && !queueAudience)) {
    return { status: "blocked", reason: "The video catalog or queue audience is invalid." };
  }
  if (!requestAudience) {
    return { status: "blocked", reason: "The generation request audience is missing or invalid." };
  }
  if (requestAudience !== audience) {
    return { status: "blocked", reason: "The generation request audience does not match the published video catalog audience." };
  }
  if (queueAudience && queueAudience !== requestAudience) {
    return { status: "blocked", reason: "The queue audience does not match the generation request audience." };
  }
  if (requestAudience === "kids" && queueAudience !== "kids") {
    return { status: "blocked", reason: "Kids videos require an explicit Kids audience marker in the social queue." };
  }

  if (metadata.generator !== "zikr_internal_video_factory") {
    return { status: "blocked", reason: "The catalog video is not owned by the internal ZIKR video factory." };
  }
  if (metadata.videoGenerationRequestId !== contentId) {
    return { status: "blocked", reason: "The catalog row does not match the social queue's video generation request." };
  }
  // One film can live on two approved hosts: the render on Cloudinary, and the archived copy on the
  // release the media archive moved to on 2026-12-20, whose file name carries the archive's own tag on
  // top of the render's. `masterFileIdentity` is how the publish approval already says two URLs name
  // one file, so this check uses it too rather than comparing the strings. On 2026-12-21 the string
  // comparison refused four due rows whose two URLs served byte-identical masters - 94b57dcc among
  // them, 33,077,145 bytes on each host - because the catalog had been reconciled to the release and
  // the queue row had not. The refusal names the side the archive left behind.
  const catalogVideoUrl = typeof metadata.generatedVideoUrl === "string" ? metadata.generatedVideoUrl.trim() : "";
  const queuedIdentity = masterFileIdentity(queuedVideoUrl);
  const catalogIdentity = masterFileIdentity(catalogVideoUrl);
  if (!isTrustedMasterVideoUrl(queuedVideoUrl) || !queuedIdentity || !catalogIdentity || catalogIdentity !== queuedIdentity) {
    return { status: "blocked", reason: masterDisagreementReason(queuedVideoUrl, catalogVideoUrl) };
  }

  const mediaState = typeof metadata.mediaState === "string" ? metadata.mediaState.trim().toLowerCase() : "";
  if (["purged", "unlinked", "youtube_fallback"].includes(mediaState)) {
    return { status: "blocked", reason: "The Cloudinary master media is retired or unavailable for social upload." };
  }

  const automatedVideoQa = asRecord(metadata.automatedVideoQa);
  if (!automatedVideoQa || normalizeVideoMarker(automatedVideoQa.status) !== "passed") {
    return { status: "blocked", reason: "The public video catalog does not contain a passed automated QA snapshot." };
  }
  if (!input.masterBytesVerified) {
    return {
      status: "blocked",
      reason: "The file this row would publish is not the file the approval describes: " +
        (input.masterBytesReason?.trim() || "no digest of it could be resolved") + ".",
    };
  }

  if (audience === "kids") {
    if (normalizeVideoMarker(input.queueKidsContentQaStatus) !== "passed" || normalizeVideoMarker(metadata.kidsVideoQaStatus) !== "passed") {
      return { status: "blocked", reason: "Kids video QA is not passed in both the queue and public catalog." };
    }
    // Bound to the hash the catalog itself records rather than one derived from the request's URL:
    // the kids approval still has to be complete and internally consistent, and the film's identity
    // is settled by the digest check above rather than by where the file is hosted.
    const catalogApprovalHash = typeof metadata.approvalSnapshotHash === "string" ? metadata.approvalSnapshotHash.trim() : null;
    if (!isAutomatedKidsVideoApprovalRecorded(metadata, catalogApprovalHash)) {
      return { status: "blocked", reason: "Kids videos require a complete automated QA approval bound to the current media fingerprint." };
    }
    if (!hasCompleteKidsVideoSeriesMetadata(metadata)) {
      return { status: "blocked", reason: "Kids video series metadata is incomplete in the public catalog." };
    }
  }

  return { status: "approved" };
}
