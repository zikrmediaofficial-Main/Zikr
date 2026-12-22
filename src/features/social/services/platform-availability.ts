import { videoCatalogVerdictIsStale } from "@/features/social/services/video-catalog-verdict";

export type SocialPlatform = "facebook" | "facebook_reels" | "youtube" | "tiktok";

export type SocialPlatformEnvironment = Record<string, string | undefined>;

export type SocialPlatformMetadata = {
  platformResults?: unknown;
  platformAttempts?: unknown;
  authBlocked?: unknown;
  authBlockedPlatforms?: unknown;
  permanentFailure?: unknown;
  permanentFailurePlatforms?: unknown;
  approvalDeferredPlatforms?: unknown;
  unavailablePlatforms?: unknown;
  manualReconciliationPlatforms?: unknown;
  sourceMediaMissing?: unknown;
  writtenArticlePublicationBlocked?: unknown;
  writtenArticlePublicationPending?: unknown;
  videoCatalogApprovalBlocked?: unknown;
  videoCatalogApprovalGateVersion?: unknown;
  videoCatalogApprovalReason?: unknown;
  videoCatalogPublicationPending?: unknown;
  kidsSourceApprovalBlocked?: unknown;
  kidsSourceApprovalPending?: unknown;
  attempts?: unknown;
} | null | undefined;

export type RequestedSocialPlatformsResult =
  | { ok: true; platforms: SocialPlatform[] }
  | { ok: false; error: string };

/**
 * Omitted/empty platform lists intentionally mean "all eligible targets".
 * A malformed or unsupported non-empty list must never silently widen a
 * destructive or publishing action to every platform.
 */
export function parseRequestedSocialPlatforms(value: unknown): RequestedSocialPlatformsResult {
  if (value === undefined || (Array.isArray(value) && value.length === 0)) {
    return { ok: true, platforms: [] };
  }
  if (!Array.isArray(value)) {
    return { ok: false, error: "A platform list must be an array." };
  }
  const supported = new Set<SocialPlatform>(["facebook", "facebook_reels", "youtube", "tiktok"]);
  if (value.some(platform => typeof platform !== "string" || !supported.has(platform as SocialPlatform))) {
    return { ok: false, error: "The platform list contains an unsupported target." };
  }
  return { ok: true, platforms: [...new Set(value as SocialPlatform[])] };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Normalize both the current keyed object and legacy array-shaped result ledger. */
export function normalizeSocialPlatformResults(value: unknown): Record<string, unknown> {
  if (Array.isArray(value)) {
    const entries: Array<[string, unknown]> = [];
    for (const item of value) {
      const row = asRecord(item);
      if (row && typeof row.platform === "string" && row.platform.trim()) {
        entries.push([row.platform, row]);
      }
    }
    return Object.fromEntries(entries);
  }
  return asRecord(value) ?? {};
}

function isValidSocialPlatformResult(value: unknown): boolean {
  if (value === null) return true;
  const result = asRecord(value);
  if (!result || typeof result.ok !== "boolean") return false;
  if (result.ok === true) {
    return typeof result.remoteId === "string" && result.remoteId.trim().length > 0;
  }
  return typeof result.error === "string" && result.error.trim().length > 0;
}

export function hasMalformedSocialPlatformResults(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) {
    const seenPlatforms = new Set<string>();
    return value.some((item) => {
      const row = asRecord(item);
      if (!row || typeof row.platform !== "string" || !row.platform.trim()) return true;
      const platform = row.platform.trim();
      if (seenPlatforms.has(platform)) return true;
      seenPlatforms.add(platform);
      return !isValidSocialPlatformResult(row);
    });
  }
  const record = asRecord(value);
  if (!record) return true;
  return Object.values(record).some((result) => !isValidSocialPlatformResult(result));
}

function metadataPlatforms(value: unknown): SocialPlatform[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (platform): platform is SocialPlatform =>
      platform === "facebook" || platform === "facebook_reels" || platform === "youtube" || platform === "tiktok",
  );
}

export function getEnabledSocialPlatforms(env: SocialPlatformEnvironment): SocialPlatform[] {
  const enabled: SocialPlatform[] = [];
  if (env.SOCIAL_PUBLISH_FACEBOOK_ENABLED === "true") {
    enabled.push("facebook", "facebook_reels");
  }
  if (env.SOCIAL_PUBLISH_YOUTUBE_ENABLED === "true") enabled.push("youtube");
  // Off by default: the adapter is wired, but a platform only becomes a publish
  // target once someone deliberately turns it on for the environment.
  if (env.SOCIAL_PUBLISH_TIKTOK_ENABLED === "true") enabled.push("tiktok");
  return enabled;
}

