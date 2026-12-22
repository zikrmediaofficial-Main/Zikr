import { isMediaReleaseUrl } from "./video-media-contract";

export type VideoRequestClaimCandidate = {
  id: string;
  status: string;
  updated_at?: string | null;
  next_retry_at?: string | null;
  content?: unknown;
};

/**
 * A row that records a film placed by hand is not a render request.
 *
 * The manual-episode route writes a row whose content carries `placement: "manual"`, and a handmade
 * film carries `handmade: true`, together with the film's own URL and a note saying the pipeline did
 * not produce it. There is no narration, template version or source hash to render from, so a claim
 * on one of these can only end in a refusal.
 *
 * On 2026-12-20 six of them were claimed by the 04:14Z run after a P08 revalidation put them back to
 * pending, and each spent three attempts before landing as `failed` with a message about a narration
 * length that none of them has.
 */
export function isPlacementOnlyRequest(request: { content?: unknown } | null | undefined): boolean {
  const content = request?.content;
  if (!content || typeof content !== "object" || Array.isArray(content)) return false;
  const record = content as Record<string, unknown>;
  return record.placement === "manual" || record.handmade === true;
}

function timestamp(value: unknown): number | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function buildVideoRequestClaimFilter(
  candidate: VideoRequestClaimCandidate,
  now: string,
): string | null {
  const id = candidate.id.trim();
  const status = candidate.status;
  const updatedAt = candidate.updated_at?.trim();
  const nowTimestamp = timestamp(now);
  const updatedTimestamp = timestamp(updatedAt);
  if (!id || !updatedAt || nowTimestamp === null || updatedTimestamp === null) return null;
  if (status !== "pending" && status !== "retry_wait") return null;
  // A handmade film is a record of work already done, not work to claim.
  if (isPlacementOnlyRequest(candidate)) return null;

  const filters = [
    `id=eq.${encodeURIComponent(id)}`,
    `status=eq.${encodeURIComponent(status)}`,
    `updated_at=eq.${encodeURIComponent(updatedAt)}`,
  ];

  if (status === "retry_wait") {
    const nextRetryAt = candidate.next_retry_at?.trim();
    const nextRetryTimestamp = timestamp(nextRetryAt);
    if (!nextRetryAt || nextRetryTimestamp === null || nextRetryTimestamp > nowTimestamp) return null;
    filters.push(`next_retry_at=lte.${encodeURIComponent(now)}`);
  }

  return filters.join("&");
}

export function buildStaleVideoRequestRecoveryFilter(
  id: string,
  updatedAt: string | null | undefined,
  staleBefore: string,
): string | null {
  const normalizedId = id.trim();
  const normalizedUpdatedAt = updatedAt?.trim();
  const updatedTimestamp = timestamp(normalizedUpdatedAt);
  const staleTimestamp = timestamp(staleBefore);
  if (!normalizedId || !normalizedUpdatedAt || updatedTimestamp === null || staleTimestamp === null) return null;
  if (updatedTimestamp >= staleTimestamp) return null;

  // No video_url condition. Requiring an empty row made the one stuck shape that actually happens - a
  // processing row left holding an older master - the one shape nothing recovered. The row version and the
  // status already pin it, and a row only gets here when its lease is older than the stale window.
  return [
    `id=eq.${encodeURIComponent(normalizedId)}`,
    "status=eq.processing",
    `updated_at=eq.${encodeURIComponent(normalizedUpdatedAt)}`,
  ].join("&");
}

/**
 * A master URL a worker's lease fence can express.
 *
 * The fence names the exact video_url the worker holds, so a fence that only accepted a Cloudinary
 * URL would return null for the row the worker just wrote - a release-born film - and the caller
 * would report a lost lease instead of finishing its step. The Cloudinary-only predicate stays as
 * it is for the purge path, which deletes Cloudinary assets and nothing else.
 */
export function isFenceableGeneratedMediaUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return false;
    if (isMediaReleaseUrl(value)) return true;
    return parsed.hostname === "res.cloudinary.com" && parsed.pathname.includes("/video/upload/");
  } catch {
    return false;
  }
}

export function isGeneratedCloudinaryVideoUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" &&
      parsed.hostname === "res.cloudinary.com" &&
      parsed.pathname.includes("/video/upload/");
  } catch {
    return false;
  }
}

