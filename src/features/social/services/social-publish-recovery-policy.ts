import { normalizeSocialPlatformResults, type SocialPlatform } from "./platform-availability";

const SUPPORTED_PLATFORMS: readonly SocialPlatform[] = ["facebook", "facebook_reels", "youtube"];

export const SOCIAL_PUBLISH_CLAIMED_BEFORE_PROVIDER = "claimed_before_provider" as const;
export const SOCIAL_PUBLISH_PROVIDER_MAY_HAVE_STARTED = "provider_may_have_started" as const;

/** Durable phase marker written atomically with the processing claim, before provider calls. */
export function buildSocialPublishClaimMetadata(
  metadataInput: Record<string, unknown> | null | undefined,
  claimedAt: string,
): Record<string, unknown> {
  if (!Number.isFinite(Date.parse(claimedAt))) {
    throw new Error("Social publish claim requires a valid claim timestamp.");
  }
  const metadata = metadataInput ?? {};
  const {
    inFlightPlatforms: _inFlightPlatforms,
    inFlightStartedAt: _inFlightStartedAt,
    socialPublishClaimPhase: _socialPublishClaimPhase,
    socialPublishClaimedAt: _socialPublishClaimedAt,
    ...rest
  } = metadata;
  return {
    ...rest,
    socialPublishClaimPhase: SOCIAL_PUBLISH_CLAIMED_BEFORE_PROVIDER,
    socialPublishClaimedAt: claimedAt,
  };
}

function normalizePlatforms(value: unknown): SocialPlatform[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((platform): platform is SocialPlatform =>
    SUPPORTED_PLATFORMS.includes(platform as SocialPlatform),
  ))];
}

/**
 * Build a compare-and-set filter for stale recovery. Recheck the timestamp in
 * the UPDATE itself so a row refreshed by a live publisher after the SELECT
 * cannot be recovered from a stale snapshot.
 */
export function buildStaleSocialPublishRecoveryFilter(
  id: string,
  staleBefore: string,
  expectedUpdatedAt: string,
): string {
  const safeId = id.trim();
  const stale = staleBefore.trim();
  const expected = expectedUpdatedAt.trim();
  const staleTimestamp = Date.parse(stale);
  const expectedTimestamp = Date.parse(expected);
  if (!safeId || !Number.isFinite(staleTimestamp) || !Number.isFinite(expectedTimestamp)) {
    throw new Error("Stale social recovery filter requires a queue ID and valid row-version timestamps.");
  }
  if (expectedTimestamp >= staleTimestamp) {
    throw new Error("Stale social recovery filter requires the expected row version to be older than the stale cutoff.");
  }
  return `id=eq.${encodeURIComponent(safeId)}&status=eq.processing&and=(updated_at.eq.${encodeURIComponent(expected)},updated_at.lt.${encodeURIComponent(stale)})`;
}

function isSuccessfulResult(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const result = value as { ok?: unknown; remoteId?: unknown };
  return result.ok === true && typeof result.remoteId === "string" && result.remoteId.trim().length > 0;
}

/**
 * Persist the provider targets that may receive a remote side effect before
 * making any external request. If the worker disappears mid-request, recovery
 * can hold those targets for manual reconciliation instead of duplicating posts.
 */
export function buildSocialPublishInFlightMetadata(
  metadataInput: Record<string, unknown> | null | undefined,
  platformsInput: readonly SocialPlatform[],
  startedAt: string,
): Record<string, unknown> {
  if (!Number.isFinite(Date.parse(startedAt))) {
    throw new Error("Social publish in-flight marker requires a valid start timestamp.");
  }
  const platforms = [...new Set(platformsInput.filter(platform => SUPPORTED_PLATFORMS.includes(platform)))];
  if (platforms.length === 0) {
    throw new Error("Social publish in-flight marker requires at least one provider target.");
  }
  const metadata = metadataInput ?? {};
  return {
    ...metadata,
    socialPublishClaimPhase: SOCIAL_PUBLISH_PROVIDER_MAY_HAVE_STARTED,
    inFlightPlatforms: platforms,
    inFlightStartedAt: startedAt,
  };
}