function hasSuccessfulDelivery(value: unknown): boolean {
  const result = asRecord(value);
  return result?.ok === true && typeof result.remoteId === "string" && result.remoteId.trim().length > 0;
}

export function isAuthBlocked(platform: SocialPlatform, error: unknown): boolean {
  if (typeof error !== "string") return false;
  const value = error.toLowerCase();
  if (platform.startsWith("facebook")) {
    return value.includes("access token") || value.includes("session has expired") ||
      value.includes("oauth") || value.includes("reauthorization_required") ||
      value.includes("reconnect the page");
  }
  if (platform === "youtube") {
    return value.includes("oauth") || value.includes("invalid_grant") ||
      value.includes("invalid_token") || value.includes("access token") ||
      value.includes("unauthorized") || /http\s+401\b/.test(value) ||
      value.includes("missing the required upload/read scopes") ||
      value.includes("insufficientpermissions") || value.includes("insufficient permissions");
  }
  return false;
}

export function mergeAuthBlockedPlatforms(
  previousMetadata: SocialPlatformMetadata,
  targetPlatforms: readonly string[],
  attemptedPlatforms: readonly string[],
  currentFailures: readonly { platform: string; error?: unknown }[],
): SocialPlatform[] {
  const supported = new Set<SocialPlatform>(["facebook", "facebook_reels", "youtube", "tiktok"]);
  const targets = targetPlatforms.filter((platform): platform is SocialPlatform =>
    supported.has(platform as SocialPlatform),
  );
  const attempted = new Set<SocialPlatform>(
    attemptedPlatforms.filter((platform): platform is SocialPlatform =>
      supported.has(platform as SocialPlatform),
    ),
  );
  const previous = metadataPlatforms(previousMetadata?.authBlockedPlatforms);
  const retained = previous.filter((platform) => !attempted.has(platform));

  // Older rows stored only a global Facebook auth flag. Convert it to explicit
  // Facebook targets before a different platform's attempt can overwrite it.
  if (previousMetadata?.authBlocked === true && previous.length === 0) {
    for (const platform of targets) {
      if (platform.startsWith("facebook") && !attempted.has(platform)) {
        retained.push(platform);
      }
    }
  }

  const current = currentFailures
    .filter((failure) =>
      supported.has(failure.platform as SocialPlatform) &&
      isAuthBlocked(failure.platform as SocialPlatform, failure.error),
    )
    .map((failure) => failure.platform as SocialPlatform);

  return [...new Set([...retained, ...current])];
}

export function isPermanentSocialFailure(error: unknown): boolean {
  if (typeof error !== "string") return false;
  return /http\s+422|unprocessable entity|source media unavailable|no supported target|requires video_url|requires an absolute video media url|requires an http\(s\) video media url|youtube watch\/embed|publishing is disabled|not configured|human qa approval/i.test(error);
}

export function isAmbiguousProviderOutcome(error: unknown): boolean {
  if (typeof error !== "string") return false;
  return /http\s+(?:408|425|500|502|503|504)\b|completed without returning a remote post\/video id|\b(?:aborterror|fetch failed|und_err_socket|socket hang up|econnreset|etimedout|econnaborted|network error|timeout|timed out)\b/i.test(error);
}

export function getManualReconciliationPlatforms(metadata: SocialPlatformMetadata): SocialPlatform[] {
  if (metadata?.sourceMediaMissing === true) return [];
  const supported: readonly SocialPlatform[] = ["facebook", "facebook_reels", "youtube", "tiktok"];
  if (hasMalformedSocialPlatformResults(metadata?.platformResults)) return [...supported];
  const results = normalizeSocialPlatformResults(metadata?.platformResults);
  const declaredManualPlatforms = new Set(metadataPlatforms(metadata?.manualReconciliationPlatforms));
  return supported.filter((platform) => {
    const result = asRecord(results[platform]);
    return declaredManualPlatforms.has(platform) ||
      result?.requiresReconciliation === true ||
      isAmbiguousProviderOutcome(result?.error);
  });
}

/**
 * Parse persisted retry counters without allowing malformed JSON metadata to
 * become NaN and poison retry scheduling. Null means the counter is corrupt;
 * callers must fail closed rather than silently resetting the retry budget.
 */