export function buildProcessingVideoRequestLeaseFilter(
  id: string,
  updatedAt: string | null | undefined,
  videoUrl: string | null = null,
): string | null {
  const normalizedId = id.trim();
  const normalizedUpdatedAt = updatedAt?.trim();
  const normalizedVideoUrl = videoUrl?.trim() ?? null;
  if (!normalizedId || timestamp(normalizedUpdatedAt) === null) return null;
  if (videoUrl !== null && (!normalizedVideoUrl || !isFenceableGeneratedMediaUrl(normalizedVideoUrl))) return null;

  return [
    `id=eq.${encodeURIComponent(normalizedId)}`,
    "status=eq.processing",
    normalizedVideoUrl
      ? `video_url=eq.${encodeURIComponent(normalizedVideoUrl)}`
      : "video_url=is.null",
    `updated_at=eq.${encodeURIComponent(normalizedUpdatedAt!)}`,
  ].join("&");
}

export type VideoSocialQueueRecoveryCandidate = {
  id: string;
  status: string;
  video_url?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  content?: Record<string, unknown> | null;
};

/**
 * Claim a completed render whose social-queue handoff is pending, or whose
 * prior handoff worker died while holding the processing marker. The exact
 * row version and media URL make the claim compare-and-set safe.
 */
/**
 * The video_url a claimed processing row already holds, as the value the lease
 * fence must pin.
 *
 * A claim only sets status=processing; it leaves video_url alone, so a re-render
 * of a used row keeps the URL its previous attempt wrote. The fence compares
 * video_url exactly, so starting the lease from null made every post-render write
 * on such a row demand a NULL the row never had: the write matched nothing, the
 * worker threw a lease-lost error, and a finished render was abandoned as a
 * "stale worker". Only a generated Cloudinary URL can be expressed in the fence;
 * anything else comes back null for the caller to report.
 */
export function resolveClaimedLeaseVideoUrl(value: string | null | undefined): string | null {
  const normalized = typeof value === "string" ? value.trim() : "";
  if (!normalized) return null;
  return isFenceableGeneratedMediaUrl(normalized) ? normalized : null;
}

/**
 * Does this write replace the master without saying anything about the file it replaces it with?
 *
 * The completion path rebuilds the review for the file it is writing, so its patches carry content and this
 * answers no. The duplicate-cancel write used to move video_url to the duplicate render and send no content
 * at all, leaving the row naming one file and holding a review of another.
 */
export function masterWriteNeedsContent(input: {
  nextVideoUrl: string | null | undefined;
  currentVideoUrl: string | null | undefined;
  patchHasContent: boolean;
}): boolean {
  const next = typeof input.nextVideoUrl === "string" ? input.nextVideoUrl.trim() : "";
  const current = typeof input.currentVideoUrl === "string" ? input.currentVideoUrl.trim() : "";
  // Writing null clears the master; there is nothing for a review to describe.
  if (!next) return false;
  if (input.patchHasContent) return false;
  return next !== current;
}

/**
 * The guard itself, so the refusal can be exercised without a database: a write that replaces the master and
 * does not carry the content built for it throws, and the message names both URLs.
 */
export function assertMasterWriteCarriesContent(input: {
  requestId: string;
  nextVideoUrl: string | null | undefined;
  currentVideoUrl: string | null | undefined;
  patchHasContent: boolean;
}): void {
  if (!masterWriteNeedsContent(input)) return;
  const next = String(input.nextVideoUrl);
  const current = typeof input.currentVideoUrl === "string" && input.currentVideoUrl.trim()
    ? input.currentVideoUrl.trim()
    : "nothing";
  throw new Error(
    `Refusing to write a new master for ${input.requestId} without the content built for it: ` +
      `video_url would become ${next} while the stored review still describes ${current}. ` +
      `Send the content in the same patch.`,
  );
}

