import { assertApprovedAudioSource } from "@/features/media/services/video-audio-source";
import {
  isClayVerseGatedRow,
  publishRowThroughVerseGate,
  verseGateRefusalForItem,
} from "@/features/social/services/verse-gate-publish";
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import { retireCacheForPublishOutcome } from "@/features/social/services/publish-cache-retirement";
import { assertCloudinaryVideoUrl } from "@/features/videos/services/video-media-url";
import { evaluateVideoCatalogPublication, type VideoCatalogPublicationDecision } from "@/features/social/services/video-catalog-publication-policy";
import { VIDEO_CATALOG_PUBLICATION_GATE_VERSION } from "@/features/social/services/video-catalog-verdict";
import { isQuranContentType, preflightSlot, repairQuranCredit, type QuranCreditOutcome } from "@/features/social/services/quran-credit";
import { MAX_DEFERRAL_HISTORY, planSlotDeferral, type DeferralRecord } from "@/features/social/services/slot-deferral";
import { loadVideoPublishSlots } from "@/features/social/services/video-publish-slots";
import type { VideoPublishSlot } from "@/features/social/services/video-publishing-schedule";
import { publishFacebookReelWithIds, publishToFacebook, publishToYoutube } from "@/features/videos/services/video-automation";
import {
  fetchPostStatus,
  initDraftUpload,
  refreshTikTokAccessToken,
  TIKTOK_DRAFT_SCOPE,
  TIKTOK_DRAFT_SENT_STATUS,
  uploadChunks,
  type TikTokPostStatus,
} from "@/features/social/services/tiktok-publish";
import {
  readTikTokCredential,
  saveTikTokCredential,
} from "@/features/social/services/tiktok-oauth-credentials";
import {
  resolveTikTokPublishAccount,
  type ResolvedTikTokPublishAccount,
} from "@/features/social/services/tiktok-publish-account";
import {
  getCreatorPublishAccount,
  readCreatorPublishToken,
  saveCreatorPublishCredential,
} from "@/features/social/services/creator-publish-accounts";
import { claimVideoClipPublishSlot, releaseVideoClipPublishSlot } from "@/features/social/services/video-clip-publish-pacing";
import { getServerEnv } from "@/lib/env";
import { canonicalPublicOrigin } from "@/lib/site";
import { withPublicUrl } from "@/features/social/services/publish-link";
import { getYouTubeUploadRefreshToken } from "@/features/social/services/youtube-oauth-credentials";
import { describeCaptionDrift } from "@/features/social/services/published-caption-drift";
import { youtubeWatchUrlForPublishedQueueRow } from "@/features/social/services/social-published-video-url";
import {
  extractVideoFrameGray,
  guardPublishedVideoGlyphs,
  readVideoDurationSeconds,
} from "@/features/social/services/published-glyph-gate";
import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveYouTubeVideoDisclosure } from "@/features/social/services/youtube-video-disclosure";
import { getFacebookPageCredentials } from "@/features/social/services/facebook-credentials";
import { resolveSocialPublishCutoff } from "@/features/social/services/facebook-queue-recovery-policy";
import { extractFacebookReelsNextAllowedAt, isFacebookReelsCooldownDeferredError } from "@/features/social/services/facebook-reels-rate-limit";
import { nextQuotaReset } from "@/features/social/services/upload-quota-reserve";
import { assertPublishRowsAgree, buildVideoApprovalHoldMetadata, buildVideoApprovalSnapshotHashForRequest, isClipContentType, isVideoContentType, isVideoQueueItemApprovedForPublishing, type VideoPublishRequestSnapshot } from "@/features/videos/services/video-publish-approval";
import { queueRetirementReason, retiredRowMetadata } from "@/features/social/services/queue-retirement";
import { deliveredQueueFinalization } from "@/features/social/services/social-queue-finalization";
import { checkFilmRecitation, citesScripture, isFilmContentType } from "@/features/videos/services/recitation-approval";
import { expandTargetPlatformsForClaim, TARGET_PLATFORMS_DEFAULTED_KEY } from "@/features/social/services/social-target-platform-defaults";
import { claimExpansionNeedsFormat } from "@/features/social/services/social-target-platform-defaults";
import { resolveQueueRowFilmFormat, type ManifestReader } from "@/features/social/services/film-format";
import { readManualEpisodeApproval, verifyManualEpisodeApproval } from "@/features/social/services/social-manual-episode-approval";
import { shouldRestorePurgedPublishedVideo } from "@/features/videos/services/video-media-contract";
import { verifyApprovedMasterBytes } from "@/features/videos/services/master-file-digest";
import {
  buildDueSocialQueueClaimFilter,
  buildSocialPublishLeaseFilter,
  buildVideoSocialQueueUpdateFilter,
  mergeUniqueSocialPublishCandidates,
  requireSocialQueueRows,
  scanSocialQueueCandidatePages,
  SOCIAL_QUEUE_CANDIDATE_SCAN_MAX_ROWS,
  selectEligibleSocialPublishItems,
  validateStoredSocialTargetPlatforms,
} from "@/features/social/services/social-queue-selection";
import { getPublishedVideoStagingCleanupEligibleAt, PUBLISHED_VIDEO_CLEANUP_POSTGREST_FILTER, shouldRetryPublishedVideoCleanup } from "@/features/social/services/published-video-cleanup";
import { patchSocialQueueMetadataWithCas } from "@/features/social/services/social-queue-metadata";
import { buildNextRowVersionUpdatedAt } from "@/lib/supabase/row-version";
import { buildSocialClaimRejectionRecord, socialClaimRejectionState } from "@/features/social/services/social-claim-rejection-record";
import { linkPublishedFilmToCard } from "@/features/videos/services/catalog-card-link";
import {
  buildKidsSocialCatalogReconciliationQuery,
  buildKidsCatalogSyncFailureState,
  isKidsSocialCatalogPublicationInSync,
  isKidsCatalogReconciliationEnabled,
  resolveKidsSocialCatalogPublicationSnapshot,
  shouldResetKidsCatalogSyncAfterPublicationChange,
  KIDS_SOCIAL_CATALOG_RECONCILIATION_MAX_ROWS,
  KIDS_SOCIAL_CATALOG_RECONCILIATION_PAGE_SIZE,
} from "@/features/social/services/kids-social-catalog-reconciliation";
import { buildSocialPublishClaimMetadata, buildSocialPublishInFlightMetadata, buildStaleSocialPublishRecoveryFilter, buildStaleSocialPublishRecoveryMetadata, clearRevalidatedSocialApprovalDeferrals, clearSocialPublishInFlightMetadata, shouldScheduleSocialPublishRetry } from "@/features/social/services/social-publish-recovery-policy";
import { isEligibleKidsWrittenPostForPublishing, isKidsWrittenPostCandidate, isUnclassifiedKidsSocialQueueItem, isKidsWrittenSourceReservation, type CurrentKidsStory } from "@/features/social/services/written-content";
import { canAttemptSocialPlatform, getEnabledSocialPlatforms, getManualReconciliationPlatforms, getUnavailableSocialPlatforms, isAmbiguousProviderOutcome, isAuthBlocked, isPermanentSocialFailure, mergeAuthBlockedPlatforms, normalizeSocialAttemptCount, normalizeSocialPlatformResults } from "@/features/social/services/platform-availability";

export type SocialPlatform = "facebook" | "facebook_reels" | "youtube" | "tiktok";
export type SocialQueueStatus =
  "queued" | "processing" | "published" | "awaiting_creator" | "partial" | "failed" | "retired";

export interface SocialPublishQueueItem {
  id: string;
  content_type: string;
  content_id: string | null;
  title: string;
  body: string | null;
  image_url: string | null;
  video_url: string | null;
  target_platforms: SocialPlatform[];
  status: SocialQueueStatus;
  scheduled_at: string | null;
  published_at: string | null;
  error_message: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

type PlatformResult = {
  platform: SocialPlatform;
  ok: boolean;
  remoteId?: string | null;
  videoId?: string;
  error?: string;
  requiresReconciliation?: boolean;
  approvalBlocked?: boolean;
  providerCallSkipped?: boolean;
  videoCatalogApprovalBlocked?: boolean;
  videoCatalogPublicationPending?: boolean;
  /** The publish-path verse gate refused this row: no platform call was made and the reason is in `error`. */
  verseGateBlocked?: boolean;
  /**
   * The publish-path verse gate could not run, so nothing was decided about the film. Held and
   * retried with the reason on the row - never counted as a failure of the film.
   */
  verseGateUnavailable?: boolean;
  /**
   * The film was handed to the person instead of published: it is sitting in their
   * TikTok inbox as a draft. It is a delivered result (so the same film is never
   * sent twice) and it is not a publication, which is why the row's status says so.
   */
  awaitingCreator?: boolean;
  /** The caption the draft should have had. TikTok's draft endpoint carries none, so the row shows it for copying. */
  draftCaption?: string | null;
};

function siteUrl() {
  // Reader-visible origin for published posts: the canonical public host.
  return canonicalPublicOrigin();
}

function assertPublishableVideoUrl(videoUrl: string, target: "facebook" | "youtube" | "tiktok") {
  return assertCloudinaryVideoUrl(videoUrl, target);
}

function publicUrl(item: SocialPublishQueueItem) {
  const publicPath = item.metadata?.publicPath;
  if (typeof publicPath === "string" && publicPath.startsWith("/")) {
    const base = siteUrl();
    if (!base) throw new Error("NEXT_PUBLIC_SITE_URL is not configured for social publishing");
    return `${base}${publicPath}`;
  }
  return siteUrl();
}

const SOCIAL_DEFAULT_MAX_ATTEMPTS = 5;
const SOCIAL_MAX_ATTEMPTS_CAP = 8;

function socialMaxAttempts(metadata: Record<string, unknown> | null) {
  const configured = Number(metadata?.maxAttempts ?? process.env.SOCIAL_MAX_RETRIES ?? SOCIAL_DEFAULT_MAX_ATTEMPTS);
  return Math.max(1, Math.min(SOCIAL_MAX_ATTEMPTS_CAP, Number.isFinite(configured) ? Math.floor(configured) : SOCIAL_DEFAULT_MAX_ATTEMPTS));
}

/**
 * Whether a YouTube failure is the daily quota running out rather than the upload failing.
 *
 * YouTube answers a spent quota with quotaExceeded or dailyLimitExceeded, in the API reason or in the
 * message. The two need opposite handling: a failed upload is a fact about the film, a spent quota is a
 * fact about the day.
 */
function isYoutubeQuotaExhaustedError(message: string | null | undefined): boolean {
  const text = String(message ?? "").toLowerCase();
  return /quotaexceeded|quota exceeded|dailylimitexceeded|daily limit exceeded|uploadlimitexceeded|exceeded your quota/.test(text);
}

type PlatformFailureLike = { platform: string; error?: string | null };

/**
 * Split a run's operational failures into the ones a quota wall caused and the rest.
 *
 * A quota failure is not counted as an attempt and does not make the row partial or failed: the row
 * keeps its attempts, waits for the next Pacific midnight, and is retried then. Everything else is
 * left exactly as it was, including a run where a real failure sits beside a quota one.
 */
export function resolveYoutubeQuotaDeferral<T extends PlatformFailureLike>(input: {
  operationalFailures: ReadonlyArray<T>;
  successes: number;
  now: Date;
}): {
  youtubeQuotaNextAllowedAt: string | null;
  nonQuotaOperationalFailures: T[];
  onlyQuotaDeferred: boolean;
} {
  const quotaExhausted = input.operationalFailures.filter(failure =>
    failure.platform === "youtube" && isYoutubeQuotaExhaustedError(failure.error),
  );
  const nonQuotaOperationalFailures = input.operationalFailures.filter(failure => !quotaExhausted.includes(failure));
  const youtubeQuotaNextAllowedAt = quotaExhausted.length > 0 ? nextQuotaReset(input.now).toISOString() : null;
  return {
    youtubeQuotaNextAllowedAt,
    nonQuotaOperationalFailures,
    onlyQuotaDeferred: youtubeQuotaNextAllowedAt !== null && input.successes === 0 && nonQuotaOperationalFailures.length === 0,
  };
}

function socialRetryDelayMinutes(attempt: number, itemId: string) {
  const seed = [...itemId].reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const safeAttempt = normalizeSocialAttemptCount(attempt) ?? 0;
  return Math.min(240, 2 ** Math.min(Math.max(0, safeAttempt - 1), 7) + (seed % 6));
}

async function markQueueItem(
  itemId: string,
  status: SocialQueueStatus,
  patch: Record<string, unknown> = {},
  expectedLease?: { status: SocialQueueStatus; updatedAt: string },
): Promise<boolean> {
  const now = new Date();
  const updatedAt = expectedLease
    ? buildNextRowVersionUpdatedAt(expectedLease.updatedAt, now)
    : now.toISOString();
  const filter = expectedLease
    ? buildSocialPublishLeaseFilter(itemId, expectedLease.status, expectedLease.updatedAt)
    : `id=eq.${encodeURIComponent(itemId)}`;
  const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
    `/rest/v1/social_publish_queue?${filter}`,
    {
      method: "PATCH",
      headers: { Prefer: expectedLease ? "return=representation" : "return=minimal" },
      body: JSON.stringify({
        ...patch,
        status,
        updated_at: updatedAt,
      }),
    }
  );
  return !expectedLease || (Array.isArray(updated) && updated.length > 0);
}

async function hasFilmRecitationApproval(item: SocialPublishQueueItem, request: VideoPublishRequestSnapshot | null): Promise<boolean> {
  // isFilmContentType, not a literal: the quran films are ours to assemble too, and the literal made
  // every one of them skip this gate by construction.
  if (!isFilmContentType(item.content_type)) return true;
  const content = request?.content;
  const verdict = await checkFilmRecitation({
    contentType: item.content_type,
    content: content && typeof content === "object" && !Array.isArray(content)
      ? content as Record<string, unknown> : null,
    metadata: item.metadata ?? null,
    storageUrl: getServerEnv().SUPABASE_URL,
    videoUrl: item.video_url,
  });
  if (!verdict.ok) console.warn(`[social-publishing] holding film ${item.id}: ${verdict.reason}`);
  return verdict.ok;
}

/**
 * The rights check at dispatch, which is the call site that matters most.
 *
 * The render refuses an unregistered recitation before a film is made, but a row that already exists and is
 * queued reaches the channel without anyone looking at it again - and that is the case tonight proved we get
 * wrong. So the same register is read here, on the way out, and a film whose source is not in it is held
 * with the reason named rather than published and taken down.
 */
export function hasApprovedAudioSource(item: Pick<SocialPublishQueueItem, "id">, request: Pick<VideoPublishRequestSnapshot, "content"> | null): boolean {
  const content = request?.content;
  if (!content || typeof content !== "object" || Array.isArray(content)) return true;
  const row = content as Record<string, unknown>;
  const recitationSourceId = typeof row.recitationSourceId === "string" ? row.recitationSourceId : null;
  const audioUrl = typeof row.audioUrl === "string" ? row.audioUrl : null;
  // A film that plays four ayahs plays four files, and naming one of them would be a half-truth in the
  // field whose whole job is to prove where the audio came from. `recitationAudioUrls` carries the set;
  // every entry is checked, so a row cannot list its one approved file and play three others.
  const declaredAudioUrls = Array.isArray(row.recitationAudioUrls)
    ? row.recitationAudioUrls.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    : [];
  // A film that cites a verse and says nothing about recitation is indistinguishable from a row that
  // forgot to declare one. On 20 December row 57c0230e carried a verse source, TTS narration and no
  // declaration at all, and nothing here asked it to say which it was. The declaration is what turns
  // the silence into a fact; a film with no recitation is accepted the moment it says so.
  const declaresNothing =
    !recitationSourceId && !(audioUrl && audioUrl.startsWith("bundled-quran://")) && declaredAudioUrls.length === 0;
  if (declaresNothing && citesScripture(row) && row.hasRecitation !== false) {
    console.warn(
      `[social-publishing] holding film ${item.id}: the row cites a verse and declares nothing about ` +
        `recitation; a film that carries no recitation must declare hasRecitation: false`,
    );
    return false;
  }
  // Only films that play a recitation are in scope: a TTS narration has no register entry to check.
  if (declaresNothing) return true;
  const verdict = assertApprovedAudioSource({ sourceId: recitationSourceId, urls: [audioUrl, ...declaredAudioUrls] });
  if (!verdict.ok) console.warn(`[social-publishing] holding film ${item.id}: ${verdict.reason}`);
  return verdict.ok;
}

/**
 * The film a clip was cut from, read from the clip's own block.
 *
 * The approval gate cannot look this up itself - it is a pure function over rows - so the caller that has a
 * database connection fetches it. A clip whose parent cannot be read returns null, and null is a refusal
 * inside the gate rather than a pass: an approval nobody could verify is not an inherited approval.
 */
async function loadClipParentRequest(
  contentType: string,
  request: { content: unknown } | null | undefined,
): Promise<VideoPublishRequestSnapshot | null> {
  if (!isClipContentType(contentType)) return null;
  const content = request?.content && typeof request.content === "object" && !Array.isArray(request.content)
    ? (request.content as Record<string, unknown>)
    : null;
  const clip = content?.clip && typeof content.clip === "object" && !Array.isArray(content.clip)
    ? (content.clip as Record<string, unknown>)
    : null;
  const parentRequestId = typeof clip?.parentRequestId === "string" ? clip.parentRequestId.trim() : "";
  if (!parentRequestId) return null;
  const rows = await supabaseServerAdminRequest<VideoPublishRequestSnapshot[]>(
    "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(parentRequestId) +
      "&select=status,category,video_url,source_hash,content_hash,template_version,content&limit=2",
  );
  if (!Array.isArray(rows) || rows.length !== 1) return null;
  return rows[0];
}