export function normalizeSocialAttemptCount(value: unknown): number | null {
  const parsed = typeof value === "number"
    ? value
    : typeof value === "string" && value.trim().length > 0
      ? Number(value)
      : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Why a platform on a row cannot be attempted, as a code, or null when it can.
 *
 * The boolean below answers "can this run?", and a boolean is all the claim path ever needed. On
 * 2026-12-22 a due row sat unclaimed from 04:30 to 06:32 while the worker's own overdue alarm named
 * it in the same run, and nothing recorded why the selection passed it over: the answer existed as a
 * `return false` and was thrown away. This returns the reason instead, and the boolean is derived
 * from it, so the two can never disagree about a row.
 */
export function explainSocialPlatformAttempt(input: {
  platform: SocialPlatform;
  enabledPlatforms: readonly SocialPlatform[];
  metadata: SocialPlatformMetadata;
  maxAttempts: number;
}): string | null {
  const { platform, enabledPlatforms, metadata, maxAttempts } = input;
  if (metadata?.sourceMediaMissing === true) return "source_media_missing";
  if (metadata?.videoCatalogApprovalBlocked === true && !videoCatalogVerdictIsStale(metadata)) return "catalog_verdict_blocked";
  if (metadata?.kidsSourceApprovalBlocked === true) return "kids_source_approval_blocked";
  if (metadata?.writtenArticlePublicationBlocked === true) return "written_article_publication_blocked";
  if (!enabledPlatforms.includes(platform)) return "platform_not_enabled";
  const rawResults = metadata?.platformResults;
  const hasPlatformResults = rawResults !== null && typeof rawResults === "object";
  const results = normalizeSocialPlatformResults(rawResults);
  const previous = asRecord(results[platform]);
  if (hasSuccessfulDelivery(previous)) return "already_delivered";
  if (getManualReconciliationPlatforms(metadata).includes(platform)) return "manual_reconciliation";
  if (metadataPlatforms(metadata?.approvalDeferredPlatforms).includes(platform)) return "approval_deferred";
  const authBlockedPlatforms = metadataPlatforms(metadata?.authBlockedPlatforms);
  const permanentFailurePlatforms = metadataPlatforms(metadata?.permanentFailurePlatforms);
  if (authBlockedPlatforms.includes(platform)) return "auth_blocked_platform";
  if (permanentFailurePlatforms.includes(platform)) return "permanent_failure_platform";
  if (!Array.isArray(metadata?.permanentFailurePlatforms) && metadata?.permanentFailure === true) return "permanent_failure";
  const hasFacebookResult = Object.keys(results).some((target) => target.startsWith("facebook"));
  if (!hasFacebookResult && authBlockedPlatforms.length === 0 &&
      metadata?.authBlocked === true && platform.startsWith("facebook")) return "auth_blocked_global";
  if (isAuthBlocked(platform, previous?.error)) return "previous_auth_error";
  if (isPermanentSocialFailure(previous?.error)) return "previous_permanent_error";
  const attempts = asRecord(metadata?.platformAttempts);
  const legacyAttempts = normalizeSocialAttemptCount(metadata?.attempts ?? 0);
  const fallbackAttempts = !hasPlatformResults && !(metadata?.authBlocked === true && platform === "youtube") ? legacyAttempts : 0;
  const currentAttempts = normalizeSocialAttemptCount(attempts?.[platform] ?? fallbackAttempts);
  if (!(currentAttempts !== null && currentAttempts < Math.max(1, maxAttempts))) return "attempts_exhausted";
  return null;
}

export function canAttemptSocialPlatform(input: {
  platform: SocialPlatform;
  enabledPlatforms: readonly SocialPlatform[];
  metadata: SocialPlatformMetadata;
  maxAttempts: number;
}): boolean {
  // Derived, not duplicated: the boolean and the reason are one judgement about one row, and the
  // defect this closes was that only the boolean was ever kept.
  return explainSocialPlatformAttempt(input) === null;
}

export function getUnavailableSocialPlatforms(
  targets: readonly SocialPlatform[],
  enabledPlatforms: readonly SocialPlatform[],
): SocialPlatform[] {
  return targets.filter(platform => !enabledPlatforms.includes(platform));
}

/**
 * Return only targets that an administrator may safely requeue. Manual
 * reconciliation can override an ambiguous provider outcome after an explicit
 * no-remote-publication confirmation, but it must never erase a confirmed
 * permanent failure such as an HTTP 422 media rejection.
 */
export function getRetryableSocialPlatforms(
  targets: readonly string[],
  metadata: SocialPlatformMetadata,
  allowAmbiguous = false,
): SocialPlatform[] {
  if (
    metadata?.sourceMediaMissing === true ||
    metadata?.kidsSourceApprovalBlocked === true ||
    metadata?.writtenArticlePublicationBlocked === true
  ) return [];
  // The explicit no-remote-publication override is only for a well-formed
  // ambiguous provider result, never for a corrupt or unparseable ledger.
  if (hasMalformedSocialPlatformResults(metadata?.platformResults)) return [];
  const results = normalizeSocialPlatformResults(metadata?.platformResults);
  const authBlockedPlatforms = metadataPlatforms(metadata?.authBlockedPlatforms);
  const permanentFailurePlatforms = metadataPlatforms(metadata?.permanentFailurePlatforms);
  const approvalDeferredPlatforms = metadataPlatforms(metadata?.approvalDeferredPlatforms);
  const hasPermanentFailureList = Array.isArray(metadata?.permanentFailurePlatforms);
  const manualReconciliation = new Set(getManualReconciliationPlatforms(metadata));
  const hasFacebookResult = Object.keys(results).some((target) => target.startsWith("facebook"));
  const supported: readonly SocialPlatform[] = ["facebook", "facebook_reels", "youtube", "tiktok"];

  return targets.filter((target): target is SocialPlatform => {
    if (!supported.includes(target as SocialPlatform)) return false;
    const platform = target as SocialPlatform;
    const previous = asRecord(results[platform]);
    if (hasSuccessfulDelivery(previous)) return false;
    if (
      authBlockedPlatforms.includes(platform) ||
      permanentFailurePlatforms.includes(platform) ||
      approvalDeferredPlatforms.includes(platform)
    ) return false;
    if (!hasPermanentFailureList && metadata?.permanentFailure === true) return false;
    if (isAuthBlocked(platform, previous?.error) || isPermanentSocialFailure(previous?.error)) return false;
    if (!allowAmbiguous && manualReconciliation.has(platform)) return false;
    // A legacy global Facebook auth flag blocks Facebook only when there is
    // no per-platform Facebook result to identify the affected target.
    if (!hasFacebookResult && authBlockedPlatforms.length === 0 &&
        metadata?.authBlocked === true && platform.startsWith("facebook")) return false;
    return true;
  });
}

export type MissingMediaQueueRecoveryItem = {
  status: string;
  target_platforms: string[] | null;
  metadata: Record<string, unknown> | null;
};

export type MissingMediaQueueRecoveryPatch = {
  status: "queued";
  video_url: string;
  scheduled_at: string;
  published_at: null;
  error_message: null;
  updated_at: string;
  metadata: Record<string, unknown>;
};

/**
 * Release a held Facebook Reels target only after a verified Cloudinary render
 * replaces the missing source. Successful provider IDs on other platforms are
 * preserved; ambiguous or auth-blocked outcomes remain held for manual review.
 */
export function buildMissingMediaQueueRecoveryPatch(input: {
  item: MissingMediaQueueRecoveryItem;
  videoUrl: string;
  now: string;
}): MissingMediaQueueRecoveryPatch | null {
  const { item, videoUrl, now } = input;
  const metadata = item.metadata ?? {};
  if (metadata.sourceMediaMissing !== true) return null;
  if (item.status !== "failed" && item.status !== "partial") return null;
  if (!Array.isArray(item.target_platforms) || !item.target_platforms.includes("facebook_reels")) return null;
  if (!Number.isFinite(Date.parse(now))) return null;

  let delivery: URL;
  try {
    delivery = new URL(videoUrl);
  } catch {
    return null;
  }
  if (delivery.protocol !== "https:" || delivery.hostname !== "res.cloudinary.com" ||
      !delivery.pathname.includes("/video/upload/")) return null;

  const authBlockedPlatforms = metadataPlatforms(metadata.authBlockedPlatforms);
  const approvalDeferredPlatforms = metadataPlatforms(metadata.approvalDeferredPlatforms);
  if (metadata.authBlocked === true || authBlockedPlatforms.includes("facebook_reels") ||
      approvalDeferredPlatforms.includes("facebook_reels")) return null;

  const results = normalizeSocialPlatformResults(metadata.platformResults);
  const facebookResult = asRecord(results.facebook_reels);
  if (!facebookResult || facebookResult.ok !== false || typeof facebookResult.error !== "string") return null;
  if (typeof facebookResult.remoteId === "string" && facebookResult.remoteId.trim()) return null;
  if (facebookResult.requiresReconciliation === true || isAuthBlocked("facebook_reels", facebookResult.error) ||
      isAmbiguousProviderOutcome(facebookResult.error)) return null;

  const error = facebookResult.error.toLowerCase();
  if (!/http\s*422|unprocessable|source media|missing media|cooldown/i.test(error)) return null;

  const permanentFailurePlatforms = Array.isArray(metadata.permanentFailurePlatforms)
    ? metadata.permanentFailurePlatforms.filter((platform): platform is string => typeof platform === "string")
    : null;
  if (permanentFailurePlatforms === null && metadata.permanentFailure === true) return null;
  const remainingPermanentFailurePlatforms = (permanentFailurePlatforms ?? [])
    .filter(platform => platform !== "facebook_reels");
  const nextResults = { ...results };
  delete nextResults.facebook_reels;
  const previousAttempts = asRecord(metadata.platformAttempts) ?? {};

  const nextMetadata: Record<string, unknown> = {
    ...metadata,
    sourceMediaMissing: false,
    sourceMediaMissingAt: null,
    sourceMediaMissingReason: null,
    mediaRecoveredAt: now,
    platformResults: nextResults,
    platformAttempts: { ...previousAttempts, facebook_reels: 0 },
    attempts: 0,
    permanentFailure: remainingPermanentFailurePlatforms.length > 0,
    permanentFailurePlatforms: remainingPermanentFailurePlatforms,
    nextRetryAt: null,
    facebookReelsNextAllowedAt: null,
  };

  return {
    status: "queued",
    video_url: videoUrl,
    scheduled_at: now,
    published_at: null,
    error_message: null,
    updated_at: now,
    metadata: nextMetadata,
  };
}

export const LOCAL_SOCIAL_QUEUE_DELETE_BATCH_LIMIT = 50;

export type LocalSocialQueueDeletionCandidate = {
  status: string;
  target_platforms: readonly string[] | null | undefined;
  metadata?: SocialPlatformMetadata;
  error_message?: unknown;
};

/**
 * A local queue row may be removed only when every target has an explicit,
 * non-ambiguous failure (or was explicitly unavailable) and the row is wholly
 * failed. Partial, successful, legacy-without-ledger, and ambiguous outcomes
 * retain their audit IDs so remote posts cannot become orphaned.
 */
export function getLocalSocialQueueDeletionBlockers(
  item: LocalSocialQueueDeletionCandidate,
): string[] {
  const blockers = new Set<string>();
  if (item.status !== "failed") blockers.add("status_not_fully_failed");

  const targets = Array.isArray(item.target_platforms) ? item.target_platforms : [];
  if (targets.length === 0) blockers.add("missing_targets");

  const results = normalizeSocialPlatformResults(item.metadata?.platformResults);
  const unavailable = new Set(metadataPlatforms(item.metadata?.unavailablePlatforms));
  const supported: readonly SocialPlatform[] = ["facebook", "facebook_reels", "youtube", "tiktok"];

  for (const target of targets) {
    if (!supported.includes(target as SocialPlatform)) {
      blockers.add(target || "unsupported_target");
      continue;
    }

    const result = asRecord(results[target]);
    if (!result) {
      if (!unavailable.has(target as SocialPlatform)) blockers.add(target);
      continue;
    }

    const remoteId = result.remoteId;
    const hasRemoteId =
      typeof remoteId === "string" ? remoteId.trim().length > 0 : remoteId !== null && remoteId !== undefined;
    if (
      result.ok !== false ||
      typeof result.error !== "string" ||
      !result.error.trim() ||
      hasRemoteId ||
      result.requiresReconciliation === true ||
      isAmbiguousProviderOutcome(result.error)
    ) {
      blockers.add(target);
    }
  }

  // Protect unexpected/legacy result entries too, not only declared targets.
  // A remote ID is evidence of a provider-side object even when the provider
  // response was marked failed or the platform is no longer in target_platforms.
  for (const [platform, raw] of Object.entries(results)) {
    const result = asRecord(raw);
    if (!supported.includes(platform as SocialPlatform)) {
      blockers.add(platform || "unsupported_result_platform");
      continue;
    }
    const remoteId = result?.remoteId;
    const hasRemoteId =
      typeof remoteId === "string"
        ? remoteId.trim().length > 0
        : remoteId !== null && remoteId !== undefined;
    if (
      !result ||
      result.ok !== false ||
      typeof result.error !== "string" ||
      !result.error.trim() ||
      hasRemoteId ||
      result.requiresReconciliation === true ||
      isAmbiguousProviderOutcome(result.error)
    ) {
      blockers.add(platform);
    }
  }

  for (const platform of getManualReconciliationPlatforms(item.metadata)) {
    blockers.add(platform);
  }
  if (item.metadata?.sourceMediaMissing === true) blockers.add("source_media_missing");
  if (isAmbiguousProviderOutcome(item.error_message)) blockers.add("unknown_provider_outcome");

  return [...blockers];
}

export function canDeleteLocalSocialQueueItem(
  item: LocalSocialQueueDeletionCandidate,
): boolean {
  return getLocalSocialQueueDeletionBlockers(item).length === 0;
}
