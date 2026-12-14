export type VideoRequestClaimCandidate = {
  id: string;
  status: string;
  updated_at?: string | null;
  next_retry_at?: string | null;
};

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

/**
 * Recover a processing row whose worker is gone.
 *
 * This used to also require `video_url=is.null`, which made the one class of stuck row that actually
 * happens - a row left mid-render with an older master still on it - the one class nothing recovered. The
 * row version and the status already pin it, so those are the only conditions left. Removing the URL
 * condition does not widen what can be recovered: a row only gets here when its lease timestamp is older
 * than the stale window.
 */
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

  return [
    `id=eq.${encodeURIComponent(normalizedId)}`,
    "status=eq.processing",
    `updated_at=eq.${encodeURIComponent(normalizedUpdatedAt)}`,
  ].join("&");
}

/**
 * The URL a worker's lease starts from: the row's own master at claim time, or null when the row has none.
 *
 * This is the precondition that used to be unstated. The lease filter pins the row's video_url, and it pinned
 * `is.null`, so a re-render of a row that already held a master had every write after the claim match no row:
 * the render was thrown away and the log blamed another worker. Whatever the row holds when it is claimed is
 * what the lease carries.
 */
/**
 * Does this write replace the master without saying anything about the file it replaces it with?
 *
 * The completion path rebuilds the review for the file it is writing, so its patches carry content and this
 * answers no. The duplicate-cancel write used to move video_url to the duplicate render and send no content
 * at all, leaving the row naming one file and holding a review of another. Publication is refused for that
 * row today because it is cancelled, which is exactly the kind of accident that stops being harmless later.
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
 * does not carry the content built for it throws, and the message names both URLs so the reader can see what
 * would have drifted apart.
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

export function initialLeaseVideoUrl(row: { video_url?: string | null } | null | undefined): string | null {
  const url = typeof row?.video_url === "string" ? row.video_url.trim() : "";
  return url || null;
}

function isGeneratedCloudinaryVideoUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" &&
      parsed.hostname === "res.cloudinary.com" &&
      parsed.pathname.includes("/video/upload/");
  } catch {
    return false;
  }
}

/**
 * Fence a write to the exact row this worker claimed.
 *
 * `videoUrl` is the row's current master as the claim returned it, and null only when the row has none. Pass
 * the claimed value, never the assumption that a processing row is empty: a row that already holds a master
 * fails an `is.null` filter on every write, so the render completes and is then discarded.
 */
export function buildProcessingVideoRequestLeaseFilter(
  id: string,
  updatedAt: string | null | undefined,
  videoUrl: string | null = null,
): string | null {
  const normalizedId = id.trim();
  const normalizedUpdatedAt = updatedAt?.trim();
  const normalizedVideoUrl = videoUrl?.trim() ?? null;
  if (!normalizedId || timestamp(normalizedUpdatedAt) === null) return null;
  if (videoUrl !== null && (!normalizedVideoUrl || !isGeneratedCloudinaryVideoUrl(normalizedVideoUrl))) return null;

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
    !isGeneratedCloudinaryVideoUrl(videoUrl) ||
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
    !isGeneratedCloudinaryVideoUrl(normalizedVideoUrl) ||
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