async function hasVideoApprovalForQueueItem(item: SocialPublishQueueItem): Promise<boolean> {
  if (item.metadata?.sourceMediaMissing === true) return false;
  // A clip is a video row even though its content type does not end in `_video`. Before this it fell through
  // the next line as "not a video", which is a clip publishing with nothing checked at all.
  if (!isVideoContentType(item.content_type) && !isClipContentType(item.content_type)) return true;
  if (!item.content_id || !item.video_url) return false;
  const manual = await verifyManualEpisodeApproval(item.metadata ?? null, item.video_url);
  if (manual.ok) {
    console.log("[social-publishing] Handmade episode approved for publishing by", manual.approval.approver, "at", manual.approval.approvedAt, "item", item.id);
    return hasFilmRecitationApproval(item, null);
  }
  if (item.metadata?.manualEpisodeApproval !== undefined) {
    console.error("[social-publishing] Manual episode approval rejected:", manual.ok ? "ok" : manual.reason, "item", item.id);
  }
  try {
    const rows = await supabaseServerAdminRequest<Array<{ status: string; category: string; video_url: string | null; source_hash: string | null; content_hash: string | null; template_version: string | null; content: unknown }>>(
      '/rest/v1/video_generation_requests?id=eq.' + encodeURIComponent(item.content_id) + '&select=status,category,video_url,source_hash,content_hash,template_version,content&limit=1',
    );
    const request = rows?.[0] ?? null;
    // A clip inherits its parent's approval, and the two checks below read the audio the film declares. For a
    // clip that is the parent's row: the clip's own audio URL is a trim, which names no catalogue reciter.
    const parentRequest = await loadClipParentRequest(item.content_type, request);
    const approvalRequest = parentRequest ?? request;
    return isVideoQueueItemApprovedForPublishing({
      contentType: item.content_type,
      contentId: item.content_id,
      queuedVideoUrl: item.video_url,
      request,
      parentRequest,
    }) && hasApprovedAudioSource(item, approvalRequest) && await hasFilmRecitationApproval(item, approvalRequest);
  } catch (error) {
    console.error("[social-publishing] Video approval lookup failed; holding video item:", item.id, error);
    return false;
  }
}

async function checkVideoCatalogPublication(item: SocialPublishQueueItem): Promise<VideoCatalogPublicationDecision> {
  if (!isVideoContentType(item.content_type)) return { status: "approved" };
  if (!item.content_id || !item.video_url) {
    return { status: "blocked", reason: "Video queue item is missing its generation request ID or source URL." };
  }

  // A handmade film has no generation request and no factory catalog row. Its provenance is the
  // per-episode approval: the exact bytes by sha256, plus every field that approval requires.
  // Only a verified approval skips the catalog gate; anything else falls through to it, or is
  // refused outright so it cannot sit at "pending" looking healthy.
  if (item.metadata?.manualEpisodeApproval !== undefined) {
    const manual = await verifyManualEpisodeApproval(item.metadata ?? null, item.video_url);
    if (manual.ok) return { status: "approved" };
    return {
      status: "blocked",
      reason: "Manual episode approval was rejected: " + manual.reason + ". A handmade film publishes only on a verified approval.",
    };
  }

  try {
    const requestRows = await supabaseServerAdminRequest<Array<VideoPublishRequestSnapshot>>(
      "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(item.content_id) +
        "&select=status,category,video_url,source_hash,content_hash,template_version,content&limit=2",
    );
    if (!Array.isArray(requestRows) || requestRows.length === 0) {
      return { status: "pending", reason: "The video generation request is not available for catalog revalidation." };
    }
    if (requestRows.length !== 1) {
      return { status: "blocked", reason: "The video generation request ID is not unique." };
    }
    const request = requestRows[0];
    if (request.status !== "completed" || !request.video_url || request.video_url.trim() !== item.video_url.trim()) {
      return { status: "blocked", reason: "The current generation request no longer matches the queued video asset." };
    }
    const requestContent = request.content && typeof request.content === "object" && !Array.isArray(request.content)
      ? request.content as Record<string, unknown>
      : null;
    const expectedApprovalSnapshotHash = buildVideoApprovalSnapshotHashForRequest(request);
    if (!expectedApprovalSnapshotHash) {
      return { status: "blocked", reason: "The current generation request does not have a complete approval fingerprint." };
    }

    // Ask for the row that IS the output of this generation, not every row that mentions it. A card
    // that has been given a film carries the request id too - catalog-card-link writes it there on
    // purpose, because that is how a card remembers its film - and counting it made every linked card
    // ambiguous: on 2026-12-21 adhkar-morning-evidence and the film's own catalog row both named
    // 7ad2822c, and the reels leg was refused with "maps to multiple catalog rows" one second after the
    // card was published. A row that is an output says so: it names the generator that produced it.
    const outputRows = await supabaseServerAdminRequest<Array<{ published: boolean | null; metadata: unknown }>>(
      "/rest/v1/videos?metadata->>videoGenerationRequestId=eq." +
        encodeURIComponent(item.content_id) +
        "&metadata->>generator=not.is.null&select=published,metadata&limit=2",
    );
    let rows: Array<{ published: boolean | null; metadata: unknown }> = Array.isArray(outputRows) ? outputRows : [];
    if (rows.length === 0) {
      // A film row written before the marker existed still has to publish. Fall back to the unfiltered
      // read this gate used before the marker question, so nothing that worked stops working; the
      // ambiguity check still applies to whatever that read returns.
      const legacyRows = await supabaseServerAdminRequest<Array<{ published: boolean | null; metadata: unknown }>>(
        "/rest/v1/videos?metadata->>videoGenerationRequestId=eq." +
          encodeURIComponent(item.content_id) +
          "&select=published,metadata&limit=2",
      );
      rows = Array.isArray(legacyRows) ? legacyRows : [];
    }
    if (rows.length === 0) {
      return { status: "pending", reason: "The video is not registered in the public catalog yet." };
    }
    if (rows.length !== 1) {
      return { status: "blocked", reason: "The video generation request maps to multiple catalog rows." };
    }

    // The four copies of one artifact, checked together before anything is sent. Each has been
    // wrong separately on 2026-12-13: the catalog's videoUrl, its generatedVideoUrl, the request's
    // master and the queue's video_url. A publish reads whichever one its path selects, so the only
    // safe precondition is that all four name the same film.
    const catalogMetadata = (rows[0]?.metadata && typeof rows[0].metadata === "object")
      ? rows[0].metadata as Record<string, unknown>
      : {};
    // The queue file is already checked against the approval here. Use that measured digest as the
    // queue-side identity, then let the catalog gate compare the remaining URL references. This
    // avoids downloading the large queued film twice on older rows without a recorded master sha.
    const masterBytes = await verifyApprovedMasterBytes({
      videoUrl: item.video_url,
      requestContent,
      allowFilenameTag: true,
    });
    const requestMediaStorage = requestContent?.mediaStorage && typeof requestContent.mediaStorage === "object" && !Array.isArray(requestContent.mediaStorage)
      ? requestContent.mediaStorage as Record<string, unknown>
      : {};
    const catalogMaster = catalogMetadata.master && typeof catalogMetadata.master === "object" && !Array.isArray(catalogMetadata.master)
      ? catalogMetadata.master as Record<string, unknown>
      : {};
    const catalogVideoUrl = typeof catalogMetadata.videoUrl === "string" ? catalogMetadata.videoUrl : null;
    const catalogGeneratedVideoUrl = typeof catalogMetadata.generatedVideoUrl === "string" ? catalogMetadata.generatedVideoUrl : null;
    const recordedCatalogUrl = typeof catalogMaster.url === "string" ? catalogMaster.url : null;
    try {
      await assertPublishRowsAgree({
        queueVideoUrl: item.video_url,
        requestVideoUrl: request.video_url,
        catalogVideoUrl,
        catalogGeneratedVideoUrl,
        queueSha256: masterBytes.ok ? masterBytes.digest.sha256 : null,
        requestSha256: typeof requestMediaStorage.sha256 === "string" ? requestMediaStorage.sha256 : null,
        catalogSha256: catalogVideoUrl === recordedCatalogUrl && typeof catalogMaster.sha256 === "string" ? catalogMaster.sha256 : null,
        catalogGeneratedSha256: catalogGeneratedVideoUrl === recordedCatalogUrl && typeof catalogMaster.sha256 === "string" ? catalogMaster.sha256 : null,
        requestBytes: Number.isSafeInteger(requestMediaStorage.bytes) ? Number(requestMediaStorage.bytes) : null,
        catalogBytes: catalogVideoUrl === recordedCatalogUrl && Number.isSafeInteger(catalogMaster.bytes) ? Number(catalogMaster.bytes) : null,
        catalogGeneratedBytes: catalogGeneratedVideoUrl === recordedCatalogUrl && Number.isSafeInteger(catalogMaster.bytes) ? Number(catalogMaster.bytes) : null,
        requestQaStatus: (() => {
          const qa = requestContent?.automatedVideoQa;
          return qa && typeof qa === "object" ? String((qa as Record<string, unknown>).status ?? "") : null;
        })(),
        queueQaStatus: (() => {
          const qa = item.metadata?.automatedVideoQa;
          return qa && typeof qa === "object" ? String((qa as Record<string, unknown>).status ?? "") : null;
        })(),
      });
    } catch (agreementError) {
      return {
        status: "blocked",
        reason: agreementError instanceof Error ? agreementError.message : "The publish rows disagree.",
      };
    }
    // The gate above answers whether every row points to the same film. This check separately
    // answers whether the approved content is the film the queue will upload.
    if (!masterBytes.ok) {
      console.warn("[social-publishing] The published file does not match the approved film:", item.id, masterBytes.reason);
    }
    return evaluateVideoCatalogPublication({
      contentId: item.content_id,
      queuedVideoUrl: item.video_url,
      requestAudience: requestContent?.audience,
      queueAudience: item.metadata?.audience,
      queueKidsContentQaStatus: item.metadata?.kidsContentQaStatus,
      masterBytesVerified: masterBytes.ok,
      masterBytesReason: masterBytes.ok ? null : masterBytes.reason,
      row: rows[0],
    });
  } catch (error) {
    console.error("[social-publishing] Video catalog publication check failed; holding queue item:", item.id, error);
    return { status: "pending", reason: "The public video catalog could not be verified." };
  }
}

function hasPriorSuccessfulSocialPlatform(metadata: Record<string, unknown> | null): boolean {
  const results = normalizeSocialPlatformResults(metadata?.platformResults);
  return Object.values(results).some((result) => {
    if (!result || typeof result !== "object" || Array.isArray(result)) return false;
    const record = result as Record<string, unknown>;
    return record.ok === true && typeof record.remoteId === "string" && record.remoteId.trim().length > 0;
  });
}

type WrittenPostSourceApproval = "not_applicable" | "approved" | "blocked" | "unavailable";

function isKidsWrittenQueueItem(item: SocialPublishQueueItem): boolean {
  const metadata = item.metadata ?? {};
  const publicPath = typeof metadata.publicPath === "string" ? metadata.publicPath : "";
  return metadata.audience === "kids" ||
    isKidsWrittenPostCandidate(item) ||
    publicPath === "/kids" ||
    publicPath.startsWith("/kids/");
}

async function checkWrittenPostSourceApproval(
  item: SocialPublishQueueItem,
): Promise<WrittenPostSourceApproval> {
  const contentType = typeof item.content_type === "string" ? item.content_type.trim().toLowerCase() : "";
  if (isVideoContentType(contentType)) return "not_applicable";
  if (isUnclassifiedKidsSocialQueueItem(item)) return "blocked";
  if (contentType !== "written_post") return "not_applicable";

  const metadata = item.metadata ?? {};
  const sourceId = item.content_id;
  const kidsPost = isKidsWrittenQueueItem(item);
  if (kidsPost) {
    if (!isKidsWrittenPostCandidate(item) || metadata.audience !== "kids") return "blocked";
    if (!sourceId || metadata.kidsContentId !== sourceId) return "blocked";

    try {
      const rows = await supabaseServerAdminRequest<CurrentKidsStory[]>(
        "/rest/v1/kids_content?id=eq." + encodeURIComponent(sourceId) +
          "&select=id,slug,title_ar,age_group,type,published,is_active,metadata&limit=2",
      );
      if (!Array.isArray(rows)) throw new Error("Kids source lookup returned invalid data.");
      if (rows.length !== 1) return "blocked";
      return isEligibleKidsWrittenPostForPublishing(item, rows[0]) ? "approved" : "blocked";
    } catch (error) {
      console.error("[social-publishing] Kids written-post approval lookup failed; holding item:", item.id, error);
      return "unavailable";
    }
  }

  if (!sourceId) return "blocked";
  try {
    const articles = await supabaseServerAdminRequest<Array<{ id: string; published: unknown; metadata: unknown }>>(
      "/rest/v1/articles?id=eq." + encodeURIComponent(sourceId) +
        "&select=id,published,metadata&limit=2",
    );
    if (!Array.isArray(articles)) throw new Error("Written article publication lookup returned invalid data.");
    if (articles.length !== 1) return "blocked";
    if (isKidsWrittenSourceReservation(articles[0].metadata)) return "blocked";
    if (articles[0].published === true) return "approved";
    if (typeof articles[0].published !== "boolean") {
      throw new Error("Written article publication flag is invalid.");
    }

    const scheduledRows = await supabaseServerAdminRequest<Array<{ id: string }>>(
      "/rest/v1/content_publish_queue?content_table=eq.articles&content_id=eq." +
        encodeURIComponent(sourceId) +
        "&status=in.(queued,processing)&select=id&limit=2",
    );
    if (!Array.isArray(scheduledRows)) {
      throw new Error("Written article publication schedule lookup returned invalid data.");
    }
    return scheduledRows.length > 0 ? "unavailable" : "blocked";
  } catch (error) {
    console.error("[social-publishing] Written article publication lookup failed; holding item:", item.id, error);
    return "unavailable";
  }
}

/**
 * The rows a handmade film may publish on.
 *
 * A handmade film has no factory QA chain to approve it: no qualityReview and no automated QA
 * snapshot, because nothing rendered it. Its provenance is the per-episode approval, and that
 * approval only counts while the media it names is the media in the row - so this hashes the file
 * the publisher is about to upload and compares it with the approved sha256. A row that says
 * "approved" and points at a film that changed since is worse than a row with no approval at all.
 *
 * The catalog gate has accepted this provenance since 2026-12-14. This selection gate did not, so
 * a handmade row sat in the queue looking eligible and was never claimed: the publisher reported a
 * green run and processed nothing.
 *
 * The verifier is injectable so the refusal paths can be tested without a network fetch.
 */
/**
 * One download per publish.
 *
 * The glyph gate reads the master with ffmpeg, and the platform upload then read it again with
 * fetch, so one publish pulled the same film twice from a metered delivery account. On 2026-12-20
 * that account held 21.20 of 25 free-plan credits with 3.80 left, and 81 publish runs on the 19th
 * is the shape of what was draining it. Staging the master once makes the file that was checked
 * the file that was uploaded, which is the only version of "we gated what we published" that is
 * literally true, and it halves the reads.
 *
 * The file is not deleted: this runs in a job container that is discarded, and a stable path per
 * video is easier to inspect when a publish fails than a directory that vanished.
 */
async function stagePublishMaster(mediaUrl: string, videoId: string): Promise<{ path: string; bytes: Uint8Array }> {
  const path = join(tmpdir(), "zikr-publish-" + videoId.replace(/[^A-Za-z0-9_-]/g, "") + ".mp4");
  const response = await fetch(mediaUrl, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) {
    throw new Error("could not read the video master (HTTP " + response.status + ")");
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength === 0) throw new Error("the video master was empty");
  await writeFile(path, bytes);
  return { path, bytes };
}

export async function approveManualEpisodeQueueItems(
  items: readonly SocialPublishQueueItem[],
  verify: (metadata: Record<string, unknown> | null, videoUrl: string | null) => Promise<{ ok: boolean; reason?: string }> = verifyManualEpisodeApproval,
): Promise<Set<string>> {
  const approved = new Set<string>();
  for (const item of items) {
    if (item.metadata?.manualEpisodeApproval === undefined) continue;
    if (!item.video_url) continue;
    const result = await verify(item.metadata ?? null, item.video_url);
    if (result.ok) approved.add(item.id);
    else console.warn("[social-publishing] Manual episode approval rejected for queue item", item.id + ":", result.reason ?? "unknown");
  }
  return approved;
}

export async function getApprovedVideoQueueItemIds(
  items: readonly SocialPublishQueueItem[],
): Promise<Set<string>> {
  const videoItems = items.filter((item) => isVideoContentType(item.content_type) && item.metadata?.sourceMediaMissing !== true);
  const contentIds = [...new Set(
    videoItems
      .map((item) => item.content_id)
      .filter((id): id is string => typeof id === "string" && id.length > 0),
  )];
  // A handmade film queued without a generation request id has no content id to look up, and it
  // must not be dropped by the factory lookup's early exit: its approval is the provenance, so the
  // manual rule below still gets to answer for it.
  const manualOnly = async (approved: Set<string>) => {
    const manualIds = await approveManualEpisodeQueueItems(
      videoItems.filter((item) => !approved.has(item.id)),
    );
    for (const id of manualIds) approved.add(id);
    return approved;
  };
  if (contentIds.length === 0) {
    // Held the same way as the factory path below: one bad read must hold the batch's video
    // items, not take the publishing run down.
    try {
      return await manualOnly(new Set());
    } catch (error) {
      console.error("[social-publishing] Batch video approval lookup failed; holding video items:", error);
      return new Set();
    }
  }

  try {
    const filter = contentIds.map((id) => encodeURIComponent(id)).join(",");
    const rows = await supabaseServerAdminRequest<Array<VideoPublishRequestSnapshot & { id: string }>>(
      `/rest/v1/video_generation_requests?id=in.(${filter})&select=id,status,category,video_url,source_hash,content_hash,template_version,content`,
    );
    const requestsById = new Map<string, VideoPublishRequestSnapshot>();
    for (const row of rows ?? []) {
      const { id, ...request } = row;
      requestsById.set(id, request);
    }

    const approvedIds = new Set<string>();
    for (const item of videoItems) {
      if (!item.content_id || !item.video_url) continue;
      const request = requestsById.get(item.content_id) ?? null;
      if (!isVideoQueueItemApprovedForPublishing({
        contentType: item.content_type,
        contentId: item.content_id,
        queuedVideoUrl: item.video_url,
        request,
      })) {
        continue;
      }
      if (!(await hasFilmRecitationApproval(item, request))) continue;
      approvedIds.add(item.id);
    }
    return manualOnly(approvedIds);
  } catch (error) {
    console.error("[social-publishing] Batch video approval lookup failed; holding video items:", error);
    return new Set();
  }
}