/** Clear the marker only after every provider result has been persisted. */
export function clearSocialPublishInFlightMetadata(
  metadataInput: Record<string, unknown> | null | undefined,
  platformsInput: readonly SocialPlatform[],
  startedAt: string,
  completedAt: string,
): Record<string, unknown> {
  if (!Number.isFinite(Date.parse(startedAt)) || !Number.isFinite(Date.parse(completedAt))) {
    throw new Error("Social publish completion metadata requires valid timestamps.");
  }
  const metadata = metadataInput ?? {};
  const {
    inFlightPlatforms: _inFlightPlatforms,
    inFlightStartedAt: _inFlightStartedAt,
    socialPublishClaimPhase: _socialPublishClaimPhase,
    socialPublishClaimedAt: _socialPublishClaimedAt,
    ...rest
  } = metadata;
  return {
    ...rest,
    lastAttemptPlatforms: [...new Set(platformsInput.filter(platform => SUPPORTED_PLATFORMS.includes(platform)))],
    lastAttemptStartedAt: startedAt,
    lastAttemptCompletedAt: completedAt,
  };
}


/**
 * Clear approval holds only after the worker has freshly revalidated both
 * automated video QA and the source publication state. Per-platform checks
 * run again immediately before provider calls and can re-add a hold if the
 * source changes between this check and publication.
 */
export function clearRevalidatedSocialApprovalDeferrals(
  metadataInput: Record<string, unknown> | null | undefined,
  revalidatedPlatformsInput: readonly string[],
): Record<string, unknown> {
  const metadata = metadataInput ?? {};
  const revalidatedPlatforms = new Set(normalizePlatforms(revalidatedPlatformsInput));
  const approvalDeferredPlatforms = Array.isArray(metadata.approvalDeferredPlatforms)
    ? metadata.approvalDeferredPlatforms.filter((platform): platform is string => typeof platform === "string")
    : [];

  return {
    ...metadata,
    approvalBlocked: false,
    approvalDeferredPlatforms: approvalDeferredPlatforms.filter(
      (platform) => !revalidatedPlatforms.has(platform as SocialPlatform),
    ),
    kidsSourceApprovalBlocked: false,
    kidsSourceApprovalPending: false,
    writtenArticlePublicationBlocked: false,
    writtenArticlePublicationPending: false,
    videoCatalogApprovalBlocked: false,
    videoCatalogApprovalGateVersion: null,
    videoCatalogPublicationPending: false,
    videoCatalogApprovalReason: null,
    videoCatalogPublicationRetryAt: null,
  };
}

/**
 * A row that is being re-queued must not inherit the verdict that refused its previous attempt.
 *
 * The catalog-approval verdict is written onto the row as metadata and honoured by
 * canAttemptSocialPlatform, which makes the row unselectable - so a re-queue that changes status,
 * video_url and scheduled_at while leaving the verdict in place produces a row that looks repaired
 * and is never a candidate. On 2026-12-21 that is exactly what happened to row 14c2c009: the URL
 * disagreement was repaired, the row was re-queued for its 16:00Z slot, and videoCatalogApprovalBlocked
 * stayed true from the 06:04Z refusal, so nothing would have claimed it and nothing would have failed.
 *
 * Cleared only where a writer is deliberately re-queuing or reconciling a row, because that is the
 * moment something about the row has changed and the previous verdict no longer describes it. A row
 * that is merely sitting blocked keeps its verdict, which is what makes the block visible.
 */
/**
 * Reconciling a row's file is half a reconciliation.
 *
 * The other half is the verdict written against the old file, and it lives on the same row in two
 * fields - `videoCatalogApprovalBlocked` and `videoCatalogApprovalReason` - that are copied from the
 * publication gate's own decision. Neither of them moves when `video_url` does, so a row whose media
 * was repointed by hand is a row that looks repaired and is never selected: `canAttemptSocialPlatform`
 * drops it before any gate is consulted, and nothing errors. That is what happened to 94b57dcc,
 * defe68f3 and ab1963d9 on 2026-12-21, an hour after 14c2c009 taught the same lesson.
 *
 * So a repoint is not a PATCH of `video_url`. It is a re-queue: whatever changes the file must also
 * call this function, or the row keeps a verdict about a file it no longer names.
 */