export function buildVideoSocialQueueRecoveryClaimFilter(
  candidate: VideoSocialQueueRecoveryCandidate,
  staleBefore: string,
  publishAfter: string,
): string | null {
  const id = candidate.id.trim();
  const createdAt = candidate.created_at?.trim();
  const updatedAt = candidate.updated_at?.trim();
  const videoUrl = candidate.video_url?.trim();
  const createdTimestamp = timestamp(createdAt);
  const cutoffTimestamp = timestamp(publishAfter);
  const updatedTimestamp = timestamp(updatedAt);
  const enqueueStatus = candidate.content?.socialQueueEnqueueStatus;
  if (
    !id ||
    !createdAt ||
    createdTimestamp === null ||
    cutoffTimestamp === null ||
    createdTimestamp < cutoffTimestamp ||
    (candidate.status !== "processing" && candidate.status !== "retry_wait") ||
    !updatedAt ||
    updatedTimestamp === null ||
    !videoUrl ||
    !isFenceableGeneratedMediaUrl(videoUrl) ||
    (enqueueStatus !== "pending" && enqueueStatus !== "processing")
  ) {
    return null;
  }

  if (candidate.status === "processing" && enqueueStatus === "processing") {
    const staleTimestamp = timestamp(staleBefore);
    if (staleTimestamp === null || updatedTimestamp >= staleTimestamp) return null;
  }

  return [
    `id=eq.${encodeURIComponent(id)}`,
    `status=eq.${candidate.status}`,
    `video_url=eq.${encodeURIComponent(videoUrl)}`,
    `updated_at=eq.${encodeURIComponent(updatedAt)}`,
    `created_at=eq.${encodeURIComponent(createdAt)}`,
    `content->>socialQueueEnqueueStatus=eq.${enqueueStatus}`,
  ].join("&");
}

/** Lease filter for a social enqueue recovery worker after its atomic claim. */
export function buildVideoSocialQueueRecoveryLeaseFilter(
  id: string,
  videoUrl: string | null | undefined,
  updatedAt: string | null | undefined,
): string | null {
  const normalizedId = id.trim();
  const normalizedVideoUrl = videoUrl?.trim();
  const normalizedUpdatedAt = updatedAt?.trim();
  if (
    !normalizedId ||
    !normalizedVideoUrl ||
    !isFenceableGeneratedMediaUrl(normalizedVideoUrl) ||
    timestamp(normalizedUpdatedAt) === null
  ) {
    return null;
  }

  return [
    `id=eq.${encodeURIComponent(normalizedId)}`,
    "status=eq.processing",
    `video_url=eq.${encodeURIComponent(normalizedVideoUrl)}`,
    `updated_at=eq.${encodeURIComponent(normalizedUpdatedAt!)}`,
    "content->>socialQueueEnqueueStatus=eq.processing",
  ].join("&");
}

/**
 * Compare-and-set filter for updating an unpublished generated-video catalog row.
 * A nullable updated_at is guarded with IS NULL; missing/invalid revisions fail closed.
 */
export function buildUnpublishedVideoCatalogUpdateFilter(
  id: string,
  updatedAt: string | null | undefined,
): string | null {
  const normalizedId = id.trim();
  if (!normalizedId || updatedAt === undefined) return null;
  const normalizedUpdatedAt = updatedAt === null ? null : updatedAt.trim();
  if (updatedAt !== null && timestamp(normalizedUpdatedAt) === null) return null;

  return [
    `id=eq.${encodeURIComponent(normalizedId)}`,
    "published=eq.false",
    normalizedUpdatedAt === null
      ? "updated_at=is.null"
      : `updated_at=eq.${encodeURIComponent(normalizedUpdatedAt)}`,
  ].join("&");
}


export type ContentPublishQueueRecoveryCandidate = {
  id: string;
  status: string;
  updated_at?: string | null;
};

/**
 * Compare-and-set filter for re-queuing a previously failed or explicitly
 * recovered published-content queue row. The selected revision prevents a
 * concurrent scheduler/admin update from being overwritten.
 */
export function buildContentPublishQueueRecoveryFilter(
  candidate: ContentPublishQueueRecoveryCandidate,
): string | null {
  const id = candidate.id.trim();
  const updatedAt = candidate.updated_at?.trim();
  if (
    !id ||
    (candidate.status !== "failed" && candidate.status !== "published") ||
    timestamp(updatedAt) === null
  ) {
    return null;
  }

  return [
    `id=eq.${encodeURIComponent(id)}`,
    `status=eq.${encodeURIComponent(candidate.status)}`,
    `updated_at=eq.${encodeURIComponent(updatedAt!)}`,
  ].join("&");
}