export async function getPendingSocialPublishItems(
  limit = 10,
  enabledPlatforms: readonly SocialPlatform[] = getEnabledSocialPlatforms(process.env),
  /**
   * Told once per row this selection passes over, with the reason.
   *
   * Optional so every existing caller keeps working. The claim path passes a logger, because on
   * 2026-12-22 a due row was passed over from 04:30 to 06:32 while the worker's own overdue alarm
   * named it in the same run, and the reason existed only as a `return false` nobody wrote down.
   */
  onReject?: (entry: { id: string; reason: string; detail?: string }) => void,
): Promise<SocialPublishQueueItem[]> {
  const now = encodeURIComponent(new Date().toISOString());
  const createdSince = encodeURIComponent(resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER));
  const effectiveLimit = Math.max(1, Math.min(100, Math.floor(limit) || 1));
  // Page beyond held/terminal rows instead of allowing the first bounded
  // PostgREST window to starve later eligible video or written-post items.
  const candidateLimit = 500;
  const maxAttemptsFor = (metadata: Record<string, unknown> | null) => socialMaxAttempts(metadata);
  const statusPriority: SocialQueueStatus[] = ["partial", "queued", "failed"];
  try {
    const select = "id,content_type,content_id,title,body,image_url,video_url,target_platforms,status,scheduled_at,published_at,error_message,metadata,created_at,updated_at";
    const dueAndRecent = `or=(scheduled_at.is.null,scheduled_at.lte.${now})&created_at=gte.${createdSince}&select=${select}&order=scheduled_at.asc.nullsfirst,created_at.asc,id.asc`;
    const isRunnableCandidate = (item: SocialPublishQueueItem) => {
      const targetValidation = validateStoredSocialTargetPlatforms(item.target_platforms);
      return !targetValidation.ok || targetValidation.platforms.some((platform) =>
        canAttemptSocialPlatform({
          platform,
          enabledPlatforms,
          metadata: item.metadata ?? {},
          maxAttempts: maxAttemptsFor(item.metadata),
        }),
      );
    };
    const scanCandidates = async (query: string, label: string, targetCount: number) => {
      const approvedVideoQueueItemIds = new Set<string>();
      const checkedVideoQueueVersions = new Map<string, string>();
      const scan = await scanSocialQueueCandidatePages({
        pageSize: candidateLimit,
        maxRows: SOCIAL_QUEUE_CANDIDATE_SCAN_MAX_ROWS,
        fetchPage: async (offset, pageSize) => {
          const rows = await supabaseServerAdminRequest<SocialPublishQueueItem[]>(
            `/rest/v1/social_publish_queue?${query}&limit=${pageSize}&offset=${offset}`,
          );
          return requireSocialQueueRows<SocialPublishQueueItem>(rows, label);
        },
        hasEnoughCandidates: async (rows) => {
          const runnable = rows.filter(isRunnableCandidate);
          const newVideoItems = runnable.filter((item) => {
            if (!isVideoContentType(item.content_type)) return false;
            const version = typeof item.updated_at === "string" ? item.updated_at : "";
            if (checkedVideoQueueVersions.get(item.id) === version) return false;
            checkedVideoQueueVersions.set(item.id, version);
            approvedVideoQueueItemIds.delete(item.id);
            return true;
          });
          const newlyApproved = await getApprovedVideoQueueItemIds(newVideoItems);
          for (const id of newlyApproved) approvedVideoQueueItemIds.add(id);
          return selectEligibleSocialPublishItems(runnable, {
            enabledPlatforms,
            approvedVideoQueueItemIds,
            maxAttemptsFor,
            limit: targetCount,
          }).length >= targetCount;
        },
      });
      if (scan.truncated) {
        console.warn(
          "[social-publishing] Candidate scan reached its bounded row cap; remaining rows will be considered on a later run:",
          label,
          scan.scanned,
        );
      }
      return scan.rows;
    };

    const [batches, writtenCandidates] = await Promise.all([
      Promise.all(statusPriority.map((status) =>
        scanCandidates(`status=eq.${status}&${dueAndRecent}`, `social publish ${status} query`, effectiveLimit),
      )),
      // Keep one independent written-post scan so a held-video backlog cannot
      // consume every batch slot before an eligible text post is considered.
      scanCandidates(
        `status=in.(${statusPriority.join(",")})&content_type=eq.written_post&${dueAndRecent}`,
        "written-post social publish query",
        1,
      ),
    ]);
    const candidates = mergeUniqueSocialPublishCandidates(...batches, writtenCandidates);
    const runnableCandidates = candidates.filter(isRunnableCandidate);
    const approvedVideoQueueItemIds = await getApprovedVideoQueueItemIds(runnableCandidates);
    return selectEligibleSocialPublishItems(runnableCandidates, {
      enabledPlatforms,
      approvedVideoQueueItemIds,
      maxAttemptsFor,
      limit: effectiveLimit,
      onReject,
    });
  } catch (error) {
    console.error("[social-publishing] Failed to fetch queue:", error);
    throw new Error("Failed to fetch social publish queue candidates; refusing to report an empty successful batch.");
  }
}

/**
 * Close the rows that have already published on every target but are still queued.
 *
 * The candidate filter drops a row whose platforms have all succeeded, because there is nothing left to
 * attempt; that also made the recovery branch that marks such a row published unreachable. Row 76fb0d14 sat
 * queued for weeks after it uploaded, holding quota for work already done, and the link repair paid for it.
 *
 * The sweep runs in the same claim as the retirement sweep and before the candidate query. It reads only
 * queued rows and writes with a compare-and-set on updated_at, so a row another run is holding is left alone.
 */
async function finalizeDeliveredQueueRows(): Promise<number> {
  const createdSince = encodeURIComponent(resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER));
  let finalized = 0;
  try {
    const rows = await supabaseServerAdminRequest<
      Array<{ id: string; status: string; published_at: string | null; target_platforms: string[] | null; metadata: Record<string, unknown> | null; updated_at: string }>
    >(
      `/rest/v1/social_publish_queue?status=eq.queued&created_at=gte.${createdSince}&select=id,status,published_at,target_platforms,metadata,updated_at&order=scheduled_at.asc&limit=${RETIREMENT_SWEEP_LIMIT}`,
    );
    for (const row of rows ?? []) {
      const finalization = deliveredQueueFinalization(row);
      if (!finalization) continue;
      await supabaseServerAdminRequest(
        `/rest/v1/social_publish_queue?id=eq.${encodeURIComponent(row.id)}&status=eq.queued&updated_at=eq.${encodeURIComponent(row.updated_at)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({
            status: "published",
            published_at: finalization.publishedAt,
            scheduled_at: null,
            error_message: null,
            metadata: {
              ...(row.metadata ?? {}),
              finalizedAfterDelivery: { at: new Date().toISOString(), platforms: finalization.platforms },
            },
          }),
        },
      );
      finalized += 1;
      console.info(
        `[social-publishing] ${row.id} was delivered on ${finalization.platforms.join(", ")} but still queued; recorded as published.`,
      );
    }
  } catch (error) {
    console.error("[social-publishing] Finalization sweep failed; delivered rows stay queued:", error);
  }
  return finalized;
}

/**
 * Retire the due rows that can never publish, so they stop being counted as work.
 *
 * On 2026-12-17 three rows whose media was gone sat at `status: queued` with a null video_url for nine hours.
 * The publisher skipped them at the platform gate and the stall guard counted them as due work, so the guard,
 * the channel watch and the owner all read three dead rows as a stopped pipeline. A row that cannot publish is
 * not waiting; it is retired, with its record kept and the reason on it.
 *
 * The sweep runs before the candidate query in the same run that would otherwise skip these rows, and it only
 * touches rows that are already due. It compares updated_at on the write so a row claimed by another worker
 * in the same second is left alone, and a failure here never stops publishing: a row that stays queued is the
 * behaviour we had before this existed.
 */
const RETIREMENT_SWEEP_LIMIT = 200;

async function retireUndeliverableQueueRows(): Promise<number> {
  const now = encodeURIComponent(new Date().toISOString());
  const createdSince = encodeURIComponent(resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER));
  let retired = 0;
  try {
    const rows = await supabaseServerAdminRequest<
      Array<{ id: string; content_type: string; video_url: string | null; metadata: Record<string, unknown> | null; updated_at: string }>
    >(
      `/rest/v1/social_publish_queue?status=eq.queued&or=(scheduled_at.is.null,scheduled_at.lte.${now})&created_at=gte.${createdSince}&select=id,content_type,video_url,metadata,updated_at&order=scheduled_at.asc&limit=${RETIREMENT_SWEEP_LIMIT}`,
    );
    for (const row of rows ?? []) {
      const reason = queueRetirementReason(row);
      if (!reason) continue;
      const retiredAt = new Date().toISOString();
      await supabaseServerAdminRequest(
        `/rest/v1/social_publish_queue?id=eq.${encodeURIComponent(row.id)}&status=eq.queued&updated_at=eq.${encodeURIComponent(row.updated_at)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({
            status: "retired",
            // The owner reads this column in the panel, so it says what happened and that nothing is pending.
            error_message:
              reason === "missing_video_url"
                ? "الصف لا يحمل ملف فيديو، فلا يمكن نشره. محفوظ للسجل وليس في قائمة الانتظار."
                : "وسائط المصدر مفقودة، فلا يمكن نشر الصف. محفوظ للسجل وليس في قائمة الانتظار.",
            metadata: retiredRowMetadata(row.metadata, reason, retiredAt),
          }),
        },
      );
      retired += 1;
    }
  } catch (error) {
    console.error("[social-publishing] Retirement sweep failed; those rows stay queued:", error);
  }
  if (retired > 0) console.info(`[social-publishing] retired ${retired} undeliverable queued row(s)`);
  return retired;
}

async function recoverStaleSocialPublishItems() {
  const staleBefore = new Date(Date.now() - 20 * 60_000).toISOString();
  const createdSince = encodeURIComponent(resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER));
  try {
    const stale = await supabaseServerAdminRequest<SocialPublishQueueItem[]>(
      `/rest/v1/social_publish_queue?status=eq.processing&updated_at=lt.${encodeURIComponent(staleBefore)}&created_at=gte.${createdSince}&select=id,metadata,target_platforms,updated_at&order=updated_at.asc,id.asc&limit=50`,
    );
    const staleRows = requireSocialQueueRows<SocialPublishQueueItem>(stale, "stale social publish query");
    let recovered = 0;
    for (const item of staleRows) {
      const metadata = item.metadata ?? {};
      const recoveredAt = new Date().toISOString();
      const recovery = buildStaleSocialPublishRecoveryMetadata(metadata, item.target_platforms ?? [], recoveredAt);
      const manualReconciliationPlatforms = getManualReconciliationPlatforms(recovery.metadata);
      const attempts = (normalizeSocialAttemptCount(metadata.attempts ?? 0) ?? 0) + (recovery.safeToRetryBeforeProvider ? 0 : 1);
      const maxAttempts = socialMaxAttempts(metadata);
      const manualReconciliationRequired = manualReconciliationPlatforms.length > 0;
      const terminal = manualReconciliationRequired || (!recovery.safeToRetryBeforeProvider && attempts >= maxAttempts);
      const nextStatus: SocialQueueStatus = manualReconciliationRequired
        ? recovery.hasPriorSuccess ? "partial" : "failed"
        : terminal ? "failed" : "partial";
      const errorMessage = manualReconciliationRequired
        ? "Manual reconciliation required for uncertain provider outcome(s): " + manualReconciliationPlatforms.join(", ")
        : recovery.safeToRetryBeforeProvider
          ? "Publisher stopped before any provider request; safely re-queued automatically."
          : "تمت استعادة عملية نشر عالقة تلقائيًا وسيُعاد تشغيل المنصات غير المكتملة.";
      const updated = await supabaseServerAdminRequest<SocialPublishQueueItem[]>(
        `/rest/v1/social_publish_queue?${buildStaleSocialPublishRecoveryFilter(item.id, staleBefore, item.updated_at)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            status: nextStatus,
            scheduled_at: terminal ? null : new Date(Date.now() + socialRetryDelayMinutes(attempts, item.id) * 60_000).toISOString(),
            error_message: errorMessage,
            metadata: { ...recovery.metadata, attempts, maxAttempts },
            updated_at: recoveredAt,
          }),
        },
      );
      if (Array.isArray(updated) && updated[0]) recovered += 1;
    }
    if (recovered > 0) console.warn("[social-publishing] Recovered stale processing rows:", recovered);
  } catch (error) {
    console.error("[social-publishing] Failed to recover stale items:", error);
    throw new Error("Failed to recover stale social publish items; refusing to continue with an incomplete queue state.");
  }
}

export async function markClayVerseGateHolds(limit = 5): Promise<{ held: number; checked: number }> {
  const now = new Date().toISOString();
  const createdSince = encodeURIComponent(resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER));
  const select = "id,content_type,status,scheduled_at,updated_at,metadata";
  let rows: SocialPublishQueueItem[];
  try {
    rows =
      (await supabaseServerAdminRequest<SocialPublishQueueItem[]>(
        "/rest/v1/social_publish_queue?content_type=eq.clay_video&status=in.(queued,partial)" +
          `&or=(scheduled_at.is.null,scheduled_at.lte.${encodeURIComponent(now)})` +
          `&created_at=gte.${createdSince}&metadata->>verseGateHold=is.null` +
          `&select=${select}&order=scheduled_at.asc.nullsfirst&limit=` +
          String(Math.max(1, Math.min(25, limit * 5))),
      )) ?? [];
  } catch (error) {
    // The sweep is an early warning, not the gate: the per-row check at publish time is what stops an
    // unchecked film, so a failed sweep costs a written reason, not a queue. Say so loudly enough that
    // a sweep failing every tick is visible rather than silent.
    console.error(
      "[social-publishing] Verse-gate sweep could not run; every clay row will still be checked at publish time:",
      error,
    );
    return { held: 0, checked: -1 };
  }
  const clayRows = (Array.isArray(rows) ? rows : []).filter(isClayVerseGatedRow).slice(0, Math.max(1, limit));
  let held = 0;
  for (const item of clayRows) {
    const reason = await verseGateRefusalForItem(item);
    if (!reason) continue;
    const metadata = {
      ...(item.metadata ?? {}),
      verseGateHold: { reason, at: now },
    } as SocialPublishQueueItem["metadata"];
    const filter = buildVideoSocialQueueUpdateFilter(item.id, item.status, item.updated_at);
    if (!filter) continue;
    try {
      const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
        `/rest/v1/social_publish_queue?${filter}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({
            error_message: reason,
            metadata,
            updated_at: buildNextRowVersionUpdatedAt(item.updated_at),
          }),
        },
      );
      if (Array.isArray(updated) && updated.length > 0) held += 1;
    } catch (error) {
      console.error("[social-publishing] Could not record the verse-gate hold for", item.id, error);
    }
  }
  return { held, checked: clayRows.length };
}

/**
 * Leave a note on the video rows the publisher is skipping because they are not approved.
 *
 * The scan checks approval before it selects a video row, so an unapproved row is never claimed and nothing
 * is ever written on it: it sits at status queued with no error message, indistinguishable from a row that
 * was created and forgotten. This pass writes the reason on those rows - once, bounded, and without changing
 * their status - so the queue history shows a slot was skipped for approval rather than never running.
 *
 * The row is not fenced out of the claim path: the scan re-checks approval every tick, so the moment the
 * approval exists the row is picked up again with nothing to clear by hand.
 */