export function clearStaleApprovalVerdictOnRequeue(
  metadataInput: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  const metadata = metadataInput ?? {};
  return {
    ...metadata,
    videoCatalogApprovalBlocked: false,
    videoCatalogApprovalGateVersion: null,
    videoCatalogPublicationPending: false,
    videoCatalogApprovalReason: null,
    videoCatalogPublicationRetryAt: null,
  };
}

export function shouldScheduleSocialPublishRetry(input: {
  facebookReelsNextAllowedAt: string | null;
  hasDeferredTargets: boolean;
  videoCatalogApprovalBlocked: boolean;
  videoCatalogPublicationPending: boolean;
  retryableOperationalFailures: boolean;
  hasTransientFailure: boolean;
  hasSuccesses: boolean;
}): boolean {
  // A catalog-level block is a manual hold for the entire video, even when a
  // different target succeeded or failed transiently. Never leave a phantom
  // automatic retry scheduled while canAttemptSocialPlatform rejects the row.
  if (input.videoCatalogApprovalBlocked) return false;
  return Boolean(input.facebookReelsNextAllowedAt) ||
    input.hasDeferredTargets ||
    input.videoCatalogPublicationPending ||
    (input.retryableOperationalFailures && (input.hasTransientFailure || input.hasSuccesses));
}

export function buildStaleSocialPublishRecoveryMetadata(
  metadataInput: Record<string, unknown> | null | undefined,
  targetPlatformsInput: readonly string[],
  recoveredAt: string,
): {
  metadata: Record<string, unknown>;
  manualReconciliationPlatforms: SocialPlatform[];
  hasPriorSuccess: boolean;
  safeToRetryBeforeProvider: boolean;
} {
  if (!Number.isFinite(Date.parse(recoveredAt))) {
    throw new Error("Stale social publish recovery requires a valid recovery timestamp.");
  }
  const metadata = metadataInput ?? {};
  const declaredInFlight = normalizePlatforms(metadata.inFlightPlatforms);
  const targetPlatforms = normalizePlatforms(targetPlatformsInput);
  const previousManual = normalizePlatforms(metadata.manualReconciliationPlatforms);
  const safeToRetryBeforeProvider =
    metadata.socialPublishClaimPhase === SOCIAL_PUBLISH_CLAIMED_BEFORE_PROVIDER &&
    declaredInFlight.length === 0 &&
    !metadata.inFlightStartedAt &&
    previousManual.length === 0;
  // The 20-minute recovery assumes every target might have reached a provider when the in-flight marker is absent.
  // Only the atomic claim-phase marker proves this worker stopped before the provider-call marker was written.
  // Legacy rows without that proof stay manual: a false hold is safer than an accidental duplicate post.
  const inFlight = safeToRetryBeforeProvider
    ? []
    : declaredInFlight.length > 0 ? declaredInFlight : targetPlatforms;
  const results = normalizeSocialPlatformResults(metadata.platformResults);
  const uncertainPlatforms = inFlight.filter(platform => !isSuccessfulResult(results[platform]));

  for (const platform of uncertainPlatforms) {
    results[platform] = {
      platform,
      ok: false,
      error: "The publisher worker stopped while this provider request was in flight; remote outcome is unknown.",
      requiresReconciliation: true,
      interruptedAt: recoveredAt,
    };
  }

  const manualReconciliationPlatforms = safeToRetryBeforeProvider
    ? previousManual
    : [...new Set([...previousManual, ...uncertainPlatforms])];
  const {
    inFlightPlatforms: _inFlightPlatforms,
    inFlightStartedAt: _inFlightStartedAt,
    socialPublishClaimPhase: _socialPublishClaimPhase,
    socialPublishClaimedAt: _socialPublishClaimedAt,
    ...rest
  } = metadata;
  const hasPriorSuccess = targetPlatforms.some(platform => isSuccessfulResult(results[platform]));

  return {
    metadata: {
      ...rest,
      ...(uncertainPlatforms.length > 0 ? { platformResults: results } : {}),
      manualReconciliationPlatforms,
      inFlightPlatforms: [],
      inFlightStartedAt: null,
      staleRecovery: true,
      staleRecoveryAt: recoveredAt,
    },
    manualReconciliationPlatforms: uncertainPlatforms,
    hasPriorSuccess,
    safeToRetryBeforeProvider,
  };
}