export async function markVideoApprovalHolds(limit = 5): Promise<{ held: number; checked: number }> {
  const now = new Date().toISOString();
  const createdSince = encodeURIComponent(resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER));
  const select = "id,content_type,content_id,title,body,image_url,video_url,target_platforms,status,scheduled_at,published_at,error_message,metadata,created_at,updated_at";
  let rows: SocialPublishQueueItem[];
  try {
    rows = (await supabaseServerAdminRequest<SocialPublishQueueItem[]>(
      "/rest/v1/social_publish_queue?status=in.(queued,partial,failed)" +
        `&or=(scheduled_at.is.null,scheduled_at.lte.${encodeURIComponent(now)})` +
        `&created_at=gte.${createdSince}&metadata->>approvalBlocked=is.null` +
        `&select=${select}&order=scheduled_at.asc.nullsfirst&limit=` + String(Math.max(1, Math.min(25, limit * 5))),
    )) ?? [];
  } catch (error) {
    console.error("[social-publishing] Approval-hold scan failed; queue processing continues:", error);
    return { held: 0, checked: 0 };
  }
  const videoRows = (Array.isArray(rows) ? rows : [])
    .filter((item) => isVideoContentType(item.content_type))
    .slice(0, Math.max(1, limit));
  const reason = "Video held: the file on this row has not been approved for publishing yet.";
  let held = 0;
  for (const item of videoRows) {
    let approved = false;
    try {
      approved = await hasVideoApprovalForQueueItem(item);
    } catch (error) {
      console.error("[social-publishing] Approval-hold check failed for", item.id, error);
      continue;
    }
    if (approved) continue;
    const metadata = buildVideoApprovalHoldMetadata({ metadata: item.metadata ?? null, reason, at: now });
    if (!metadata) continue;
    const filter = buildVideoSocialQueueUpdateFilter(item.id, item.status, item.updated_at);
    if (!filter) continue;
    try {
      const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
        `/rest/v1/social_publish_queue?${filter}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({ error_message: reason, metadata, updated_at: buildNextRowVersionUpdatedAt(item.updated_at) }),
        },
      );
      if (Array.isArray(updated) && updated.length > 0) held += 1;
    } catch (error) {
      console.error("[social-publishing] Could not record the approval hold for", item.id, error);
    }
  }
  return { held, checked: videoRows.length };
}

/**
 * Write each passed-over row's reason onto the row, so the reason outlives the run that produced it.
 *
 * The claim's rejection callback already names the reason, and since 22 December it is also an
 * annotation. Both live on the run. The row is what the next tick, the operator and the overdue guard
 * read, and on 2026-12-22 row 346b9e99 was passed over for video_not_approved while the row itself
 * said nothing: the guard failed the tick, and the queue could not answer for itself.
 *
 * Two boundaries, both deliberate:
 *
 * - Only reasons that are facts about the row are written. A run-budget reason (batch_full,
 *   limit_zero) or an operational one (no_attemptable_platform) is not written, so the guard keeps
 *   failing while the row cannot publish. The row is explained, never excused.
 * - Nothing but error_message, metadata and updated_at is written. A rejection is not an approval, a
 *   publication, a deferral or a schedule change.
 *
 * A write that fails is counted, not thrown: the overdue guard still fails the tick on the row that
 * stayed unexplained, which is the honest outcome, and one unreadable row must not stop the rest.
 */
export type SocialClaimRejectionRecordOutcome = {
  attempted: number;
  recorded: number;
  unrecordable: string[];
  failed: number;
};

/**
 * The generation request's content for a rejected row, or undefined when it cannot be read.
 *
 * Undefined is not "no approval": it means this tick could not read the record the publish gate reads,
 * and the caller falls back to the row's own copy and says so on the row. A row with no content id, or a
 * content type that is not a film, has no request to read and is not an error.
 */
async function readRequestContentForRejectedRow(
  contentId: string | null | undefined,
  contentType: string | null | undefined,
): Promise<unknown> {
  if (!contentId || !isVideoContentType(contentType ?? "")) return undefined;
  try {
    const rows = await supabaseServerAdminRequest<Array<{ content: Record<string, unknown> | null }>>(
      "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(contentId) + "&select=content&limit=1",
    );
    return Array.isArray(rows) ? rows[0]?.content ?? undefined : undefined;
  } catch (error) {
    console.error("[social-publishing] Could not read the request behind rejected row", contentId, error);
    return undefined;
  }
}

export async function recordSocialClaimRejections(
  rejections: ReadonlyArray<{ id: string; reason: string; detail?: string }>,
  limit = 10,
): Promise<SocialClaimRejectionRecordOutcome> {
  const outcome: SocialClaimRejectionRecordOutcome = { attempted: 0, recorded: 0, unrecordable: [], failed: 0 };
  const entries = rejections ?? [];
  const candidates = entries
    .filter((entry) => socialClaimRejectionState(entry.reason) !== null)
    .slice(0, Math.max(1, limit));
  outcome.unrecordable = entries
    .filter((entry) => socialClaimRejectionState(entry.reason) === null)
    .map((entry) => entry.id + "=" + entry.reason);
  for (const entry of candidates) {
    outcome.attempted += 1;
    try {
      const rows = await supabaseServerAdminRequest<Array<{
        id: string;
        status: string;
        updated_at: string | null;
        metadata: Record<string, unknown> | null;
        content_id: string | null;
        content_type: string | null;
      }>>(
        "/rest/v1/social_publish_queue?id=eq." + encodeURIComponent(entry.id) +
          "&select=id,status,updated_at,metadata,content_id,content_type&limit=1",
      );
      const row = Array.isArray(rows) ? rows[0] : undefined;
      if (!row) {
        outcome.failed += 1;
        continue;
      }
      // The gate decides about the generation request; a verdict read from the row's copy is a second
      // reader of the same film, and on 2026-12-22 the two disagreed on row 346b9e99. Read the request
      // when the row names one, and fall back to the row's own copy only when it cannot be read - the
      // record says which source it used so the next reader does not have to guess.
      const requestContent = await readRequestContentForRejectedRow(row.content_id, row.content_type);
      const record = buildSocialClaimRejectionRecord({
        id: row.id,
        reason: entry.reason,
        detail: entry.detail,
        status: row.status,
        updatedAt: row.updated_at,
        metadata: row.metadata,
        requestContent,
        at: new Date().toISOString(),
      });
      if (!record) {
        outcome.failed += 1;
        continue;
      }
      const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
        "/rest/v1/social_publish_queue?" + record.filter,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify(record.body),
        },
      );
      if (Array.isArray(updated) && updated.length > 0) outcome.recorded += 1;
      else outcome.failed += 1;
    } catch (error) {
      outcome.failed += 1;
      console.error("[social-publishing] Could not record the claim rejection for", entry.id, error);
    }
  }
  return outcome;
}

/**
 * One annotation for a claim that passed rows over, and the reason it is an annotation.
 *
 * The per-row reasons are logged where they always were, but a step log answers 403 to a reader without
 * a token - on 2026-12-22 two due rows sat unclaimed for an evening and the reason existed only there.
 * An annotation is readable from the public API, so the decision is findable by anyone who can see the
 * run. GitHub keeps a bounded number of annotations per step, so the count and the reasons are also
 * folded into one summary: a cap that drops the eleventh row must not make the total look smaller.
 *
 * Null when nothing was passed over: a claim that took what it found has nothing to explain.
 */
export function describeSocialClaimRejections(
  claimed: number,
  rejections: readonly { id: string; reason: string; detail?: string }[],
): string | null {
  if (rejections.length === 0) return null;
  const byReason = new Map<string, number>();
  for (const entry of rejections) byReason.set(entry.reason, (byReason.get(entry.reason) ?? 0) + 1);
  const reasons = [...byReason.entries()].map(([reason, count]) => reason + "=" + count).join(", ");
  const named = rejections.slice(0, 10).map((entry) => entry.id + "=" + entry.reason).join(", ");
  const rest = rejections.length > 10 ? ", and " + (rejections.length - 10) + " more" : "";
  return "::notice::[social-worker] claim took " + claimed + " row(s) and passed over " + rejections.length
    + ": " + reasons + ". Rows: " + named + rest + ".";
}

/**
 * The line a run owes when it never reached the claim at all.
 *
 * With no enabled platform the claim is not called, so nothing is rejected and nothing is logged: the
 * run is green and publishes nothing. That is a configuration fact, and it has to say so in its own
 * name rather than look like a queue that had nothing to do.
 */
export function describeSkippedClaimForNoPlatform(): string {
  return "::warning::[social-worker] No social platform is enabled, so the claim was skipped entirely and no queue row was considered. "
    + "This run publishes nothing by configuration, not by selection.";
}

/**
 * The keys this sweep may remove. It is deliberately not every hold key: `hold` records a reason a human or an
 * agent set for its own cause - bd4dab1f's is "notdef glyphs in the rendered Arabic" - and an approval
 * predicate passing says nothing about whether that defect was fixed. The sweep lifts the approval block,
 * which is the key that hides the row from the candidate query, and leaves `hold` on the row as a record for
 * the lane that owns the film.
 */
const APPROVAL_HOLD_KEYS = ["approvalBlocked", "approvalBlockedAt", "approvalBlockedReason"] as const;

/**
 * Release the rows whose approval hold no longer holds.
 *
 * markVideoApprovalHolds writes approvalBlocked on a row it cannot approve, and the candidate query then
 * filters those rows out with metadata->>approvalBlocked=is.null. That filter is what makes the hold
 * permanent: the row is never returned, so nothing ever re-checks it, and a hold recorded in December still
 * hides a row in December after the approval it was waiting for has been recorded.
 *
 * bd4dab1f is that row. It was held on 2026-12-17 with "the file on this row has not been approved for
 * publishing yet", while its automated QA passed on 2026-12-12 with every check true. Three publishing runs
 * reported success and published nothing, and no run could say why, because a row that is filtered out before
 * the scan cannot be logged as skipped.
 *
 * So the same predicate that decides whether to write the hold decides whether to lift it: a row whose
 * approval now exists loses the key and returns to the candidate set on the next scan. The row's other
 * metadata is preserved - only the hold keys are removed - and the write is a compare-and-set on updated_at,
 * so a row another worker is holding is left alone.
 */
export async function releaseStaleApprovalHolds(limit = 25): Promise<{ released: number; checked: number }> {
  const createdSince = encodeURIComponent(resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER));
  const select = "id,content_type,content_id,title,body,image_url,video_url,target_platforms,status,scheduled_at,published_at,error_message,metadata,created_at,updated_at";
  let rows: SocialPublishQueueItem[];
  try {
    rows = (await supabaseServerAdminRequest<SocialPublishQueueItem[]>(
      "/rest/v1/social_publish_queue?status=in.(queued,partial,failed)" +
        `&created_at=gte.${createdSince}&metadata->>approvalBlocked=not.is.null` +
        `&select=${select}&order=scheduled_at.asc.nullsfirst&limit=` + String(Math.max(1, Math.min(100, limit))),
    )) ?? [];
  } catch (error) {
    console.error("[social-publishing] Approval-hold release scan failed; queue processing continues:", error);
    return { released: 0, checked: 0 };
  }
  const candidates = Array.isArray(rows) ? rows : [];
  let released = 0;
  for (const item of candidates) {
    let approved = false;
    try {
      approved = await hasVideoApprovalForQueueItem(item);
    } catch (error) {
      console.error("[social-publishing] Approval-hold release check failed for", item.id, error);
      continue;
    }
    if (!approved) continue;
    const metadata = { ...(item.metadata ?? {}) } as Record<string, unknown>;
    const otherHold = metadata.hold;
    for (const key of APPROVAL_HOLD_KEYS) delete metadata[key];
    const filter = buildVideoSocialQueueUpdateFilter(item.id, item.status, item.updated_at);
    if (!filter) continue;
    try {
      const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
        `/rest/v1/social_publish_queue?${filter}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=representation" },
          body: JSON.stringify({ error_message: null, metadata, updated_at: buildNextRowVersionUpdatedAt(item.updated_at) }),
        },
      );
      if (Array.isArray(updated) && updated.length > 0) {
        released += 1;
        console.info(`[social-publishing] ${item.id} approval hold released: the approval it was waiting for now exists.`);
        if (otherHold && typeof otherHold === "object") {
          const reason = (otherHold as Record<string, unknown>).reason;
          console.info(
            `[social-publishing] ${item.id} still carries a separate hold, left in place: ${typeof reason === "string" ? reason : "no reason recorded"}`,
          );
        }
      }
    } catch (error) {
      console.error("[social-publishing] Could not release the approval hold for", item.id, error);
    }
  }
  return { released, checked: candidates.length };
}

/**
 * Say out loud how many rows the approval filter is hiding.
 *
 * The candidate query drops every row carrying approvalBlocked before the scan, so those rows are invisible to
 * the publisher and to anyone reading its log: no claim, no skip, no error message. A count in the run output
 * is the difference between "the queue was empty" and "the queue had work that this filter removed".
 */
export async function countApprovalBlockedRows(cap = 500): Promise<number> {
  try {
    const rows = await supabaseServerAdminRequest<Array<{ id: string }>>(
      "/rest/v1/social_publish_queue?status=in.(queued,partial,failed)&metadata->>approvalBlocked=not.is.null&select=id&limit=" + String(Math.max(1, Math.min(1000, cap))),
    );
    return Array.isArray(rows) ? rows.length : 0;
  } catch (error) {
    console.error("[social-publishing] Could not count approval-blocked rows:", error);
    return 0;
  }
}

export async function claimPendingSocialPublishItems(
  limit = 10,
  enabledPlatforms: readonly SocialPlatform[] = getEnabledSocialPlatforms(process.env),
  onReject?: (entry: { id: string; reason: string; detail?: string }) => void,
): Promise<SocialPublishQueueItem[]> {
  await finalizeDeliveredQueueRows();
  await retireUndeliverableQueueRows();
  await recoverStaleSocialPublishItems();
  const released = await releaseStaleApprovalHolds();
  if (released.released > 0) {
    console.info(`[social-publishing] Released ${released.released} approval hold(s) of ${released.checked} scanned; those rows are candidates again.`);
  }
  const stillHidden = await countApprovalBlockedRows();
  if (stillHidden > 0) {
    console.info(`[social-publishing] ${stillHidden} row(s) are held by approvalBlocked and were not candidates for this run.`);
  }
  const normalItems = await getPendingSocialPublishItems(limit, enabledPlatforms, onReject);
  // Failed Facebook-auth items are intentionally not auto-retried. An expired
  // page token will otherwise create an unbounded retry loop and repeated provider
  // requests. Admin can manually requeue them after credentials are repaired.
  const items = normalItems;
  const claimed: SocialPublishQueueItem[] = [];

  for (const item of items) {
    // A clip takes one of the day's slots before it is claimed, and the day's counter is in the database,
    // so the cap holds across two runs of the publisher as well as inside one. When the day is spent the
    // clip stays queued: it publishes tomorrow, in order, rather than being dropped.
    const isClip = isClipContentType(item.content_type);
    let clipSlotTaken = false;
    if (isClip) {
      const slot = await claimVideoClipPublishSlot();
      if (slot === null) continue;
      clipSlotTaken = true;
    }
    try {
      const claimNow = new Date();
      const claimAt = claimNow.toISOString();
      const claimUpdatedAt = buildNextRowVersionUpdatedAt(item.updated_at, claimNow);
      const claimStatus = item.status === "partial" ? "partial" : item.status === "failed" ? "failed" : "queued";
      // Atomic claim compares the exact updated_at value returned with this candidate.
      // This prevents a concurrent edit from publishing stale title/body/media metadata;
      // PostgREST receives the server-returned timestamp rather than a reconstructed value.
      const claimMetadata = buildSocialPublishClaimMetadata(item.metadata ?? null, claimAt);
      const result = await supabaseServerAdminRequest<SocialPublishQueueItem[]>(
        `/rest/v1/social_publish_queue?${buildDueSocialQueueClaimFilter(item.id, claimStatus, claimAt, item.updated_at)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Prefer: "return=representation",
          },
          body: JSON.stringify({
            status: "processing",
            error_message: null,
            metadata: claimMetadata,
            updated_at: claimUpdatedAt,
          }),
        }
      );
      if (Array.isArray(result) && result[0]) claimed.push(result[0]);
      // The row was taken by another run between the read and the claim. Give the slot back: a lost race
      // must not spend part of the day.
      else if (clipSlotTaken) await releaseVideoClipPublishSlot();
    } catch (error) {
      console.error(`[social-publishing] Failed to claim queue item ${item.id}:`, error);
      if (clipSlotTaken) await releaseVideoClipPublishSlot();
    }
  }

  return claimed;
}

async function publishFacebookPost(item: SocialPublishQueueItem): Promise<string | null> {
  const env = getServerEnv();
  const credentials = await getFacebookPageCredentials();
  if (!credentials.isEnabled) {
    throw new Error("Facebook publishing is disabled. Connect and enable the Page from the admin publishing center.");
  }

  const params = new URLSearchParams({
    access_token: credentials.accessToken,
    message: [item.title, withPublicUrl(item.body, publicUrl(item))].filter(Boolean).join("\n\n"),
  });
  if (item.image_url) params.set("link", item.image_url);

  const version = env.FACEBOOK_GRAPH_API_VERSION || "v26.0";
  const res = await fetch(`https://graph.facebook.com/${version}/${encodeURIComponent(credentials.pageId)}/feed`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Facebook post failed (HTTP ${res.status}): ${body.slice(0, 300)}`);
  }
  const data = (await res.json()) as { id?: string };
  return data.id ?? null;
}

/**
 * Record that a slot declined to publish, without failing it and without spinning: the row keeps
 * its place with a later schedule and the reason on it, so the next slot takes the next candidate.
 *
 * The later schedule is the next slot the table holds, not six hours from now. Six hours from now
 * produced 09:01, 09:16, 09:31 and 22:47 Cairo on 2026-12-17, four publishes on no slot at all,
 * while the slots they had been reserved for went by green. A row the same reason has declined
 * MAX_SAME_REASON_DEFERRALS times stops sliding and becomes a failed row, because it is waiting
 * for a person rather than for a better moment. Every path writes deferralCount and lastDeferral
 * onto the row, so a decline is countable from the database and not only from log retention.
 */
async function markSlotDeferred(
  item: SocialPublishQueueItem,
  kind: string,
  reason: string,
): Promise<void> {
  const existing = (item.metadata ?? {}) as Record<string, unknown>;
  const history = Array.isArray(existing.deferredSlots)
    ? (existing.deferredSlots as DeferralRecord[])
    : [];
  // The schedule is the table the control centre edits, read here for the same reason the
  // reservation path reads it: a deferral that invents a time invents a publish nobody scheduled.
  let slots: VideoPublishSlot[] = [];
  try {
    slots = await loadVideoPublishSlots();
  } catch (error) {
    console.error(
      "[social-publishing] A deferral could not read the publish schedule, so the row keeps the time it already has:",
      error instanceof Error ? error.message : error,
    );
  }
  const plan = planSlotDeferral({ now: new Date(), slots, kind, deferrals: history });
  const record: DeferralRecord & { nextSlot?: string; held?: string; escalated?: boolean } = {
    at: new Date().toISOString(),
    kind,
    reason,
    ...(plan.action === "reschedule" ? { nextSlot: plan.scheduledAt } : {}),
    ...(plan.action === "hold" ? { held: plan.reason } : {}),
    ...(plan.action === "escalate" ? { escalated: true } : {}),
  };
  const metadata = {
    ...existing,
    deferredSlots: [...history, record].slice(-MAX_DEFERRAL_HISTORY),
    deferralCount: plan.count,
    lastDeferral: record,
  };
  const patch: Record<string, unknown> = { metadata };
  if (plan.action === "reschedule") {
    patch.status = "queued";
    patch.scheduled_at = plan.scheduledAt;
  } else if (plan.action === "escalate") {
    patch.status = "failed";
    patch.error_message = "deferred " + plan.count + " times (" + kind + "): " + reason;
  }
  await supabaseServerAdminRequest(
    `/rest/v1/social_publish_queue?id=eq.${encodeURIComponent(item.id)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    },
  );
  console.info(
    `[social-publishing] deferral row=${item.id} kind=${kind} count=${plan.count} ` +
      (plan.action === "reschedule"
        ? `next=${plan.scheduledAt}`
        : plan.action === "escalate"
          ? "escalated=failed"
          : "held=scheduled_at unchanged") +
      ` reason=${reason}`,
  );
}

/**
 * Write the repair onto the row and log it, so repairs are countable from the database rather than
 * from log retention. A gate that silently fixes things is how a wrong value becomes normal.
 */
async function recordQuranCreditRepair(
  item: SocialPublishQueueItem,
  outcome: Extract<QuranCreditOutcome, { status: "repaired" }>,
): Promise<void> {
  const existing = (item.metadata ?? {}) as Record<string, unknown>;
  const repairs = Array.isArray(existing.creditRepairs) ? existing.creditRepairs : [];
  await supabaseServerAdminRequest(
    `/rest/v1/social_publish_queue?id=eq.${encodeURIComponent(item.id)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body: outcome.caption,
        metadata: {
          ...existing,
          reciter: outcome.metadataReciter,
          creditRepairs: [
            ...repairs,
            {
              at: new Date().toISOString(),
              reason: outcome.reason,
              previous: outcome.previous,
              repaired: outcome.caption,
            },
          ],
        },
      }),
    },
  );
  console.info(
    `quran credit repaired row=${item.id} reciter=${outcome.metadataReciter} reason=${outcome.reason}`,
  );
}

/** The source audio the row was rendered from, when the row recorded it. */
function quranAudioUrlOf(item: SocialPublishQueueItem): string | null {
  const value = item.metadata?.audioUrl;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function publishFacebookVideoItem(
  item: SocialPublishQueueItem,
  asReel: boolean
): Promise<string | { remoteId: string; videoId?: string } | null> {
  const credentials = await getFacebookPageCredentials();
  if (!credentials.isEnabled) {
    throw new Error("Facebook publishing is disabled. Connect and enable the Page from the admin publishing center.");
  }
  if (!item.video_url) {
    throw new Error(asReel ? "Facebook Reels publishing requires video_url" : "Facebook video publishing requires video_url");
  }
  const mediaUrl = assertPublishableVideoUrl(item.video_url, "facebook");
  const staged = await stagePublishMaster(mediaUrl, item.id);
  const glyphGate = await guardPublishedVideoGlyphs({
    videoId: item.id,
    videoUrl: mediaUrl,
    readDuration: () => readVideoDurationSeconds(staged.path),
    extract: (seconds) => extractVideoFrameGray({ videoUrl: staged.path, seconds, width: 360, height: 640 }),
  });
  if (glyphGate.blocked) throw new Error(glyphGate.reason);
  const preflight = preflightSlot({
    contentType: item.content_type,
    audioUrls: [quranAudioUrlOf(item)],
    sourceHash: typeof item.metadata?.sourceHash === "string" ? item.metadata.sourceHash : null,
    lastPublishedSourceHash: typeof item.metadata?.lastPublishedSourceHash === "string"
      ? item.metadata.lastPublishedSourceHash
      : null,
  });
  if (preflight.status === "defer") {
    // Declining to spend the slot, not stopping the publisher: the next slot takes the next
    // candidate row. One line, naming the slot and the reason.
    console.info(`slot ${item.scheduled_at ?? item.id} deferred (${preflight.kind}): ${preflight.reason}`);
    await markSlotDeferred(item, preflight.kind, preflight.reason);
    return null;
  }
  let facebookBody = item.body ?? "";
  if (isQuranContentType(item.content_type)) {
    const outcome = repairQuranCredit({
      caption: facebookBody,
      audioUrls: [quranAudioUrlOf(item)],
      metadataReciter: typeof item.metadata?.reciter === "string" ? item.metadata.reciter : null,
    });
    if (outcome.status === "escalate") {
      throw new Error(`Quran credit escalated (${outcome.kind}): ${outcome.reason}`);
    }
    if (outcome.status === "repaired") {
      facebookBody = outcome.caption;
      await recordQuranCreditRepair(item, outcome);
    }
  }
  // Both feed videos and Reels use the verified OAuth-managed Page token stored in Supabase.
  // GitHub Actions must never need a duplicate Facebook Page token secret.
  const metadata = {
    title: item.title,
    description: facebookBody,
  };
  if (asReel) {
    return publishFacebookReelWithIds(item.id, metadata, mediaUrl, credentials.pageId);
  }
  return publishToFacebook(item.id, metadata, mediaUrl, credentials.pageId, false);
}

async function getYouTubeVideoDisclosure(item: SocialPublishQueueItem): Promise<{
  selfDeclaredMadeForKids: boolean;
  containsSyntheticMedia: boolean;
}> {
  if (!isVideoContentType(item.content_type)) {
    return { selfDeclaredMadeForKids: false, containsSyntheticMedia: false };
  }
  if (!item.content_id) throw new Error("YouTube video audience metadata is unavailable; publishing was held.");

  const rows = await supabaseServerAdminRequest<Array<{ content: unknown; provider: string | null }>>(
    "/rest/v1/video_generation_requests?id=eq." +
      encodeURIComponent(item.content_id) +
      "&select=content,provider&limit=1",
  );
  if (!Array.isArray(rows) || !rows[0]) {
    // A handmade film has no generation request to read the audience from. Its approval names
    // both answers YouTube asks for, and that approval is verified against the media bytes, so
    // nothing here is inferred from an absent provider or a queue default.
    const manual = await verifyManualEpisodeApproval(item.metadata ?? null, item.video_url);
    if (manual.ok) {
      return {
        selfDeclaredMadeForKids: manual.approval.platformAudience === "kids",
        containsSyntheticMedia: manual.approval.containsSyntheticMedia,
      };
    }
    throw new Error("YouTube video audience metadata is unavailable; publishing was held.");
  }

  return resolveYouTubeVideoDisclosure({
    content: rows[0].content,
    provider: rows[0].provider,
    queueMetadata: item.metadata,
    contentType: item.content_type,
  });
}

/**
 * The video this row published before, if it published one. A row that has never
 * published has no description to compare against, so it is never checked.
 */
function priorPublishedYoutubeId(metadata: Record<string, unknown> | null): string | null {
  const results = normalizeSocialPlatformResults(metadata?.platformResults);
  const youtube = results.youtube as Record<string, unknown> | undefined;
  const remoteId = youtube?.remoteId;
  return typeof remoteId === "string" && remoteId.trim() ? remoteId.trim() : null;
}

/**
 * The description already on a published video, or null when it cannot be read.
 *
 * A guard that cannot read must not block every publish in the queue, so an
 * unreadable description is reported and the publish continues: the case this
 * exists for is a stale row overwriting a corrected caption, not a provider
 * outage.
 */
async function readPublishedYoutubeDescription(
  videoId: string,
  clientId: string,
  clientSecret: string,
  refreshToken: string,
): Promise<string | null> {
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    if (!tokenResponse.ok) return null;
    const token = (await tokenResponse.json()) as { access_token?: string };
    if (!token.access_token) return null;
    const response = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(videoId)}`,
      { headers: { Authorization: `Bearer ${token.access_token}` } },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as { items?: Array<{ snippet?: { description?: string } }> };
    const description = body.items?.[0]?.snippet?.description;
    return typeof description === "string" ? description : null;
  } catch (error) {
    console.error("[social-publishing] Could not read the published caption for drift check:", videoId, error);
    return null;
  }
}

async function publishYoutubeItem(
  item: SocialPublishQueueItem,
): Promise<string | { remoteId: string; thumbnail: { set: boolean; error?: string } | null } | null> {
  if (!item.video_url) throw new Error("YouTube publishing requires video_url");
  const mediaUrl = assertPublishableVideoUrl(item.video_url, "youtube");
  // The render-time gates only cover rows queued after they landed, and they score one
  // frame. This reads the video that is about to go public, at start, middle and end - from one
  // staged copy, which the upload below then reuses instead of fetching the master again.
  const staged = await stagePublishMaster(mediaUrl, item.id);
  const glyphGate = await guardPublishedVideoGlyphs({
    videoId: item.id,
    videoUrl: mediaUrl,
    readDuration: () => readVideoDurationSeconds(staged.path),
    extract: (seconds) => extractVideoFrameGray({ videoUrl: staged.path, seconds, width: 360, height: 640 }),
  });
  if (glyphGate.blocked) throw new Error(glyphGate.reason);
  const env = getServerEnv();
  const refreshToken = await getYouTubeUploadRefreshToken();
  if (!env.YOUTUBE_CLIENT_ID || !env.YOUTUBE_CLIENT_SECRET || !refreshToken) {
    throw new Error("YouTube OAuth is not configured: YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET and a stored credential with youtube.upload, youtube.readonly and yt-analytics.readonly scopes are required.");
  }
  const preflight = preflightSlot({
    contentType: item.content_type,
    audioUrls: [quranAudioUrlOf(item)],
    sourceHash: typeof item.metadata?.sourceHash === "string" ? item.metadata.sourceHash : null,
    lastPublishedSourceHash: typeof item.metadata?.lastPublishedSourceHash === "string"
      ? item.metadata.lastPublishedSourceHash
      : null,
  });
  if (preflight.status === "defer") {
    // Declining to spend the slot, not stopping the publisher: the next slot takes the next
    // candidate row. One line, naming the slot and the reason.
    console.info(`slot ${item.scheduled_at ?? item.id} deferred (${preflight.kind}): ${preflight.reason}`);
    await markSlotDeferred(item, preflight.kind, preflight.reason);
    return null;
  }
  let captionBody = item.body ?? "";
  if (isQuranContentType(item.content_type)) {
    const outcome = repairQuranCredit({
      caption: captionBody,
      audioUrls: [quranAudioUrlOf(item)],
      metadataReciter: typeof item.metadata?.reciter === "string" ? item.metadata.reciter : null,
    });
    if (outcome.status === "escalate") {
      // The row cannot answer, so nothing is repaired and nothing is published. One line naming
      // the kind, so a self-healed row and a row that needs a person are never confused.
      throw new Error(`Quran credit escalated (${outcome.kind}): ${outcome.reason}`);
    }
    if (outcome.status === "repaired") {
      captionBody = outcome.caption;
      await recordQuranCreditRepair(item, outcome);
    }
  }
  const caption = withPublicUrl(captionBody, publicUrl(item));
  const priorVideoId = priorPublishedYoutubeId(item.metadata);
  if (priorVideoId) {
    const liveDescription = await readPublishedYoutubeDescription(
      priorVideoId,
      env.YOUTUBE_CLIENT_ID,
      env.YOUTUBE_CLIENT_SECRET,
      refreshToken,
    );
    if (liveDescription !== null) {
      const drift = describeCaptionDrift(caption, liveDescription);
      if (drift.drift) throw new Error(drift.message);
    }
  }
  const disclosure = await getYouTubeVideoDisclosure(item);
  const cover = typeof item.image_url === "string" && item.image_url.trim()
    ? item.image_url.trim()
    : typeof (item.metadata as Record<string, unknown> | undefined)?.coverUrl === "string"
      ? String((item.metadata as Record<string, unknown>).coverUrl).trim()
      : null;
  const manualApproval = readManualEpisodeApproval(item.metadata ?? null);
  const requestedPrivacy = manualApproval.ok ? manualApproval.approval.privacyStatus ?? undefined : undefined;
  // The caption track is the card's own string. The render writes it onto the film's row, and a row that
  // does not carry one gets no track at all rather than a track built from the description: a transcript
  // that repeats the boilerplate is the defect this replaces, not a fallback for it.
  const captionText = typeof item.metadata?.captionText === "string" ? item.metadata.captionText.trim() : "";
  const captionSourceLine = typeof item.metadata?.captionSourceLine === "string" ? item.metadata.captionSourceLine.trim() : "";
  const captionDuration = Number(item.metadata?.durationSeconds);
  return publishToYoutube(
    item.id,
    {
      title: item.title,
      description: caption,
      tags: [
        "zikr",
        "islamic",
        item.content_type,
      ],
      categoryId: "27",
      isShort: item.metadata?.videoFormat !== "horizontal",
    },
    mediaUrl,
    {
      ...disclosure,
      thumbnailUrl: cover,
      privacyStatus: requestedPrivacy,
      // The bytes the gate just read, so YouTube does not fetch the master a second time.
      videoBytes: staged.bytes,
      captionTrack: captionText
        ? {
            text: captionText,
            sourceLine: captionSourceLine || null,
            durationSeconds: Number.isFinite(captionDuration) && captionDuration > 0 ? captionDuration : 0,
          }
        : null,
    },
  );
}

/**
 * Posting a film to TikTok through the stored credential.
 *
 * The adapter does the work; this function owns the three things the adapter
 * cannot know: which account may publish, that the rotated refresh token is
 * written back to the store it came from so the next run can still refresh, and
 * that a post still processing is not reported as published with a fake id.
 */
const CREATOR_USER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Read both TikTok stores and let the pure resolver pick the account that can publish.
 *
 * The site store holds whoever linked TikTok from the admin publishing centre, and
 * that account may carry `user.info.basic` only. The creator store holds a person's
 * own account, linked from their profile, which is where `video.publish` actually
 * sits. The creator row is looked up under the site row's owner, never searched for
 * across people.
 */
async function resolveTikTokPublishCredential(): Promise<ResolvedTikTokPublishAccount> {
  const site = await readTikTokCredential();
  const ownerId = (site?.connectedBy ?? "").trim();
  const ownerIsUserId = CREATOR_USER_ID.test(ownerId);
  const creatorAccount = ownerIsUserId ? await getCreatorPublishAccount(ownerId, "tiktok") : null;
  const creatorToken = creatorAccount ? await readCreatorPublishToken(ownerId, "tiktok") : null;
  return resolveTikTokPublishAccount({
    // The draft flow needs video.upload. Direct Post needed video.publish, and the
    // audit that would make it public has not passed, so the scope asked for here
    // is the one the flow in use actually calls.
    requiredScope: TIKTOK_DRAFT_SCOPE,
    site: site
      ? {
          refreshToken: site.refreshToken,
          openId: site.openId,
          displayName: site.displayName,
          grantedScopes: site.grantedScopes,
          connectedBy: site.connectedBy,
        }
      : null,
    creator:
      creatorAccount && creatorToken
        ? {
            refreshToken: creatorToken,
            openId: creatorAccount.accountId,
            displayName: creatorAccount.accountName,
            grantedScopes: creatorAccount.grantedScopes,
            userId: ownerId,
          }
        : null,
  });
}

async function publishTikTokItem(item: SocialPublishQueueItem): Promise<{
  remoteId: string;
  awaitingCreator: true;
  draftCaption: string;
}> {
  if (!item.video_url) throw new Error("TikTok publishing requires video_url");
  // Throws with the account name and the scope it lacks when nothing may publish.
  const account = await resolveTikTokPublishCredential();
  const clientKey = process.env.TIKTOK_CLIENT_KEY?.trim();
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET?.trim();
  if (!clientKey || !clientSecret) {
    throw new Error("TikTok is not configured on this Worker: TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET are missing.");
  }
  const refreshed = await refreshTikTokAccessToken({
    clientKey,
    clientSecret,
    refreshToken: account.refreshToken,
  });
  if (!refreshed.ok) throw new Error(`TikTok token refresh failed: ${refreshed.error}`);
  if (refreshed.refreshToken !== account.refreshToken) {
    // The rotated token goes back to the store it came from. Writing a creator's
    // token into the site row would hand the site's account a stranger's grant.
    if (account.source === "creator" && account.userId) {
      await saveCreatorPublishCredential(account.userId, "tiktok", {
        refreshToken: refreshed.refreshToken,
        accountId: account.openId,
        accountName: account.displayName,
        grantedScopes: account.grantedScopes,
      });
    } else {
      await saveTikTokCredential(
        {
          refreshToken: refreshed.refreshToken,
          openId: account.openId,
          displayName: account.displayName,
          grantedScopes: account.grantedScopes,
        },
        account.connectedBy,
      );
    }
  }

  const mediaUrl = assertPublishableVideoUrl(item.video_url, "tiktok");
  // The same gate Facebook and YouTube go through. A master that draws boxes must not
  // reach a third channel through the door nobody was watching. The staged copy is the file the
  // gate read, so TikTok receives exactly the bytes that were checked.
  const staged = await stagePublishMaster(mediaUrl, item.id);
  const glyphGate = await guardPublishedVideoGlyphs({
    videoId: item.id,
    videoUrl: mediaUrl,
    readDuration: () => readVideoDurationSeconds(staged.path),
    extract: (seconds) => extractVideoFrameGray({ videoUrl: staged.path, seconds, width: 360, height: 640 }),
  });
  if (glyphGate.blocked) throw new Error(glyphGate.reason);
  const bytes = staged.bytes;

  // The credit guard runs on every channel, not only the two it was wired into first. A quran film that
  // reaches TikTok with the text credit missing breaches the same licence the caption is meant to satisfy, and
  // TikTok is where these films are aimed.
  let tiktokBody = item.body ?? "";
  if (isQuranContentType(item.content_type)) {
    const outcome = repairQuranCredit({
      caption: tiktokBody,
      audioUrls: [quranAudioUrlOf(item)],
      metadataReciter: typeof item.metadata?.reciter === "string" ? item.metadata.reciter : null,
    });
    if (outcome.status === "escalate") {
      throw new Error(`Quran credit escalated (${outcome.kind}): ${outcome.reason}`);
    }
    if (outcome.status === "repaired") {
      tiktokBody = outcome.caption;
      await recordQuranCreditRepair(item, outcome);
    }
  }
  // The draft is what TikTok can accept from an app in our position, and it is what the
  // guidelines prefer: the account owner makes the final call in the app. The caption is
  // not part of the draft request, so it is returned with the result and kept on the row
  // for the person to paste.
  const caption = [item.title, tiktokBody].filter(Boolean).join("\n\n");
  const init = await initDraftUpload({
    accessToken: refreshed.accessToken,
    totalBytes: bytes.byteLength,
  });
  await uploadChunks({ uploadUrl: init.uploadUrl, bytes });

  let status: TikTokPostStatus = { status: "PROCESSING_UPLOAD" };
  for (let attempt = 0; attempt < 20; attempt += 1) {
    status = await fetchPostStatus({ accessToken: refreshed.accessToken, publishId: init.publishId });
    if (status.status === TIKTOK_DRAFT_SENT_STATUS) {
      // Sent to the inbox. Nothing is published until the person finishes it in TikTok,
      // so this is the whole of our success, and the row must say so.
      return { remoteId: init.publishId, awaitingCreator: true, draftCaption: caption };
    }
    if (status.status === "FAILED") {
      throw new Error(`TikTok failed the draft: ${status.failReason ?? "unknown reason"}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
  throw new Error(`TikTok was still processing the draft after the wait window (last status ${status.status}); the queue will retry.`);
}

/**
 * What the row says when the film is a draft in someone's inbox.
 *
 * TikTok's draft endpoint carries no caption, so the caption we would have posted is
 * carried here instead: it is the only place the person can copy it from, and retyping
 * a Quran credit line by hand is how a licence breach happens. The row says plainly that
 * nothing is published, because «مسودة في انتظارك» is a state, not a footnote.
 */
function awaitingCreatorMessage(caption: string): string {
  const head = "مسودة في انتظارك على TikTok — لم يُنشر شيء بعد. افتح TikTok وأكمل النشر من الإشعار.";
  return caption.trim()
    ? `${head} النص الجاهز للنسخ: «${caption.trim()}»`
    : head;
}

async function publishPlatform(
  item: SocialPublishQueueItem,
  platform: SocialPlatform
): Promise<PlatformResult> {
  try {
    // The automated QA snapshot is re-read immediately before every channel call.
    // Any source, content, template or media change holds the not-yet-sent target.
    const sourceApproval = await checkWrittenPostSourceApproval(item);
    if (sourceApproval === "blocked" || sourceApproval === "unavailable") {
      const kidsWrittenPost = isKidsWrittenQueueItem(item);
      return {
        platform,
        ok: false,
        approvalBlocked: true,
        error: sourceApproval === "blocked"
          ? kidsWrittenPost
            ? "Kids source is no longer approved for public publishing."
            : "Written article is no longer published."
          : kidsWrittenPost
            ? "Kids source approval could not be revalidated."
            : "Written article publication could not be revalidated.",
      };
    }
    if (!(await hasVideoApprovalForQueueItem(item))) {
      return { platform, ok: false, approvalBlocked: true, error: "Video held because automated QA, Kids safety, source provenance, or the current media fingerprint is missing, incomplete or stale." };
    }
    const catalogApproval = await checkVideoCatalogPublication(item);
    if (catalogApproval.status === "blocked") {
      return {
        platform,
        ok: false,
        providerCallSkipped: true,
        videoCatalogApprovalBlocked: true,
        error: "Video catalog approval is blocked: " + catalogApproval.reason,
      };
    }
    if (catalogApproval.status === "pending") {
      return {
        platform,
        ok: false,
        providerCallSkipped: true,
        videoCatalogPublicationPending: true,
        error: "Video catalog publication is pending: " + catalogApproval.reason,
      };
    }
    // The verse gate, at the moment of publishing and on this exact row. Not a status written by an
    // earlier sweep: a row that became due between the sweep and the claim is checked here, and a
    // sweep that failed changes nothing about this check. A refusal makes no platform call, and
    // `attempted` keeps that distinguishable from a platform that was called and refused.
    const gated = await publishRowThroughVerseGate(item, () =>
      platform === "facebook"
        ? item.video_url
          ? publishFacebookVideoItem(item, false)
          : publishFacebookPost(item)
        : platform === "facebook_reels"
          ? publishFacebookVideoItem(item, true)
          : platform === "tiktok"
            ? publishTikTokItem(item)
            : publishYoutubeItem(item),
    );
    if (!gated.attempted) return { platform, ...gated.result };
    const publication = gated.result;
    const remoteId = typeof publication === "string"
      ? publication
      : publication && typeof publication === "object"
        ? publication.remoteId
        : null;
    const videoId = publication && typeof publication === "object" && "videoId" in publication
      ? publication.videoId
      : undefined;
    const thumbnailOutcome = publication && typeof publication === "object" && "thumbnail" in publication
      ? (publication as { thumbnail: { set: boolean; error?: string } | null }).thumbnail
      : null;

    if (!remoteId) {
      throw new Error(
        `${platform} publisher completed without returning a remote post/video ID. Check provider credentials, permissions, and the target page/channel.`
      );
    }

    const awaitingCreator = publication && typeof publication === "object" && "awaitingCreator" in publication
      ? (publication as { awaitingCreator?: boolean }).awaitingCreator === true
      : false;
    const draftCaption = publication && typeof publication === "object" && "draftCaption" in publication
      ? (publication as { draftCaption?: string | null }).draftCaption ?? null
      : null;

    return {
      platform,
      ok: true,
      remoteId,
      ...(awaitingCreator ? { awaitingCreator: true } : {}),
      ...(draftCaption ? { draftCaption } : {}),
      ...(videoId ? { videoId } : {}),
      ...(thumbnailOutcome
        ? thumbnailOutcome.set
          ? { thumbnailSet: true }
          : { thumbnailSet: false, thumbnailError: thumbnailOutcome.error ?? "the cover was not set" }
        : {}),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      platform,
      ok: false,
      error: message,
      ...(isAmbiguousProviderOutcome(message) ? { requiresReconciliation: true } : {}),
    };
  }
}

/**
 * Remove temporary video artifacts only after every requested social target
 * has confirmed publication. Provider post IDs and the text/audit records stay.
 * Supabase originals are kept only until Cloudinary and Supabase cleanup succeed.
 */
type KidsCatalogSyncResult =
  | { ok: true }
  | { ok: false; reason: string };

type KidsCatalogSyncState = "synced" | "pending" | "held";

async function syncKidsSocialPublicationToCatalog(
  item: SocialPublishQueueItem,
  queueMetadata: Record<string, unknown>,
): Promise<KidsCatalogSyncResult> {
  if (!isVideoContentType(item.content_type) || queueMetadata.audience !== "kids") return { ok: true };
  if (queueMetadata.kidsContentQaStatus !== "passed") {
    return { ok: false, reason: "Kids queue row has no current automated QA pass." };
  }

  const queueItem = { ...item, metadata: queueMetadata };
  const snapshot = resolveKidsSocialCatalogPublicationSnapshot(queueItem);
  if (!snapshot) {
    return { ok: false, reason: "Kids queue row has no complete confirmed provider-publication result." };
  }

  try {
    const rows = await supabaseServerAdminRequest<Array<{
      id: string;
      published: boolean | null;
      metadata: Record<string, unknown> | null;
      updated_at: string | null;
    }>>(
      "/rest/v1/videos?metadata->>videoGenerationRequestId=eq." +
        encodeURIComponent(item.content_id ?? "") +
        "&metadata->>audience=eq.kids&select=id,published,metadata,updated_at&limit=2",
    );
    if (!Array.isArray(rows) || rows.length !== 1) {
      return {
        ok: false,
        reason: Array.isArray(rows) && rows.length > 1
          ? "Generation request maps to multiple Kids catalog rows."
          : "The matching Kids catalog row is not available.",
      };
    }

    const row = rows[0];
    if (row.published !== true) {
      return { ok: false, reason: "The Kids catalog row is no longer published." };
    }
    if (typeof row.updated_at !== "string" || !Number.isFinite(Date.parse(row.updated_at))) {
      return { ok: false, reason: "Kids catalog row has no valid updated_at revision." };
    }
    const existing = row.metadata ?? {};
    if (
      existing.generator !== "zikr_internal_video_factory" ||
      existing.audience !== "kids" ||
      existing.kidsVideoQaStatus !== "passed"
    ) {
      return { ok: false, reason: "Kids catalog provenance or QA state no longer matches the queue." };
    }
    if (isKidsSocialCatalogPublicationInSync(existing, snapshot)) return { ok: true };

    const updatedAt = buildNextRowVersionUpdatedAt(row.updated_at);
    const nextMetadata = {
      ...existing,
      socialPublication: {
        status: snapshot.status,
        platforms: snapshot.platforms,
        publishedAt: snapshot.publishedAt,
      },
    };
    const query = "/rest/v1/videos?id=eq." + encodeURIComponent(row.id) +
      "&published=eq.true&updated_at=eq." + encodeURIComponent(row.updated_at);
    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(query, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ metadata: nextMetadata, updated_at: updatedAt }),
    });
    if (!Array.isArray(updated) || updated.length !== 1) {
      return { ok: false, reason: "Kids catalog metadata compare-and-set did not update exactly one row." };
    }
    return { ok: true };
  } catch (error) {
    console.error("[social-publishing] Kids social status sync failed:", item.content_id, error);
    return {
      ok: false,
      reason: error instanceof Error ? error.message.slice(0, 400) : "Unknown Kids catalog synchronization error.",
    };
  }
}

async function markKidsCatalogSyncState(
  item: SocialPublishQueueItem,
  requestedState: KidsCatalogSyncState,
  reason?: string,
): Promise<KidsCatalogSyncState | "stale"> {
  const filter = buildVideoSocialQueueUpdateFilter(item.id, item.status, item.updated_at);
  if (!filter) return "stale";

  const now = new Date().toISOString();
  const existingAttempts = Number(item.metadata?.kidsCatalogSyncAttempts ?? 0);
  const safeAttempts = Number.isSafeInteger(existingAttempts) && existingAttempts >= 0 ? existingAttempts : 0;
  const failure = requestedState === "pending"
    ? buildKidsCatalogSyncFailureState(item.metadata, reason ?? "Catalog synchronization did not complete.", now)
    : null;
  const state = failure?.status ?? requestedState;
  const attempts = failure?.attempts ?? safeAttempts;
  const updatedAt = buildNextRowVersionUpdatedAt(item.updated_at);
  const metadata = {
    ...(item.metadata ?? {}),
    kidsCatalogSyncStatus: state,
    kidsCatalogSyncAttempts: attempts,
    kidsCatalogSyncLastAttemptAt: now,
    kidsCatalogSyncLastError: reason?.slice(0, 500) ?? null,
    kidsCatalogSyncSyncedAt: state === "synced" ? now : null,
    kidsCatalogSyncManualReconciliationRequired: state === "held",
  };
  const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
    "/rest/v1/social_publish_queue?" + filter,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ metadata, updated_at: updatedAt }),
    },
  );
  if (!Array.isArray(updated) || updated.length !== 1) return "stale";
  return state;
}

/**
 * Retry catalog-only reconciliation for already-published Kids queue rows.
 * This path verifies the current human approval and only updates catalog
 * metadata; it never calls Facebook/YouTube or changes external posts.
 */
export async function reconcilePublishedKidsVideoCatalog(limit = KIDS_SOCIAL_CATALOG_RECONCILIATION_PAGE_SIZE) {
  if (!isKidsCatalogReconciliationEnabled(process.env)) {
    return { enabled: false, scanned: 0, candidates: 0, synced: 0, pending: 0, held: 0, failed: 0, truncated: false };
  }

  const pageSize = Math.max(1, Math.min(KIDS_SOCIAL_CATALOG_RECONCILIATION_PAGE_SIZE, Math.floor(limit) || 1));
  const cutoff = resolveSocialPublishCutoff(process.env.SOCIAL_KIDS_CATALOG_RECONCILIATION_AFTER ?? "1970-01-01T00:00:00.000Z");
  const scan = await scanSocialQueueCandidatePages<SocialPublishQueueItem>({
    pageSize,
    maxRows: KIDS_SOCIAL_CATALOG_RECONCILIATION_MAX_ROWS,
    fetchPage: async (offset, requestedLimit) => {
      const rows = await supabaseServerAdminRequest<SocialPublishQueueItem[]>(
        "/rest/v1/social_publish_queue?" +
          buildKidsSocialCatalogReconciliationQuery(cutoff, offset, requestedLimit),
      );
      return requireSocialQueueRows<SocialPublishQueueItem>(rows, "Kids catalog reconciliation query");
    },
    // Read the bounded inventory before writing row metadata so offset pages
    // cannot shift as successful/held rows leave the pending filter.
    hasEnoughCandidates: () => false,
  });

  const result = {
    enabled: true,
    scanned: 0,
    candidates: 0,
    synced: 0,
    pending: 0,
    held: 0,
    failed: 0,
    truncated: scan.truncated,
  };
  for (const item of scan.rows) {
    result.scanned += 1;
    try {
      const snapshot = resolveKidsSocialCatalogPublicationSnapshot(item);
      if (!snapshot) {
        const state = await markKidsCatalogSyncState(item, "held", "Published Kids queue row has incomplete or inconsistent confirmed provider results.");
        if (state === "held") result.held += 1;
        else result.failed += 1;
        continue;
      }
      result.candidates += 1;

      const approval = await checkVideoCatalogPublication(item);
      if (approval.status === "blocked") {
        const state = await markKidsCatalogSyncState(item, "held", approval.reason);
        if (state === "held") result.held += 1;
        else result.failed += 1;
        continue;
      }
      if (approval.status === "pending") {
        const state = await markKidsCatalogSyncState(item, "pending", approval.reason);
        if (state === "pending") result.pending += 1;
        else if (state === "held") result.held += 1;
        else result.failed += 1;
        continue;
      }

      const sync = await syncKidsSocialPublicationToCatalog(item, item.metadata ?? {});
      const state = await markKidsCatalogSyncState(
        item,
        sync.ok ? "synced" : "pending",
        sync.ok ? undefined : sync.reason,
      );
      if (state === "synced") result.synced += 1;
      else if (state === "pending") result.pending += 1;
      else if (state === "held") result.held += 1;
      else result.failed += 1;
    } catch (error) {
      result.failed += 1;
      console.error("[social-publishing] Kids catalog reconciliation row failed:", item.id, error);
    }
  }
  if (scan.truncated) {
    console.warn("[social-publishing] Kids catalog reconciliation reached its bounded row cap; remaining rows will be considered on a later run.");
  }
  return result;
}

async function syncYouTubeVideoReferenceToCatalog(
  item: SocialPublishQueueItem,
  result: unknown,
): Promise<void> {
  if (!isVideoContentType(item.content_type) || !item.content_id || !result || typeof result !== "object") return;
  const platformResult = result as Partial<PlatformResult>;
  const youtubeId = typeof platformResult.remoteId === "string" ? platformResult.remoteId.trim() : "";
  if (platformResult.ok !== true || !/^[A-Za-z0-9_-]{6,20}$/.test(youtubeId)) return;

  try {
    const rows = await supabaseServerAdminRequest<Array<{
      id: string;
      youtube_id: string | null;
      published: boolean | null;
      metadata: Record<string, unknown> | null;
      updated_at: string | null;
    }>>(
      "/rest/v1/videos?metadata->>videoGenerationRequestId=eq." +
        encodeURIComponent(item.content_id) +
        "&select=id,youtube_id,published,metadata,updated_at&limit=2",
    );
    if (!Array.isArray(rows) || rows.length !== 1) {
      if (Array.isArray(rows) && rows.length > 1) {
        console.error("[social-publishing] YouTube catalog reconciliation stopped: generation request maps to multiple video rows:", item.content_id);
      } else {
        console.warn("[social-publishing] YouTube upload succeeded but no matching public catalog record was found:", item.content_id);
      }
      return;
    }
    const row = rows[0];
    if (typeof row.updated_at !== "string" || !Number.isFinite(Date.parse(row.updated_at))) {
      console.warn("[social-publishing] YouTube catalog row has no valid updated_at; refusing an unversioned catalog update:", item.content_id);
      return;
    }
    if (row.youtube_id && row.youtube_id !== youtubeId) {
      console.error("[social-publishing] YouTube catalog reconciliation stopped: existing YouTube ID differs from the confirmed platform result:", item.content_id);
      return;
    }
    const metadata = row.metadata ?? {};
    const updatedAt = buildNextRowVersionUpdatedAt(row.updated_at);
    const restorePurgedVideo = shouldRestorePurgedPublishedVideo(row);
    const previousMediaRecovery = metadata.mediaRecovery && typeof metadata.mediaRecovery === "object" && !Array.isArray(metadata.mediaRecovery)
      ? metadata.mediaRecovery as Record<string, unknown>
      : {};
    const nextMetadata = {
      ...metadata,
      youtubePublishedVideoId: youtubeId,
      youtubePublishedUrl: "https://www.youtube.com/watch?v=" + youtubeId,
      youtubePublishedAt: updatedAt,
      mediaFallbackAvailable: true,
      ...(restorePurgedVideo ? {
        mediaState: "youtube_fallback",
        mediaRecovery: {
          ...previousMediaRecovery,
          source: "confirmed_youtube_publish_remote_id",
          restoredAt: updatedAt,
          previousCloudinaryMasterRetired: true,
        },
      } : {}),
    };
    const query = "/rest/v1/videos?id=eq." + encodeURIComponent(row.id) +
      "&updated_at=eq." + encodeURIComponent(row.updated_at);
    const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(query, {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        youtube_id: youtubeId,
        metadata: nextMetadata,
        ...(restorePurgedVideo ? {
          published: true,
          thumbnail_url: "https://i.ytimg.com/vi/" + youtubeId + "/hqdefault.jpg",
        } : {}),
        updated_at: updatedAt,
      }),
    });
    if (!updated?.length) {
      console.warn("[social-publishing] YouTube catalog pointer update was skipped after a concurrent catalog change:", item.content_id);
    } else if (restorePurgedVideo) {
      console.info("[social-publishing] Restored previously published video catalog from confirmed YouTube fallback:", item.content_id);
    }
  } catch (error) {
    // The daily media reconciliation worker retries this idempotently.
    console.error("[social-publishing] YouTube catalog reference sync failed:", item.content_id, error);
  }
}

async function disposePublishedVideo(item: SocialPublishQueueItem): Promise<boolean> {
  if (!item.video_url || !item.content_id) return true;

  // Social delivery is not permission to delete either the public playback master
  // or its staging backup. The public catalog depends on the master, while the
  // retention worker owns the staging copy after the 48-hour grace period.
  // Re-read and compare the completed generation row so a concurrent render/admin
  // update cannot have its content metadata replaced by this retention marker.
  const requestRows = await supabaseServerAdminRequest<Array<{
    status: string;
    video_url: string | null;
    content: Record<string, unknown> | null;
    updated_at: string | null;
  }>>(
    "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(item.content_id) +
      "&select=status,video_url,content,updated_at&limit=2",
  );
  if (!Array.isArray(requestRows) || requestRows.length !== 1) return false;
  const request = requestRows[0];
  if (
    request.status !== "completed" ||
    request.video_url !== item.video_url ||
    typeof request.updated_at !== "string" ||
    !Number.isFinite(Date.parse(request.updated_at)) ||
    (request.content !== null && (typeof request.content !== "object" || Array.isArray(request.content)))
  ) {
    return false;
  }

  const existingContent = request.content ?? {};
  const existingEligibleAt = existingContent.stagingCleanupDeferred === true &&
    typeof existingContent.stagingCleanupEligibleAt === "string" &&
    Number.isFinite(Date.parse(existingContent.stagingCleanupEligibleAt))
    ? existingContent.stagingCleanupEligibleAt
    : null;
  // Start the grace period when every requested social target has confirmed
  // publication, not when an earlier partial attempt first succeeded. Retries
  // preserve the first confirmed deadline instead of extending it indefinitely.
  const fullyPublishedAt = new Date().toISOString();
  const stagingCleanupEligibleAt = existingEligibleAt ??
    getPublishedVideoStagingCleanupEligibleAt(fullyPublishedAt);
  const requestUpdatedAt = buildNextRowVersionUpdatedAt(request.updated_at);
  const updatedRequest = await supabaseServerAdminRequest<Array<{ id: string }>>(
    "/rest/v1/video_generation_requests?id=eq." + encodeURIComponent(item.content_id) +
      "&status=eq.completed&video_url=eq." + encodeURIComponent(item.video_url) +
      "&updated_at=eq." + encodeURIComponent(request.updated_at),
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({
        content: { ...existingContent, stagingCleanupDeferred: true, stagingCleanupEligibleAt },
        updated_at: requestUpdatedAt,
      }),
    },
  );
  if (!Array.isArray(updatedRequest) || !updatedRequest[0]) return false;

  // Merge into the latest published queue metadata with an exact row-version
  // CAS; do not overwrite platform deletion or insights written concurrently.
  return patchSocialQueueMetadataWithCas({
    id: item.id,
    expectedStatus: "published",
    expectedVideoUrl: item.video_url,
    patch: {
      stagingCleanupDeferred: true,
      stagingCleanupEligibleAt,
      videoCleanupPending: false,
      videoCleanupErrors: [],
    },
  });
}
/**
 * Disabled after audit: the former reset path could delete the Cloudinary
 * playback master and Supabase staging copy without a complete cross-table
 * reference inventory or a queue-row lease. Staging cleanup must go through
 * the audited retention workflow; this helper intentionally performs no I/O.
 */
export async function resetQueuedSocialVideoMedia(
  _limit = 100,
): Promise<{ attempted: number; cleaned: number; pending: number }> {
  throw new Error(
    "Queued social media reset is disabled; use the audited storage-retention workflow after a complete reference and playback check.",
  );
}

export async function retryPendingPublishedVideoCleanup(limit = 25): Promise<{
  attempted: number;
  markedForRetention: number;
  pending: number;
  error?: string;
}> {
  let attempted = 0;
  let markedForRetention = 0;
  try {
    const cutoff = new Date(process.env.SOCIAL_PUBLISH_AFTER ?? "2026-11-06T20:00:00Z");
    if (!Number.isFinite(cutoff.getTime())) throw new Error("Invalid SOCIAL_PUBLISH_AFTER cutoff.");
    const rows = await supabaseServerAdminRequest<SocialPublishQueueItem[]>(
      "/rest/v1/social_publish_queue?status=eq.published&video_url=not.is.null&" +
        PUBLISHED_VIDEO_CLEANUP_POSTGREST_FILTER + "&created_at=gte." +
        encodeURIComponent(cutoff.toISOString()) +
        "&order=updated_at.asc&limit=" + Math.max(1, Math.min(100, Math.floor(limit))),
    );
    for (const item of rows ?? []) {
      if (!isVideoContentType(item.content_type)) continue;
      if (!shouldRetryPublishedVideoCleanup(item.metadata)) continue;
      attempted += 1;
      if (await disposePublishedVideo(item)) markedForRetention += 1;
    }
  } catch (error) {
    console.error("[social-publishing] Failed to refresh published-video staging-retention markers:", error);
    return {
      attempted,
      markedForRetention,
      pending: Math.max(1, attempted - markedForRetention),
      error: error instanceof Error ? error.message : String(error),
    };
  }
  return { attempted, markedForRetention, pending: Math.max(0, attempted - markedForRetention) };
}

/**
 * The one filesystem contact in the format decision: film-format.ts stays pure and decides, this
 * reads the manifest the row names. File reading already lives in this module, which is the module
 * the server-fs-imports guard allows for the publish path.
 */
const readNamedManifest: ManifestReader = (manifestPath) => readFileSync(join(process.cwd(), manifestPath), "utf8");

export async function processSocialPublishItem(
  item: SocialPublishQueueItem,
  options: { alreadyClaimed?: boolean; enabledPlatforms?: readonly SocialPlatform[] } = {},
): Promise<"published" | "awaiting_creator" | "auth_blocked" | "approval_blocked" | "deferred" | "failed"> {
  let claimUpdatedAt = "";
  if (options.alreadyClaimed) {
    if (item.status !== "processing" || !Number.isFinite(Date.parse(item.updated_at))) {
      return "deferred";
    }
    claimUpdatedAt = item.updated_at;
  } else {
    if (
      !["queued", "partial", "failed"].includes(item.status) ||
      !Number.isFinite(Date.parse(item.updated_at))
    ) {
      return "deferred";
    }
    const claimNow = new Date();
    const claimAt = claimNow.toISOString();
    claimUpdatedAt = buildNextRowVersionUpdatedAt(item.updated_at, claimNow);
    const claimMetadata = buildSocialPublishClaimMetadata(item.metadata ?? null, claimAt);
    const claimed = await supabaseServerAdminRequest<SocialPublishQueueItem[]>(
      `/rest/v1/social_publish_queue?${buildDueSocialQueueClaimFilter(item.id, item.status, claimAt, item.updated_at)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ status: "processing", metadata: claimMetadata, updated_at: claimUpdatedAt }),
      },
    );
    if (!Array.isArray(claimed) || !claimed[0] || !Number.isFinite(Date.parse(claimed[0].updated_at))) {
      return "deferred";
    }
    claimUpdatedAt = claimed[0].updated_at;
  }
  const claimLease = { status: "processing" as const, updatedAt: claimUpdatedAt };
  const targetValidation = validateStoredSocialTargetPlatforms(item.target_platforms);
  if (!targetValidation.ok) {
    const previousResults = normalizeSocialPlatformResults(item.metadata?.platformResults);
    const hasPriorSuccess = Object.values(previousResults).some((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return false;
      const result = value as Record<string, unknown>;
      return result.ok === true && typeof result.remoteId === "string" && result.remoteId.trim().length > 0;
    });
    const manualReconciliationRequired = hasPriorSuccess || getManualReconciliationPlatforms(item.metadata).length > 0;
    const updated = await markQueueItem(item.id, hasPriorSuccess ? "partial" : "failed", {
      scheduled_at: null,
      error_message: hasPriorSuccess
        ? "Invalid social target_platforms; prior provider results were preserved and require manual reconciliation."
        : "Invalid social target_platforms; the queue item was held before any provider request.",
      metadata: {
        ...(item.metadata ?? {}),
        targetPlatformsValidation: {
          status: "blocked",
          reason: targetValidation.reason,
          invalidValues: targetValidation.invalidValues,
          manualReconciliationRequired,
        },
      },
    }, claimLease);
    return updated ? "failed" : "deferred";
  }
  // A row that names fewer than two platforms makes the claim choose a target set, and the two
  // possible defaults do not cost the same when they are wrong. So the format is settled from the
  // film itself - the row's metadata, else the size its manifest declares - and a row where neither
  // answers is refused rather than defaulted. On 21 December the long-form default published one
  // film to the Facebook page AND to Reels, which is the duplicate a viewer sees.
  const needsFormat = claimExpansionNeedsFormat(item.content_type, item.metadata ?? null, item.target_platforms ?? []);
  const filmFormat = needsFormat ? resolveQueueRowFilmFormat(item.metadata ?? null, readNamedManifest) : null;
  if (needsFormat && !filmFormat?.format) {
    const reason = filmFormat?.reason ?? "no format source";
    const updated = await markQueueItem(item.id, "queued", {
      error_message: "The claim cannot tell a Reel from a page video for this row: " + reason + ". Refused rather than defaulted, because the long-form default publishes to two Facebook surfaces.",
      metadata: {
        ...(item.metadata ?? {}),
        formatUnresolved: { at: new Date().toISOString(), reason, manifestPath: filmFormat?.manifestPath ?? null },
      },
    }, claimLease);
    if (!updated) console.warn("[social-publishing] the refusal for " + item.id + " was not recorded on the row: " + reason);
    return "deferred";
  }
  const claimedPlatforms = expandTargetPlatformsForClaim(item.content_type, item.metadata ?? null, item.target_platforms ?? [], {
    format: filmFormat?.format ?? null,
    formatSource: filmFormat?.source ?? null,
  });
  // The expansion is the list this run publishes to, whether or not it added a
  // platform. It used to be written into the item and then ignored: the publish
  // path read targetValidation.platforms, computed before the expansion, so a row
  // stored as youtube-only recorded "defaulted" in metadata and still published
  // to YouTube alone. Eight films went out that way on 12 December.
  item.target_platforms = claimedPlatforms.platforms;
  if (claimedPlatforms.defaulted) {
    item.metadata = {
      ...(item.metadata ?? {}),
      [TARGET_PLATFORMS_DEFAULTED_KEY]: {
        at: new Date().toISOString(),
        from: targetValidation.platforms,
        to: claimedPlatforms.platforms,
        // What was added, what was deliberately not added, and which source settled the format.
        // A list that changes without saying who changed it cost two hours on 21 December.
        added: claimedPlatforms.added,
        suppressed: claimedPlatforms.suppressed,
        formatSource: claimedPlatforms.formatSource,
      },
    };
    if (claimedPlatforms.added.length > 0 || claimedPlatforms.suppressed.length > 0) {
      console.info(
        "[social-publishing] " + item.id + " targets expanded: added [" + claimedPlatforms.added.join(",") +
        "] suppressed [" + claimedPlatforms.suppressed.join(",") + "] format from " +
        (claimedPlatforms.formatSource ?? "nothing") + " -> [" + claimedPlatforms.platforms.join(",") + "]",
      );
    }
  }
  if (!(await hasVideoApprovalForQueueItem(item))) {
    const updated = await markQueueItem(item.id, "queued", {
      error_message: "Video held for automated qa check before public publishing.",
      metadata: { ...(item.metadata ?? {}), approvalBlocked: true },
    }, claimLease);
    return updated ? "approval_blocked" : "deferred";
  }

  const videoCatalogApproval = await checkVideoCatalogPublication(item);
  if (videoCatalogApproval.status === "blocked") {
    const updated = await markQueueItem(item.id, hasPriorSuccessfulSocialPlatform(item.metadata) ? "partial" : "failed", {
      scheduled_at: null,
      error_message: "Video catalog approval is blocked: " + videoCatalogApproval.reason,
      metadata: {
        ...(item.metadata ?? {}),
        videoCatalogApprovalBlocked: true,
        videoCatalogApprovalGateVersion: VIDEO_CATALOG_PUBLICATION_GATE_VERSION,
        videoCatalogPublicationPending: false,
        videoCatalogApprovalReason: videoCatalogApproval.reason,
        videoCatalogPublicationRetryAt: null,
        manualReconciliationRequired: true,
      },
    }, claimLease);
    return updated ? "approval_blocked" : "deferred";
  }
  if (videoCatalogApproval.status === "pending") {
    const nextRetryAt = new Date(Date.now() + 15 * 60_000).toISOString();
    const updated = await markQueueItem(item.id, hasPriorSuccessfulSocialPlatform(item.metadata) ? "partial" : "queued", {
      scheduled_at: nextRetryAt,
      error_message: "Video catalog publication is pending: " + videoCatalogApproval.reason,
      metadata: {
        ...(item.metadata ?? {}),
        videoCatalogApprovalBlocked: false,
        videoCatalogPublicationPending: true,
        videoCatalogApprovalReason: videoCatalogApproval.reason,
        videoCatalogPublicationRetryAt: nextRetryAt,
      },
    }, claimLease);
    return updated ? "approval_blocked" : "deferred";
  }

  const sourceApproval = await checkWrittenPostSourceApproval(item);
  const kidsWrittenPost = isKidsWrittenQueueItem(item);
  if (sourceApproval === "blocked") {
    const updated = await markQueueItem(item.id, "failed", {
      scheduled_at: null,
      error_message: kidsWrittenPost
        ? "Kids source is no longer published, active, and age-appropriate; publishing was held for review."
        : "Written article is no longer published; social publishing was held for review.",
      metadata: {
        ...(item.metadata ?? {}),
        ...(kidsWrittenPost
          ? { kidsSourceApprovalBlocked: true, kidsSourceApprovalPending: false }
          : { writtenArticlePublicationBlocked: true, writtenArticlePublicationPending: false }),
      },
    }, claimLease);
    return updated ? "approval_blocked" : "deferred";
  }
  if (sourceApproval === "unavailable") {
    const nextRetryAt = new Date(Date.now() + 15 * 60_000).toISOString();
    const updated = await markQueueItem(item.id, "queued", {
      scheduled_at: nextRetryAt,
      error_message: kidsWrittenPost
        ? "Kids source approval could not be verified; publishing remains on hold."
        : "Written article is not yet public or its publication state could not be verified; social publishing remains on hold.",
      metadata: {
        ...(item.metadata ?? {}),
        ...(kidsWrittenPost
          ? { kidsSourceApprovalPending: true }
          : { writtenArticlePublicationPending: true }),
        nextRetryAt,
      },
    }, claimLease);
    return updated ? "approval_blocked" : "deferred";
  }

  const platforms = claimedPlatforms.platforms;
  if (platforms.length === 0) {
    const updated = await markQueueItem(item.id, "failed", { error_message: "No supported target platforms selected" }, claimLease);
    return updated ? "failed" : "deferred";
  }

  const enabledPlatforms = options.enabledPlatforms ?? getEnabledSocialPlatforms(process.env);
  const previous = normalizeSocialPlatformResults(item.metadata?.platformResults);
  const previousMetadata = clearRevalidatedSocialApprovalDeferrals(item.metadata, platforms);
  delete previousMetadata.targetPlatformsValidation;
  const maxAttempts = socialMaxAttempts(previousMetadata);
  const runnablePlatforms = platforms.filter(platform => canAttemptSocialPlatform({
    platform, enabledPlatforms, metadata: previousMetadata, maxAttempts,
  }));
  const unavailablePlatforms = getUnavailableSocialPlatforms(platforms, enabledPlatforms);

  if (runnablePlatforms.length === 0) {
    const allTargetsSucceeded = platforms.every(platform => {
      const result = previous[platform];
      return Boolean(result && typeof result === "object" && (result as PlatformResult).ok === true &&
        typeof (result as PlatformResult).remoteId === "string" && (result as PlatformResult).remoteId?.trim());
    });
    const awaitingCreatorPlatforms = platforms.filter(platform => {
      const result = previous[platform] as PlatformResult | undefined;
      return result?.awaitingCreator === true;
    });
    if (allTargetsSucceeded && awaitingCreatorPlatforms.length > 0) {
      // Every target has a confirmed result, and one of them is a draft waiting in the
      // account owner's inbox. The row is finished from our side and is not published.
      const recoveredCaption = awaitingCreatorPlatforms
        .map(platform => (previous[platform] as PlatformResult | undefined)?.draftCaption)
        .find((value): value is string => typeof value === "string" && value.trim().length > 0) ?? "";
      const updated = await markQueueItem(item.id, "awaiting_creator", {
        error_message: awaitingCreatorMessage(recoveredCaption),
        scheduled_at: null,
        published_at: null,
        metadata: previousMetadata,
      }, claimLease);
      return updated ? "awaiting_creator" : "deferred";
    }
    if (allTargetsSucceeded) {
      const existingPublishedAt = typeof item.published_at === "string" && Number.isFinite(Date.parse(item.published_at))
        ? item.published_at
        : null;
      const publishedAt = existingPublishedAt ?? new Date().toISOString();
      const publishedItem: SocialPublishQueueItem = {
        ...item,
        status: "published",
        published_at: publishedAt,
        metadata: previousMetadata,
      };
      const publishedVideoUrl = youtubeWatchUrlForPublishedQueueRow(item.video_url, previous.youtube);
      const updated = await markQueueItem(item.id, "published", {
        error_message: null,
        scheduled_at: null,
        published_at: publishedAt,
        ...(publishedVideoUrl ? { video_url: publishedVideoUrl } : {}),
      }, claimLease);
      if (!updated) return "deferred";
      // This recovery path reuses already-confirmed provider results. Keep the
      // catalog fallback in sync just as the normal provider-result path does.
      await syncYouTubeVideoReferenceToCatalog(publishedItem, previous.youtube);
      const kidsCatalogSync = await syncKidsSocialPublicationToCatalog(publishedItem, previousMetadata);
      if (!kidsCatalogSync.ok) {
        console.warn("[social-publishing] Kids catalog sync will be retried by the catalog reconciler:", item.content_id, kidsCatalogSync.reason);
      }
      if (isVideoContentType(item.content_type)) await disposePublishedVideo(publishedItem);
      return "published";
    }
    const manualReconciliationPlatforms = getManualReconciliationPlatforms(previousMetadata);
    if (unavailablePlatforms.length > 0) {
      const nextRetryAt = new Date(Date.now() + 15 * 60_000).toISOString();
      const messages = [
        manualReconciliationPlatforms.length
          ? "Manual reconciliation required for uncertain provider outcome(s): " + manualReconciliationPlatforms.join(", ")
          : "",
        "Waiting for configured publishing channels: " + unavailablePlatforms.join(", "),
      ].filter(Boolean);
      await markQueueItem(item.id, "queued", {
        scheduled_at: nextRetryAt,
        error_message: messages.join("; "),
        metadata: { ...previousMetadata, unavailablePlatforms, nextRetryAt },
      }, claimLease);
      return "deferred";
    }
    if (manualReconciliationPlatforms.length > 0) {
      const hasPriorSuccess = platforms.some(platform => {
        const result = previous[platform] as PlatformResult | undefined;
        return result?.ok === true && typeof result.remoteId === "string" && result.remoteId.trim().length > 0;
      });
      const updated = await markQueueItem(item.id, hasPriorSuccess ? "partial" : "failed", {
        scheduled_at: null,
        error_message: "Manual reconciliation required before retry: provider outcome is unknown for " + manualReconciliationPlatforms.join(", ") + ". Check the destination channel for an existing post first.",
        metadata: { ...previousMetadata, unavailablePlatforms: [] },
      }, claimLease);
      return updated ? "failed" : "deferred";
    }
    const blockedFacebook = platforms.some(platform => {
      const result = previous[platform] as PlatformResult | undefined;
      return result?.ok === false && platform.startsWith("facebook") && isAuthBlocked(platform, result.error);
    });
    const updated = await markQueueItem(item.id, platforms.some(platform => previous[platform] && (previous[platform] as PlatformResult).ok === true) ? "partial" : "failed", {
      error_message: "No eligible target remains; repair the platform connection or review the channel-specific failure.",
      scheduled_at: null,
      metadata: { ...previousMetadata, unavailablePlatforms: [] },
    }, claimLease);
    return updated ? (blockedFacebook ? "auth_blocked" : "failed") : "deferred";
  }

  const inFlightStartedAt = new Date().toISOString();
  const inFlightUpdatedAt = buildNextRowVersionUpdatedAt(claimLease.updatedAt);
  const inFlightMetadata = buildSocialPublishInFlightMetadata(
    previousMetadata,
    runnablePlatforms,
    inFlightStartedAt,
  );
  const inFlightClaim = await supabaseServerAdminRequest<SocialPublishQueueItem[]>(
    `/rest/v1/social_publish_queue?${buildSocialPublishLeaseFilter(item.id, claimLease.status, claimLease.updatedAt)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ metadata: inFlightMetadata, updated_at: inFlightUpdatedAt }),
    },
  );
  if (!Array.isArray(inFlightClaim) || !inFlightClaim[0] || !Number.isFinite(Date.parse(inFlightClaim[0].updated_at))) {
    return "deferred";
  }
  const inFlightLease = {
    status: "processing" as const,
    updatedAt: inFlightClaim[0].updated_at,
  };

  const results = await Promise.all(runnablePlatforms.map(platform => publishPlatform(item, platform)));
  const mergedResults: Record<string, PlatformResult> = {};
  for (const platform of platforms) {
    const prior = previous[platform];
    if (prior && typeof prior === "object") mergedResults[platform] = prior as PlatformResult;
  }
  for (const result of results) {
    // Automated QA deferrals are not provider failures; keep them out of the
    // permanent per-platform result ledger so a corrected render can be retried.
    if (result.approvalBlocked || result.verseGateUnavailable) continue;
    mergedResults[result.platform] = result;
  }

  const allResults = platforms.map(platform => mergedResults[platform]).filter((result): result is PlatformResult => Boolean(result));
  const successes = allResults.filter(result => result.ok === true && typeof result.remoteId === "string" && result.remoteId.trim().length > 0);
  const failures = results.filter(result => !result.ok && !result.approvalBlocked && !result.verseGateUnavailable);
  const approvalDeferredPlatforms = results.filter(result => result.approvalBlocked).map(result => result.platform);
  // A gate that could not run is a broken instrument, not a verdict on the film. It defers like an
  // approval hold: the row keeps its place and its attempts, and the reason is written on it. A
  // gate that REFUSED the film is a different thing entirely and stays a failure. See
  // verse-gate-publish.ts for where the two are told apart.
  const verseGateUnavailablePlatforms = results.filter(result => result.verseGateUnavailable === true).map(result => result.platform);
  const verseGateUnavailableReasons = results
    .filter(result => result.verseGateUnavailable === true)
    .map(result => result.error)
    .filter((value): value is string => typeof value === "string" && value.length > 0);
  const deferredFailures = failures.filter(failure =>
    failure.platform === "facebook_reels" && isFacebookReelsCooldownDeferredError(failure.error),
  );
  const operationalFailures = failures.filter(failure => !failure.providerCallSkipped && !deferredFailures.includes(failure));
  const allTargetsSucceeded = platforms.every(platform => {
    const result = mergedResults[platform];
    return result?.ok === true && typeof result.remoteId === "string" && result.remoteId.trim().length > 0;
  });
  // A draft is a delivered result and not a publication. It has to be read before the
  // status is chosen, because "every target succeeded" is true for a draft too and
  // calling that published is the exact lie this state exists to prevent.
  const awaitingCreatorPlatforms = allResults
    .filter(result => result.awaitingCreator === true)
    .map(result => result.platform);

  const hasAuthFailure = operationalFailures.some(failure =>
    isAuthBlocked(failure.platform, failure.error),
  );
  const hasNonAuthFailure = operationalFailures.some(failure => !isAuthBlocked(failure.platform, failure.error));
  const hasTransientFailure = operationalFailures.some(failure => {
    const message = failure.error?.toLowerCase() || "";
    return /http\s+(408|425|429|500|502|503|504)|timeout|timed out|fetch failed|temporar|rate limit|overloaded|quota|video catalog publication is pending/i.test(message);
  });
  // A YouTube quota wall is a full day, not a broken film. Counting it toward maxAttempts spends the
  // film's five attempts inside one hour on a wall that only lifts at midnight Pacific, and the row
  // ends terminal with nothing wrong with it. So a quota failure defers: the row keeps its attempts,
  // waits for the reset, and is retried then.
  const quotaDeferral = resolveYoutubeQuotaDeferral({
    operationalFailures,
    successes: successes.length,
    now: new Date(),
  });
  const youtubeQuotaNextAllowedAt = quotaDeferral.youtubeQuotaNextAllowedAt;
  const nonQuotaOperationalFailures = quotaDeferral.nonQuotaOperationalFailures;
  const facebookReelsNextAllowedAt = failures
    .filter(failure => failure.platform === "facebook_reels")
    .map(failure => extractFacebookReelsNextAllowedAt(failure.error))
    .find((value): value is string => Boolean(value)) ?? null;

  const maxAttemptsByPlatform = {
    ...((previousMetadata.platformAttempts && typeof previousMetadata.platformAttempts === "object" && !Array.isArray(previousMetadata.platformAttempts))
      ? previousMetadata.platformAttempts as Record<string, number>
      : {}),
  };
  for (const result of results) {
    if (result.approvalBlocked || result.providerCallSkipped) continue;
    if (isYoutubeQuotaExhaustedError(result.error)) continue;
    maxAttemptsByPlatform[result.platform] = (normalizeSocialAttemptCount(maxAttemptsByPlatform[result.platform] ?? 0) ?? 0) + 1;
  }
  const attemptedProviderCalls = results.filter(result => !result.approvalBlocked && !result.providerCallSkipped).length;
  const attempts = (normalizeSocialAttemptCount(previousMetadata.attempts ?? 0) ?? 0) + (facebookReelsNextAllowedAt || youtubeQuotaNextAllowedAt ? 0 : attemptedProviderCalls > 0 ? 1 : 0);
  const retryableOperationalFailures = nonQuotaOperationalFailures.some(failure => {
    const currentPlatformAttempts = normalizeSocialAttemptCount(maxAttemptsByPlatform[failure.platform] ?? 0);
    return currentPlatformAttempts !== null && currentPlatformAttempts < maxAttempts &&
      !failure.requiresReconciliation &&
      !isAuthBlocked(failure.platform, failure.error) &&
      !isPermanentSocialFailure(failure.error);
  });
  const videoCatalogApprovalBlocked = results.some(result => result.videoCatalogApprovalBlocked === true);
  const videoCatalogPublicationPending = results.some(result => result.videoCatalogPublicationPending === true);
  const videoCatalogApprovalReason = results.find(result => result.videoCatalogApprovalBlocked === true || result.videoCatalogPublicationPending === true)?.error ?? null;
  const hasDeferredTargets = unavailablePlatforms.length > 0 || approvalDeferredPlatforms.length > 0 || verseGateUnavailablePlatforms.length > 0 || deferredFailures.length > 0;
  const shouldRetry = shouldScheduleSocialPublishRetry({
    facebookReelsNextAllowedAt,
    hasDeferredTargets,
    videoCatalogApprovalBlocked,
    videoCatalogPublicationPending,
    retryableOperationalFailures,
    hasTransientFailure,
    hasSuccesses: successes.length > 0,
  });
  const retryDelayMinutes = hasAuthFailure ? 15 : socialRetryDelayMinutes(attempts, item.id);
  const nextRetryAt = facebookReelsNextAllowedAt ?? youtubeQuotaNextAllowedAt ?? (shouldRetry
    ? new Date(Date.now() + (hasDeferredTargets || videoCatalogPublicationPending ? 15 : retryDelayMinutes) * 60_000).toISOString()
    : null);

  const nextStatus: SocialQueueStatus = allTargetsSucceeded
    ? awaitingCreatorPlatforms.length > 0 ? "awaiting_creator" : "published"
    : successes.length > 0 || hasDeferredTargets
      ? "partial"
      : "failed";
  const onlyDeferred = hasDeferredTargets && operationalFailures.length === 0 && successes.length === 0;
  // A run whose only failure is a spent quota has nothing to repair, so it stays queued and waits for
  // the reset rather than going partial (which reads as "some targets succeeded") or failed.
  const onlyQuotaDeferred = quotaDeferral.onlyQuotaDeferred;
  const persistedStatus: SocialQueueStatus = allTargetsSucceeded
    ? awaitingCreatorPlatforms.length > 0 ? "awaiting_creator" : "published"
    : onlyDeferred || onlyQuotaDeferred
      ? "queued"
      : shouldRetry
        ? "partial"
        : nextStatus;

  const authBlockedPlatforms = mergeAuthBlockedPlatforms(
    previousMetadata,
    platforms,
    runnablePlatforms,
    operationalFailures,
  );
  const permanentFailurePlatforms = operationalFailures
    .filter(failure => isPermanentSocialFailure(failure.error))
    .map(failure => failure.platform);
  const attemptCompletedAt = new Date().toISOString();
  const completedMetadata = clearSocialPublishInFlightMetadata(
    previousMetadata,
    runnablePlatforms,
    inFlightStartedAt,
    attemptCompletedAt,
  );
  const publishMetadata: Record<string, unknown> = {
    ...completedMetadata,
    attempts,
    maxAttempts,
    platformAttempts: maxAttemptsByPlatform,
    nextRetryAt,
    authBlocked: authBlockedPlatforms.length > 0,
    authBlockedPlatforms,
    permanentFailure: permanentFailurePlatforms.length > 0,
    permanentFailurePlatforms,
    unavailablePlatforms,
    approvalDeferredPlatforms,
    videoCatalogApprovalBlocked,
    videoCatalogPublicationPending,
    videoCatalogApprovalReason,
    videoCatalogPublicationRetryAt: videoCatalogPublicationPending ? nextRetryAt : null,
    facebookReelsNextAllowedAt,
    youtubeQuotaNextAllowedAt,
    deferredPlatforms: deferredFailures.map(failure => failure.platform),
    platformResults: mergedResults,
  };

  const newlyConfirmedSuccess = results.some((result) =>
    result.ok === true &&
    result.awaitingCreator !== true &&
    typeof result.remoteId === "string" &&
    result.remoteId.trim().length > 0
  );
  const previousPublishedAt = typeof item.published_at === "string" && Number.isFinite(Date.parse(item.published_at))
    ? item.published_at
    : null;
  const publishedAt = newlyConfirmedSuccess
    ? new Date().toISOString()
    : previousPublishedAt ?? (successes.length > 0 ? new Date().toISOString() : null);
  const previousKidsCatalogSnapshot = resolveKidsSocialCatalogPublicationSnapshot(item);
  const publishedItem: SocialPublishQueueItem = {
    ...item,
    status: persistedStatus,
    published_at: publishedAt,
    metadata: publishMetadata,
  };
  const nextKidsCatalogSnapshot = resolveKidsSocialCatalogPublicationSnapshot(publishedItem);
  if (
    isVideoContentType(item.content_type) &&
    publishMetadata.audience === "kids" &&
    shouldResetKidsCatalogSyncAfterPublicationChange(
      publishMetadata.kidsCatalogSyncStatus,
      previousKidsCatalogSnapshot,
      nextKidsCatalogSnapshot,
    )
  ) {
    // A partial snapshot may have been reconciled successfully before a later
    // provider retry adds another confirmed target. Reopen the catalog sync so
    // a failed live update cannot leave the catalog permanently stale.
    publishMetadata.kidsCatalogSyncStatus = "pending";
    publishMetadata.kidsCatalogSyncAttempts = 0;
    publishMetadata.kidsCatalogSyncLastAttemptAt = null;
    publishMetadata.kidsCatalogSyncLastError = null;
    publishMetadata.kidsCatalogSyncSyncedAt = null;
    publishMetadata.kidsCatalogSyncManualReconciliationRequired = false;
  }

  const errorMessages = operationalFailures.map(failure =>
    `${failure.platform}: ${failure.error ?? "unknown error"}` +
      (failure.requiresReconciliation ? " (remote outcome unknown; manual reconciliation required before retry)" : ""),
  );
  if (videoCatalogApprovalReason) errorMessages.push(videoCatalogApprovalReason);
  if (unavailablePlatforms.length) errorMessages.push("Waiting for channel configuration: " + unavailablePlatforms.join(", "));
  if (approvalDeferredPlatforms.length) errorMessages.push("Approval revalidation held publishing for: " + approvalDeferredPlatforms.join(", "));
  if (verseGateUnavailableReasons.length) {
    errorMessages.push("Verse gate could not check this film, so it was held rather than failed: " + verseGateUnavailableReasons.join("; "));
    // A held row that only appears in its own error_message is not visible enough to be noticed in
    // three weeks' time, so the hold is also a metadata key the admin queue counts. The sweep writes
    // the same key; a row that passes is cleared below rather than carrying a stale hold.
    publishMetadata.verseGateHold = { reason: verseGateUnavailableReasons.join("; "), at: new Date().toISOString() };
  } else if ("verseGateHold" in publishMetadata) {
    delete publishMetadata.verseGateHold;
  }
  const publishedVideoUrl = persistedStatus === "published"
    ? youtubeWatchUrlForPublishedQueueRow(item.video_url, mergedResults.youtube)
    : null;
  const draftCaptionForRow = awaitingCreatorPlatforms
    .map(platform => (mergedResults[platform] as PlatformResult | undefined)?.draftCaption)
    .find((value): value is string => typeof value === "string" && value.trim().length > 0) ?? "";
  const finalized = await markQueueItem(item.id, persistedStatus, {
    scheduled_at: nextRetryAt,
    published_at: publishedAt,
    error_message: awaitingCreatorPlatforms.length > 0
      ? awaitingCreatorMessage(draftCaptionForRow)
      : errorMessages.join("; ") || null,
    metadata: publishMetadata,
    ...(publishedVideoUrl ? { video_url: publishedVideoUrl } : {}),
  }, inFlightLease);
  if (!finalized) {
    console.warn("[social-publishing] Provider result arrived after the worker lease was recovered; preserving the newer queue state:", item.id);
    return "deferred";
  }

  // Persist the confirmed YouTube video ID to the public catalog even when
  // another requested target is deferred; this provides a resilient playback fallback.
  await syncYouTubeVideoReferenceToCatalog(publishedItem, mergedResults.youtube);
  // The film has its own catalog row; the card it was written for has none of its media. A request
  // that names a card (content.cardSlug) links the confirmed publication onto that card here, so the
  // card becomes renderable instead of staying an empty shell beside a published film.
  const cardLink = await linkPublishedFilmToCard({
    requestId: publishedItem.content_id ?? "",
    youtubeId: typeof mergedResults.youtube?.remoteId === "string" ? mergedResults.youtube.remoteId : "",
  }).catch((linkError: unknown) => {
    // A link failure must not turn a confirmed publication into a failed one: the film is out, and
    // the next pass over this row calls the same idempotent link.
    console.error("[social-publishing] catalog card link failed:", publishedItem.content_id, linkError);
    return { status: "conflict" as const, slug: "", reason: "the link call threw" };
  });
  if (cardLink.status === "linked" || cardLink.status === "refused" || cardLink.status === "conflict") {
    console.info("[social-publishing] catalog card link:", cardLink.status, cardLink.slug, "for", publishedItem.content_id, "reason" in cardLink ? cardLink.reason : "");
  }
  const kidsCatalogSync = await syncKidsSocialPublicationToCatalog(publishedItem, publishMetadata);
  if (!kidsCatalogSync.ok) {
    console.warn("[social-publishing] Kids catalog sync will be retried by the catalog reconciler:", item.content_id, kidsCatalogSync.reason);
  }

  if (allTargetsSucceeded) {
    // The film is not out, so nothing that belongs to a publication happens here: no
    // source disposal, no "published" answer. It waits for the person who owns the account.
    if (awaitingCreatorPlatforms.length > 0) return "awaiting_creator";
    if (isVideoContentType(item.content_type)) await disposePublishedVideo(publishedItem);
    return "published";
  }
  if (hasDeferredTargets && operationalFailures.length === 0) {
    return approvalDeferredPlatforms.length > 0 && unavailablePlatforms.length === 0 ? "approval_blocked" : "deferred";
  }
  if (hasAuthFailure && !hasNonAuthFailure) return "auth_blocked";
  return "failed";
}

/**
 * Every queue item is processed through here, so a published video retires the public cache
 * exactly once and nothing else does.
 *
 * The wrapper exists rather than a call inside the publish branch because a publish has several
 * ways to succeed - the normal provider path and the recovery path that reuses confirmed provider
 * results - and the cache is only correct if all of them retire it. It is a wrapper rather than a
 * call inside each of them so that a failure, a deferral or an approval hold cannot reach it.
 */
export async function processSocialPublishItemAndRetireCache(
  item: SocialPublishQueueItem,
  options: { alreadyClaimed?: boolean; enabledPlatforms?: readonly SocialPlatform[] } = {},
): Promise<"published" | "awaiting_creator" | "auth_blocked" | "approval_blocked" | "deferred" | "failed"> {
  const outcome = await processSocialPublishItem(item, options);
  await retireCacheForPublishOutcome(outcome, {
    contentType: item.content_type,
    contentId: item.content_id,
  });
  return outcome;
}
