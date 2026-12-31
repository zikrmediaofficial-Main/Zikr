import { createHash } from "node:crypto";
import { isKidsVideoContentMarker, normalizeVideoAudience, normalizeVideoMarker } from "./video-audience-visibility";
import { inspectVideoAssetUse } from "./video-asset-registry";
import { resolveVideoAssetTopic } from "./video-asset-topic";
import { isVideoMediaFactsValid, mediaDurationLimitFor, verifyQaSnapshot, type QaSnapshot } from "./video-frame-diversity";
import { describeMissingQuranCredit } from "@/features/social/services/quran-credit";
import { rejudgeDurationOnlyQaFailure, videoDurationClassForStoredVerdict } from "./qa-duration-rejudgement";

export const REQUIRED_VIDEO_APPROVAL_CHECKS = ["sourceVerified", "audioReviewed", "visualsReviewed", "captionsReviewed", "rightsReviewed"] as const;
export type VideoApprovalCheck = (typeof REQUIRED_VIDEO_APPROVAL_CHECKS)[number];
export type VideoApprovalChecklist = Record<VideoApprovalCheck, boolean>;

export const AUTOMATED_VIDEO_QA_ENGINE = "zikr_video_factory";
export const AUTOMATED_VIDEO_QA_VERSION = "2026-11-07-auto-qa-v1";
export const AUTOMATED_VIDEO_QA_REVIEWER_ID = "system:zikr-video-factory";

export type AutomatedVideoQaRecord = {
  status: "passed";
  engine: typeof AUTOMATED_VIDEO_QA_ENGINE;
  engineVersion: typeof AUTOMATED_VIDEO_QA_VERSION;
  reviewedAt: string;
  snapshotHash: string;
  checks: VideoApprovalChecklist;
  missingChecks: [];
};

export type AutomatedVideoQaApproval = {
  approvalStatus: "approved";
  approvalReviewerId: typeof AUTOMATED_VIDEO_QA_REVIEWER_ID;
  approvalReviewedAt: string;
  approvalSnapshotHash: string;
  qualityReview: VideoApprovalChecklist & {
    reviewedAt: string;
    mode: "automated";
    reviewerId: typeof AUTOMATED_VIDEO_QA_REVIEWER_ID;
    engine: typeof AUTOMATED_VIDEO_QA_ENGINE;
    engineVersion: typeof AUTOMATED_VIDEO_QA_VERSION;
    snapshotHash: string;
  };
  kidsVideoQaStatus?: "passed";
  automatedVideoQa: AutomatedVideoQaRecord;
};
function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
export function isVideoContentType(contentType: string): boolean {
  const normalized = contentType.trim().toLowerCase();
  return normalized === "video" || normalized.endsWith("_video") || normalized === "video_generation";
}

/**
 * A clip: a window of an approved film, published as its own row.
 *
 * It is deliberately NOT folded into `isVideoContentType`. A clip has no quality review of its own and never
 * will - the words are the film's words - so the approval it needs is a different question with a different
 * answer, and it is answered in `inspectVideoClipApproval` below. What it must not do is fall through the
 * `not_required` branch, which is what a content type nobody taught the gate about does: before this,
 * `video_clip` was not a video type at all and every clip would have published unapproved.
 */
export function isClipContentType(contentType: string): boolean {
  return contentType.trim().toLowerCase() === "video_clip";
}

/** The words of a clip, compared the way the caption draws them: one space between tokens, no drawn breaks. */
function normalizeClipWords(value: string): string {
  return value.replace(/\\N/gu, " ").replace(/\s+/gu, " ").trim();
}
export function hasCompleteKidsVideoSeriesMetadata(value: unknown): boolean {
  const content = record(value);
  if (!content || normalizeVideoAudience(content.audience, false) !== "kids") return false;
  const completeSeriesIdentity =
    typeof content.seriesId === "string" && Boolean(content.seriesId.trim()) &&
    typeof content.seriesTitle === "string" && Boolean(content.seriesTitle.trim()) &&
    typeof content.learningObjective === "string" && Boolean(content.learningObjective.trim()) &&
    Number.isInteger(Number(content.seasonNumber)) && Number(content.seasonNumber) > 0 &&
    Number.isInteger(Number(content.episodeNumber)) && Number(content.episodeNumber) > 0;
  if (!completeSeriesIdentity || normalizeVideoMarker(content.contentFormat) !== "series_episode") return false;

  const originalFiction =
    normalizeVideoMarker(content.aiMode) === "original_kids_story" &&
    normalizeVideoMarker(content.sourceType) === "original_kids_fiction";
  const reviewedProphetStory = (() => {
    const review = record(content.prophetSourceReview);
    const references = Array.isArray(review?.sourceReferencesVerified)
      ? review.sourceReferencesVerified.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
      : [];
    return normalizeVideoMarker(content.workflow) === "prophet-story" &&
      normalizeVideoMarker(content.aiMode) === "source_locked" &&
      normalizeVideoMarker(content.sourceType) === "prophet_story" &&
      review?.status === "approved" &&
      typeof review.reviewerId === "string" && Boolean(review.reviewerId.trim()) &&
      !review.reviewerId.startsWith("system:") &&
      typeof review.reviewedAt === "string" && Number.isFinite(Date.parse(review.reviewedAt)) &&
      review.unsupportedDetailsRemoved === true &&
      review.scriptReviewed === true &&
      review.childSafetyReviewed === true &&
      review.symbolicClayVisualsReviewed === true &&
      references.length > 0 &&
      Array.isArray(content.prophetVisualRules) && content.prophetVisualRules.length >= 3;
  })();

  return originalFiction || reviewedProphetStory;
}

const KIDS_SERIES_METADATA_FIELDS = [
  "contentFormat",
  "aiMode",
  "sourceType",
  "seriesId",
  "seriesTitle",
  "learningObjective",
  "seasonNumber",
  "episodeNumber",
] as const;

function buildKidsSeriesMetadataPatch(requestContent: Record<string, unknown>, metadata: Record<string, unknown>): Record<string, unknown> | null {
  if (!hasCompleteKidsVideoSeriesMetadata(requestContent)) return null;
  const patch: Record<string, unknown> = {};
  for (const field of KIDS_SERIES_METADATA_FIELDS) {
    const requested = requestContent[field];
    const existing = metadata[field];
    if (existing !== undefined && existing !== null && existing !== "") {
      const matches = field === "seasonNumber" || field === "episodeNumber"
        ? Number(existing) === Number(requested)
        : String(existing).trim() === String(requested).trim();
      if (!matches) return null;
    }
    patch[field] = requested;
  }
  return patch;
}

/**
 * Legacy Kids requests stored the QA result on the catalog row, while the
 * request JSON omitted kidsVideoQaStatus. Derive only from a catalog row
 * bound to the same request, URL, hashes, template and automated-QA snapshot.
 */
export function resolveKidsVideoQaStatusForApproval(input: {
  requestContent: unknown;
  catalogMetadata: unknown;
  requestId: string;
  videoUrl: string;
  sourceHash: string | null;
  contentHash: string | null;
  templateVersion: string | null;
}): "passed" | null {
  const requestContent = record(input.requestContent);
  const metadata = record(input.catalogMetadata);
  const requestQa = record(requestContent?.automatedVideoQa);
  const metadataQa = record(metadata?.automatedVideoQa);
  if (!requestContent || !metadata || normalizeVideoAudience(requestContent.audience, false) !== "kids") return null;
  if (requestContent.kidsVideoQaStatus != null && normalizeVideoMarker(requestContent.kidsVideoQaStatus) !== "passed") return null;
  if (
    normalizeVideoMarker(metadata.kidsVideoQaStatus) !== "passed" ||
    metadata.generator !== "zikr_internal_video_factory" ||
    metadata.videoGenerationRequestId !== input.requestId ||
    metadata.generatedVideoUrl !== input.videoUrl ||
    metadata.sourceHash !== input.sourceHash ||
    metadata.contentHash !== input.contentHash ||
    metadata.templateVersion !== input.templateVersion ||
    requestContent.sourceHash !== input.sourceHash ||
    requestContent.contentHash !== input.contentHash ||
    requestContent.templateVersion !== input.templateVersion ||
    normalizeVideoAudience(metadata.audience, false) !== "kids" ||
    requestQa?.status !== "passed" ||
    metadataQa?.status !== "passed" ||
    typeof requestQa.snapshotHash !== "string" ||
    !requestQa.snapshotHash ||
    metadataQa.snapshotHash !== requestQa.snapshotHash ||
    metadata.mediaState === "purged" ||
    metadata.mediaState === "unlinked" ||
    metadata.sourceMediaMissing === true
  ) return null;
  return "passed";
}
/**
 * A placement's approval: a named person approved this film at a time, for the channel it was placed on.
 *
 * The owner's decision, 2026-12-31: «الاتنين نفس الموافقه» - a channel approval and a site approval are the
 * same approval. So this is the second route to the one approval predicate the site gate asks for, and it is
 * deliberately NOT a qualityReview: a placement asserts one thing, and a record claiming five named reviews
 * nobody performed would be a fabrication, which is what this must never become.
 *
 * What it does assert, and what the gate can therefore rely on: a human named themselves as the approver, at
 * a stated time, and the film they approved is identified by its file hash. No system or automated reviewer
 * qualifies - the placement's own field says "a person's name, never auto or system".
 */
export function hasPlacementApproval(content: unknown): boolean {
  const data = record(content);
  if (!data) return false;
  const approver = typeof data.approvedBy === "string" ? data.approvedBy.trim() : "";
  if (!approver) return false;
  const lowered = approver.toLowerCase();
  if (lowered === "auto" || lowered === "automated" || lowered === "system" || lowered.startsWith("system:")) return false;
  const approvedAt = typeof data.approvedAt === "string" ? Date.parse(data.approvedAt) : Number.NaN;
  if (!Number.isFinite(approvedAt)) return false;
  // The approval describes a file. Without the hash there is nothing it can be said to approve.
  const filmSha256 = typeof data.filmSha256 === "string" ? data.filmSha256.trim() : "";
  return filmSha256.length > 0;
}

export function hasCompleteVideoApprovalChecklist(value: unknown): value is VideoApprovalChecklist {
  const checklist = record(value);
  return REQUIRED_VIDEO_APPROVAL_CHECKS.every((key) => checklist?.[key] === true);
}
export type VideoApprovalSnapshot = {
  category: string;
  sourceHash: string | null;
  contentHash: string | null;
  templateVersion: string | null;
  videoUrl: string | null;
  audience?: string | null;
  kidsVideoQaStatus?: string | null;
  technicalQaDigest?: string | null;
};

export function buildVideoApprovalSnapshotHash(snapshot: VideoApprovalSnapshot): string | null {
  const sourceHash = snapshot.sourceHash?.trim();
  const contentHash = snapshot.contentHash?.trim();
  const videoUrl = snapshot.videoUrl?.trim();
  const category = snapshot.category.trim();
  if (!sourceHash || !contentHash || !videoUrl || !category) return null;
  const audience = normalizeVideoAudience(snapshot.audience);
  if (!audience) return null;
  if (audience === "kids" && normalizeVideoMarker(snapshot.kidsVideoQaStatus) !== "passed") return null;
  const canonical = JSON.stringify([
    category,
    sourceHash,
    contentHash,
    snapshot.templateVersion?.trim() ?? "",
    videoUrl,
    ...(snapshot.technicalQaDigest?.trim() ? ["technical-qa", snapshot.technicalQaDigest.trim()] : []),
    ...(audience === "kids" ? ["kids", "passed"] : []),
  ]);
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function createAutomatedVideoQaApproval(input: {
  snapshot: VideoApprovalSnapshot;
  checks: VideoApprovalChecklist;
  reviewedAt?: string;
}): AutomatedVideoQaApproval | null {
  const snapshotHash = buildVideoApprovalSnapshotHash(input.snapshot);
  const reviewedAt = input.reviewedAt ?? new Date().toISOString();
  if (
    !snapshotHash ||
    !hasCompleteVideoApprovalChecklist(input.checks) ||
    !Number.isFinite(Date.parse(reviewedAt))
  ) return null;

  const qualityReview: AutomatedVideoQaApproval["qualityReview"] = {
    ...input.checks,
    reviewedAt,
    mode: "automated",
    reviewerId: AUTOMATED_VIDEO_QA_REVIEWER_ID,
    engine: AUTOMATED_VIDEO_QA_ENGINE,
    engineVersion: AUTOMATED_VIDEO_QA_VERSION,
    snapshotHash,
  };
  const automatedVideoQa: AutomatedVideoQaRecord = {
    status: "passed",
    engine: AUTOMATED_VIDEO_QA_ENGINE,
    engineVersion: AUTOMATED_VIDEO_QA_VERSION,
    reviewedAt,
    snapshotHash,
    checks: input.checks,
    missingChecks: [],
  };
  return {
    approvalStatus: "approved",
    approvalReviewerId: AUTOMATED_VIDEO_QA_REVIEWER_ID,
    approvalReviewedAt: reviewedAt,
    approvalSnapshotHash: snapshotHash,
    qualityReview,
    ...(normalizeVideoAudience(input.snapshot.audience) === "kids" ? { kidsVideoQaStatus: "passed" as const } : {}),
    automatedVideoQa,
  };
}

export function buildVideoCatalogApprovalPatch(input: {
  metadata: unknown;
  requestContent: unknown;
  requestId: string;
  videoUrl: string;
  sourceHash: string | null;
  contentHash: string | null;
  templateVersion: string | null;
  snapshotHash: string;
  reviewerId: string;
  reviewedAt: string;
  checks: VideoApprovalChecklist;
}): { metadata: Record<string, unknown>; updated_at: string } | null {
  const metadata = record(input.metadata);
  const requestContent = record(input.requestContent);
  const requestId = input.requestId.trim();
  const videoUrl = input.videoUrl.trim();
  const sourceHash = input.sourceHash?.trim() ?? "";
  const contentHash = input.contentHash?.trim() ?? "";
  const templateVersion = input.templateVersion?.trim() ?? "";
  const snapshotHash = input.snapshotHash.trim();
  const reviewerId = input.reviewerId.trim();
  const requestQa = record(requestContent?.automatedVideoQa);
  const metadataQa = record(metadata?.automatedVideoQa);
  const audience = normalizeVideoAudience(requestContent?.audience, false);
  if (audience && isKidsVideoContentMarker(requestContent) && audience !== "kids") return null;

  if (
    !metadata ||
    !requestContent ||
    metadata.generator !== "zikr_internal_video_factory" ||
    metadata.videoGenerationRequestId !== requestId ||
    typeof metadata.generatedVideoUrl !== "string" ||
    metadata.generatedVideoUrl.trim() !== videoUrl ||
    typeof metadata.sourceHash !== "string" ||
    metadata.sourceHash.trim() !== sourceHash ||
    typeof metadata.contentHash !== "string" ||
    metadata.contentHash.trim() !== contentHash ||
    typeof metadata.templateVersion !== "string" ||
    metadata.templateVersion.trim() !== templateVersion ||
    !requestId ||
    !videoUrl ||
    !sourceHash ||
    !contentHash ||
    !templateVersion ||
    !/^[a-f0-9]{64}$/i.test(snapshotHash) ||
    !reviewerId ||
    reviewerId === AUTOMATED_VIDEO_QA_REVIEWER_ID ||
    !Number.isFinite(Date.parse(input.reviewedAt)) ||
    !hasCompleteVideoApprovalChecklist(input.checks) ||
    requestContent.approvalStatus !== "approved" ||
    requestContent.approvalSnapshotHash !== snapshotHash ||
    !isVideoApprovalRecorded(requestContent, snapshotHash) ||
    requestQa?.status !== "passed" ||
     requestQa.snapshotHash !== snapshotHash ||
    !audience ||
    (metadata.audience != null && normalizeVideoAudience(metadata.audience, false) !== audience) ||
    (metadata.approvalStatus != null && metadata.approvalStatus !== "approved") ||
    (metadata.approvalSnapshotHash != null && metadata.approvalSnapshotHash !== snapshotHash) ||
    metadataQa?.status !== "passed" ||
     metadataQa.snapshotHash !== snapshotHash ||
    metadata.mediaState === "purged" ||
    metadata.mediaState === "unlinked" ||
    metadata.sourceMediaMissing === true
  ) return null;

  const kidsSeriesMetadataPatch = audience === "kids"
    ? buildKidsSeriesMetadataPatch(requestContent, metadata)
    : null;
  if (audience === "kids" && (
    normalizeVideoMarker(requestContent.kidsVideoQaStatus) !== "passed" ||
    normalizeVideoMarker(metadata.kidsVideoQaStatus) !== "passed" ||
    !kidsSeriesMetadataPatch
  )) return null;

  const qualityReview = {
    ...input.checks,
    reviewedAt: input.reviewedAt,
    mode: "human",
    reviewerId,
  };
  return {
    metadata: {
      ...metadata,
      ...(kidsSeriesMetadataPatch ?? {}),
      approvalStatus: "approved",
      approvalReviewerId: reviewerId,
      approvalReviewedAt: input.reviewedAt,
      approvalSnapshotHash: snapshotHash,
      qualityReview,
    },
    updated_at: input.reviewedAt,
  };
}

/**
 * Is the approval on this row complete, without asking what URL the film lived on when it was given?
 *
 * The fingerprint check (`isVideoApprovalRecorded`) binds the approval to a hash that includes the
 * master URL. That binding is what refused four due rows on 2026-12-21 after the media archive moved
 * their films to the GitHub release: the URL moved, so the hash moved, and the approval described the
 * same bytes. The binding that replaces it is the file's digest, verified against the bytes the row
 * would publish by verifyApprovedMasterBytes. This function keeps everything the old check knew about
 * the record itself - the technical QA snapshot, the media facts, the five checks, the reviewer and
 * its timestamps, the automated engine and version - and drops only the hash equality.
 */
export function hasCompleteVideoApprovalRecord(content: unknown): boolean {
  return approvalRecordIsComplete(content, null, false);
}

export function isVideoApprovalRecorded(content: unknown, expectedSnapshotHash: string | null): boolean {
  return approvalRecordIsComplete(content, expectedSnapshotHash, true);
}

function approvalRecordIsComplete(content: unknown, expectedSnapshotHash: string | null, requireFingerprint: boolean): boolean {
  const data = record(content);
  // Two routes to the same predicate, each stating what it is: the gate's own six-part review, or a
  // placement's named approval. The second is the owner's decision of 2026-12-31 and it claims nothing the
  // first does - see hasPlacementApproval.
  const placementApproved = hasPlacementApproval(content);
  if (data?.approvalStatus !== "approved" && !placementApproved) return false;
  // hasPlacementApproval only answers true for a record, so data is not null on that route; saying it here
  // is what lets the compiler see it too.
  if (!data) return false;
  if (placementApproved && data.approvalStatus !== "approved") {
    // A placement binds to the file by hash, so the fingerprint question is already answered by
    // hasPlacementApproval requiring filmSha256. The technical QA gate below still applies when present.
    if (data?.videoTechnicalQaStatus != null) {
      const technicalQa = record(data.videoTechnicalQa);
      if (
        data.videoTechnicalQaStatus !== "passed" ||
        !technicalQa ||
        !verifyQaSnapshot(technicalQa as unknown as QaSnapshot) ||
        !isVideoMediaFactsValid(technicalQa.media, mediaDurationLimitFor((technicalQa as { envelope?: unknown }).envelope))
      ) return false;
    }
    return true;
  }
  if (typeof data.approvalReviewerId !== "string" || !data.approvalReviewerId.trim()) return false;
  if (requireFingerprint && (!expectedSnapshotHash || data.approvalSnapshotHash !== expectedSnapshotHash)) return false;
  const reviewedAt = typeof data.approvalReviewedAt === "string" ? Date.parse(data.approvalReviewedAt) : Number.NaN;
  if (!Number.isFinite(reviewedAt)) return false;
  if (data.videoTechnicalQaStatus != null) {
    const technicalQa = record(data.videoTechnicalQa);
    if (
      data.videoTechnicalQaStatus !== "passed" ||
      !technicalQa ||
      !verifyQaSnapshot(technicalQa as unknown as QaSnapshot) ||
      !isVideoMediaFactsValid(technicalQa.media, mediaDurationLimitFor((technicalQa as { envelope?: unknown }).envelope))
    ) return false;
  }
  const reviewData = record(data.qualityReview);
  if (!hasCompleteVideoApprovalChecklist(reviewData)) return false;
  const review = reviewData as Record<string, unknown>;
  const reviewTimestamp = review.reviewedAt;
  if (typeof reviewTimestamp !== "string" || !Number.isFinite(Date.parse(reviewTimestamp))) return false;

  if (data.approvalReviewerId === AUTOMATED_VIDEO_QA_REVIEWER_ID) {
    const automated = record(data.automatedVideoQa);
    return review.mode === "automated" &&
      review.engine === AUTOMATED_VIDEO_QA_ENGINE &&
      review.engineVersion === AUTOMATED_VIDEO_QA_VERSION &&
      (!requireFingerprint || review.snapshotHash === expectedSnapshotHash) &&
      automated?.status === "passed" &&
      automated.engine === AUTOMATED_VIDEO_QA_ENGINE &&
      automated.engineVersion === AUTOMATED_VIDEO_QA_VERSION &&
      (!requireFingerprint || automated.snapshotHash === expectedSnapshotHash) &&
      hasCompleteVideoApprovalChecklist(automated.checks);
  }

  // Existing administrator approvals remain valid for historical records.
  return true;
}

export function isAutomatedKidsVideoApprovalRecorded(content: unknown, expectedSnapshotHash: string | null): boolean {
  const data = record(content);
  const review = record(data?.qualityReview);
  const automated = record(data?.automatedVideoQa);
  return normalizeVideoAudience(data?.audience, false) === "kids" &&
    normalizeVideoMarker(data?.kidsVideoQaStatus) === "passed" &&
    data?.approvalReviewerId === AUTOMATED_VIDEO_QA_REVIEWER_ID &&
    isVideoApprovalRecorded(data, expectedSnapshotHash) &&
    review?.mode === "automated" &&
    review.reviewerId === AUTOMATED_VIDEO_QA_REVIEWER_ID &&
    review.reviewedAt === data?.approvalReviewedAt &&
    automated?.reviewedAt === data?.approvalReviewedAt &&
    review.engine === AUTOMATED_VIDEO_QA_ENGINE &&
    review.engineVersion === AUTOMATED_VIDEO_QA_VERSION &&
    review.snapshotHash === expectedSnapshotHash &&
    automated?.status === "passed" &&
    automated.engine === AUTOMATED_VIDEO_QA_ENGINE &&
    automated.engineVersion === AUTOMATED_VIDEO_QA_VERSION &&
    automated.snapshotHash === expectedSnapshotHash &&
    hasCompleteVideoApprovalChecklist(automated.checks);
}

export type VideoPublishRequestSnapshot = {
  status: string;
  category: string;
  video_url: string | null;
  source_hash: string | null;
  content_hash: string | null;
  template_version: string | null;
  content: unknown;
};
export function buildVideoApprovalSnapshotHashForRequest(request: VideoPublishRequestSnapshot | null): string | null {
  if (!request || request.status !== "completed" || !request.video_url) return null;
  const content = record(request.content);
  const audience = normalizeVideoAudience(content?.audience);
  if (!audience || (content && isKidsVideoContentMarker(content) && audience !== "kids")) return null;
  return buildVideoApprovalSnapshotHash({
    category: request.category,
    sourceHash: request.source_hash,
    contentHash: request.content_hash,
    templateVersion: request.template_version,
    videoUrl: request.video_url,
    audience,
    kidsVideoQaStatus: typeof content?.kidsVideoQaStatus === "string" ? content.kidsVideoQaStatus : null,
    technicalQaDigest: typeof record(content?.videoTechnicalQa)?.digest === "string"
      ? String(record(content?.videoTechnicalQa)?.digest)
      : null,
  });
}

export type VideoPublishApprovalDiagnostics = {
  approved: boolean;
  reason: string | null;
  missingChecks: VideoApprovalCheck[];
  approvalStatus: string | null;
  /**
   * Which route satisfied the approval predicate, named so a reader never has to infer it.
   *
   * The owner's decision of 2026-12-31 («الاتنين نفس الموافقه») made a placement's named approval a
   * second route to the same predicate. Two routes to one predicate are only honest if the gate says
   * which one it accepted: `placement` means a named person approved this film at a time for the
   * channels it was placed on, and claims nothing about a quality review nobody performed; `review`
   * means the gate's own six-part record. Absent or null on a refusal.
   */
  approvalRoute?: "review" | "placement" | "owner_override" | "rejudged_under_current_ceiling" | null;
};

/**
 * A re-render replaces the master file, and the approval record describes the file it replaced.
 *
 * On 2026-12-14 a Quran video did not publish at its 06:30 slot. Its queue row was due and claimable; the
 * gate refused it because the queue named one file and the request named another, and the request's
 * qualityReview - all five checks, written the afternoon before - described the older of the two. Nobody had
 * reviewed the file that would actually have gone out.
 *
 * So a replaced master invalidates the review rather than inheriting it. The gate then has nothing to approve
 * until somebody reviews the new file, which is the only state that is both safe and visible. This is the same
 * rule the catalog refresh already enforces with its approval fingerprint, applied to the request side, so the
 * three places that carry a URL cannot disagree about which file was reviewed.
 */
/**
 * The queue row and the generation request each carry the master URL, and nothing kept them honest with each
 * other except a comparison at the publish gate - which is how a re-render at 00:09 left a due row naming the
 * old file and the publish silently refused it at 06:30.
 *
 * The two are allowed to disagree in exactly one place: the completion path, which reconciles the queue row to
 * the master it just produced. Anywhere else a disagreement is a defect in the caller, so this returns the two
 * URLs and the caller decides - and where the caller has no business reconciling, it throws.
 */
export function queueMasterMismatch(input: {
  queueVideoUrl: string | null | undefined;
  requestVideoUrl: string | null | undefined;
}): { queueVideoUrl: string; requestVideoUrl: string } | null {
  const queue = typeof input.queueVideoUrl === "string" ? input.queueVideoUrl.trim() : "";
  const request = typeof input.requestVideoUrl === "string" ? input.requestVideoUrl.trim() : "";
  // One side empty is not a disagreement: a queue row can exist before a request has a file, and a request can
  // be re-rendered before anything is queued.
  if (!queue || !request || queue === request) return null;
  return { queueVideoUrl: queue, requestVideoUrl: request };
}

export function assertQueueMasterMatches(input: {
  queueVideoUrl: string | null | undefined;
  requestVideoUrl: string | null | undefined;
  where: string;
}): void {
  const mismatch = queueMasterMismatch(input);
  if (!mismatch) return;
  throw new Error(
    `${input.where}: the social queue row names ${mismatch.queueVideoUrl} while the request names ` +
      `${mismatch.requestVideoUrl}. Reconcile it in the completion path; any other write that leaves these ` +
      `two disagreeing publishes a file nobody reviewed.`,
  );
}

export function invalidateApprovalForReplacedMaster(input: {
  content: Record<string, unknown> | null | undefined;
  previousVideoUrl: string | null | undefined;
  nextVideoUrl: string | null | undefined;
  invalidatedAt: string;
}): Record<string, unknown> | null {
  const content = input.content && typeof input.content === "object" ? { ...input.content } : null;
  if (!content) return content;
  const previous = typeof input.previousVideoUrl === "string" ? input.previousVideoUrl.trim() : "";
  const next = typeof input.nextVideoUrl === "string" ? input.nextVideoUrl.trim() : "";
  // No previous master, or the same file: nothing to invalidate. A first render has no older file that a
  // review could describe, so there is nothing to lose.
  //
  // `next` may be empty. An admin retry is exactly that case: the reviewed file is being withdrawn before a
  // replacement exists, and the row must come out unreviewed rather than keep a verdict about a file that is
  // about to be replaced.
  if (!previous || previous === next) return content;
  const placementApproved = typeof content.approvedBy === "string" && content.approvedBy.trim().length > 0;
  if (!content.qualityReview && !content.approvalStatus && !placementApproved) return content;

  const previousReview = record(content.qualityReview);
  return {
    ...content,
    // Null rather than edited: a review is a verdict about one file, and there is no partial version of it
    // that means anything for a different one.
    qualityReview: null,
    // A placement's approval described the file too, so it goes with it. Without this a replaced master
    // would keep a named approval of a film nobody can watch, and the gate would read it as approval of
    // the replacement.
    ...(placementApproved ? { approvedBy: null, approvedAt: null } : {}),
    approvalStatus: "invalidated",
    approvalInvalidatedAt: input.invalidatedAt,
    approvalInvalidatedReason: "استُبدل ملف الفيديو بعد المراجعة، فالمراجعة السابقة تصف ملفًا آخر ولا تصلح للنشر.",
    // Null when the replacement does not exist yet, which is the admin-retry case: the record still names
    // the file whose review was withdrawn.
    approvalInvalidatedMasterUrl: next || null,
    approvalInvalidatedPreviousMasterUrl: previous || null,
    approvalInvalidatedPreviousReview: previousReview ?? null,
  };
}

/**
 * The patch an administrator's asset replacement writes.
 *
 * This is the second of the two admin paths that may withdraw a review: the admin is saying "this file is
 * not the one that was reviewed", so the row must come out unreviewed until a render produces a verdict for
 * whatever file it ends up with. The previous master and the previous review stay on the row as evidence,
 * and the reason the admin gave is recorded beside them - a replacement nobody can explain later is
 * indistinguishable from a mistake.
 */
/**
 * What is written on a queue row when the publisher declines it for approval.
 *
 * The row is not touched today: the scan checks approval before it selects a video row, so a row waiting for
 * approval is simply never picked, and nothing on it says why. It then looks exactly like a row that never
 * ran - the same invisibility as a publish that is withdrawn without leaving a trace in the queue.
 *
 * The status stays as it is on purpose. The hold is a note, not a gate: the scan re-checks approval every
 * tick, so the row comes back the moment the approval exists, with nothing to clear by hand.
 */
export function buildVideoApprovalHoldMetadata(input: {
  metadata: unknown;
  reason: string;
  at: string;
}): Record<string, unknown> | null {
  const base = record(input.metadata) ?? {};
  const reason = input.reason.trim();
  if (!reason || !Number.isFinite(Date.parse(input.at))) return null;
  return {
    ...base,
    approvalBlocked: true,
    approvalBlockedAt: input.at,
    approvalBlockedReason: reason,
  };
}

export function buildMasterReplacementPatch(input: {
  content: unknown;
  previousVideoUrl: string | null | undefined;
  nextVideoUrl: string;
  reason: string;
  replacedAt: string;
}): { videoUrl: string; content: Record<string, unknown> } | null {
  const next = input.nextVideoUrl.trim();
  const reason = input.reason.trim();
  const previous = typeof input.previousVideoUrl === "string" ? input.previousVideoUrl.trim() : "";
  if (!next || !reason || !Number.isFinite(Date.parse(input.replacedAt))) return null;
  // Replacing a file with itself is not a replacement, and the caller has to say which asset.
  if (next === previous) return null;
  const base = record(input.content) ?? {};
  const invalidated = invalidateApprovalForReplacedMaster({
    content: base,
    previousVideoUrl: previous,
    nextVideoUrl: next,
    invalidatedAt: input.replacedAt,
  }) ?? base;
  return {
    videoUrl: next,
    content: {
      ...invalidated,
      approvalStatus: "invalidated",
      approvalReplacedByAdminAt: input.replacedAt,
      approvalReplacedByAdminReason: reason,
    },
  };
}

/**
 * A clip inherits its film's approval, and only where the two are the same words.
 *
 * A clip is a subset of a film that a person already reviewed and approved: the plate, the recitation, the
 * text, the line breaks and the font are the film's, and the only thing that changed is where the block is
 * anchored. Making a human re-approve the same eleven verses one clip at a time is a queue of work that
 * teaches the reviewer to click approve, which is worse than no second review at all.
 *
 * So the clip carries its parent's approval snapshot and this gate answers three questions instead:
 *
 *   1. Is the film still approved, at the fingerprint the clip was cut from? A re-render invalidates the
 *      review of the file it replaced, so a clip cut from the old master cannot inherit the new approval.
 *   2. Are these the same words? The clip's text has to be the film's text for the ayahs the clip covers,
 *      token for token. An approval covers words; a clip whose words drifted is a different thing and is
 *      refused rather than inheriting anything.
 *   3. Does the caption still carry what the licence and the pointer require? The credits live in the
 *      caption, so a clip that lost them is not covered by an approval of a film that had them.
 *
 * A refusal here is a refusal of the clip alone. The film is untouched, and re-cutting from the current
 * master with the same words is the whole fix.
 */
export function inspectVideoClipApproval(input: {
  contentId: string | null;
  queuedVideoUrl: string | null;
  request: VideoPublishRequestSnapshot | null;
  parentRequest: VideoPublishRequestSnapshot | null;
}): VideoPublishApprovalDiagnostics {
  const refuse = (reason: string): VideoPublishApprovalDiagnostics => ({
    approved: false,
    reason,
    missingChecks: [...REQUIRED_VIDEO_APPROVAL_CHECKS],
    approvalStatus: null,
  });
  if (!input.contentId || !input.queuedVideoUrl || !input.request) {
    return refuse("\u0628\u064a\u0627\u0646\u0627\u062a \u0637\u0644\u0628 \u0627\u0644\u0645\u0642\u0637\u0639 \u0623\u0648 \u0645\u0644\u0641\u0647 \u063a\u064a\u0631 \u0645\u0643\u062a\u0645\u0644\u0629.");
  }
  if (input.request.status !== "completed" || !input.request.video_url) {
    return refuse("\u0627\u0644\u0645\u0642\u0637\u0639 \u0644\u0645 \u064a\u0643\u062a\u0645\u0644 \u062a\u0648\u0644\u064a\u062f\u0647 \u0623\u0648 \u0644\u0645 \u064a\u0639\u062f \u0645\u0644\u0641\u0647 \u0645\u062a\u0627\u062d\u064b\u0627.");
  }
  if (!sameMasterFile(input.queuedVideoUrl, input.request.video_url)) {
    return refuse("\u0645\u0644\u0641 \u0627\u0644\u0645\u0642\u0637\u0639 \u0641\u064a \u0627\u0644\u0637\u0627\u0628\u0648\u0631 \u0645\u062e\u062a\u0644\u0641 \u0639\u0646 \u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0630\u064a \u062a\u0645 \u062a\u0648\u0644\u064a\u062f\u0647.");
  }
  const content = record(input.request.content);
  const clip = record(content?.clip);
  if (!content || !clip) {
    return refuse("\u0637\u0644\u0628 \u0627\u0644\u0645\u0642\u0637\u0639 \u0644\u0627 \u064a\u062d\u0645\u0644 \u0628\u064a\u0627\u0646\u0627\u062a \u0627\u0644\u0645\u0642\u0637\u0639 (\u0627\u0644\u0641\u064a\u0644\u0645 \u0627\u0644\u0623\u0635\u0644 \u0648\u0646\u0637\u0627\u0642 \u0627\u0644\u0622\u064a\u0627\u062a).");
  }
  const parentRequestId = typeof clip.parentRequestId === "string" ? clip.parentRequestId.trim() : "";
  const parentSnapshotHash = typeof clip.parentApprovalSnapshotHash === "string" ? clip.parentApprovalSnapshotHash.trim() : "";
  if (!parentRequestId || !parentSnapshotHash) {
    return refuse("\u0627\u0644\u0645\u0642\u0637\u0639 \u0644\u0627 \u064a\u062d\u0645\u0644 \u0627\u0639\u062a\u0645\u0627\u062f \u0627\u0644\u0641\u064a\u0644\u0645 \u0627\u0644\u0623\u0635\u0644 \u0623\u0648 \u0628\u0635\u0645\u062a\u0647\u060c \u0641\u0644\u0627 \u064a\u0645\u0643\u0646\u0647 \u0623\u0646 \u064a\u0648\u0631\u0651\u062b \u0627\u0639\u062a\u0645\u0627\u062f\u064b\u0627.");
  }
  const parent = input.parentRequest;
  if (!parent) {
    return refuse("\u0627\u0644\u0641\u064a\u0644\u0645 \u0627\u0644\u0623\u0635\u0644 \u0644\u0644\u0645\u0642\u0637\u0639 \u063a\u064a\u0631 \u0645\u062a\u0627\u062d\u060c \u0641\u0644\u0627 \u064a\u0645\u0643\u0646 \u0627\u0644\u062a\u062d\u0642\u0642 \u0645\u0646 \u0627\u0639\u062a\u0645\u0627\u062f\u0647.");
  }
  if (parent.status !== "completed" || !parent.video_url) {
    return refuse("\u0627\u0644\u0641\u064a\u0644\u0645 \u0627\u0644\u0623\u0635\u0644 \u063a\u064a\u0631 \u0645\u0643\u062a\u0645\u0644\u060c \u0641\u0644\u0627 \u064a\u0648\u0631\u0651\u062b \u0627\u0639\u062a\u0645\u0627\u062f\u064b\u0627 \u0644\u0645\u0642\u0637\u0639\u0647.");
  }
  const parentHash = buildVideoApprovalSnapshotHashForRequest(parent);
  if (!parentHash || parentHash !== parentSnapshotHash) {
    return refuse("\u0628\u0635\u0645\u0629 \u0627\u0639\u062a\u0645\u0627\u062f \u0627\u0644\u0641\u064a\u0644\u0645 \u0627\u0644\u0623\u0635\u0644 \u062a\u063a\u064a\u0651\u0631\u062a \u0645\u0646\u0630 \u062a\u0648\u0644\u064a\u062f \u0627\u0644\u0645\u0642\u0637\u0639\u061b \u064a\u0644\u0632\u0645 \u0625\u0639\u0627\u062f\u0629 \u0627\u0644\u062a\u0648\u0644\u064a\u062f \u0645\u0646 \u0627\u0644\u0646\u0633\u062e\u0629 \u0627\u0644\u0645\u0639\u062a\u0645\u062f\u0629.");
  }
  const parentContent = record(parent.content);
  if (!isVideoApprovalRecorded(parentContent, parentHash)) {
    return refuse("\u0627\u0644\u0641\u064a\u0644\u0645 \u0627\u0644\u0623\u0635\u0644 \u063a\u064a\u0631 \u0645\u0639\u062a\u0645\u062f \u0644\u0644\u0646\u0634\u0631\u060c \u0641\u0644\u0627 \u064a\u0648\u0631\u0651\u062b \u0627\u0639\u062a\u0645\u0627\u062f\u064b\u0627 \u0644\u0645\u0642\u0637\u0639\u0647.");
  }
  const fromAyah = Number(clip.fromAyah);
  const toAyah = Number(clip.toAyah);
  const clipText = normalizeClipWords(typeof clip.text === "string" ? clip.text : "");
  if (!clipText) {
    return refuse("\u0627\u0644\u0645\u0642\u0637\u0639 \u0644\u0627 \u064a\u062d\u0645\u0644 \u0646\u0635 \u0627\u0644\u0622\u064a\u0629 \u0627\u0644\u0630\u064a \u064a\u0631\u0633\u0645\u0647\u060c \u0641\u0644\u0627 \u064a\u0645\u0643\u0646 \u0645\u0637\u0627\u0628\u0642\u062a\u0647 \u0628\u0646\u0635 \u0627\u0644\u0641\u064a\u0644\u0645.");
  }
  const parentAyahs = Array.isArray(parentContent?.quranAyahs) ? parentContent.quranAyahs : [];
  const coveredText = normalizeClipWords(
    parentAyahs
      .map((entry) => record(entry))
      .filter((entry): entry is Record<string, unknown> => Boolean(entry))
      .filter((entry) => {
        const number = Number(entry.ayahNumber);
        return Number.isFinite(number) && number >= fromAyah && number <= toAyah;
      })
      .map((entry) => (typeof entry.text === "string" ? entry.text : ""))
      .join(" "),
  );
  if (!coveredText) {
    return refuse("\u0627\u0644\u0641\u064a\u0644\u0645 \u0627\u0644\u0623\u0635\u0644 \u0644\u0627 \u064a\u062d\u0645\u0644 \u0646\u0635 \u0627\u0644\u0622\u064a\u0627\u062a \u0627\u0644\u062a\u064a \u064a\u063a\u0637\u064a\u0647\u0627 \u0627\u0644\u0645\u0642\u0637\u0639.");
  }
  if (coveredText !== clipText) {
    return refuse("\u0646\u0635 \u0627\u0644\u0645\u0642\u0637\u0639 \u0644\u0627 \u064a\u0637\u0627\u0628\u0642 \u0646\u0635 \u0627\u0644\u0641\u064a\u0644\u0645 \u0627\u0644\u0623\u0635\u0644 \u0644\u062a\u0644\u0643 \u0627\u0644\u0622\u064a\u0629\u061b \u0627\u0644\u0627\u0639\u062a\u0645\u0627\u062f \u0627\u0644\u0645\u0648\u0631\u0648\u062b \u0644\u0627 \u064a\u063a\u0637\u064a \u0643\u0644\u0645\u0627\u062a \u0645\u062e\u062a\u0644\u0641\u0629.");
  }
  const caption = typeof clip.caption === "string" ? clip.caption : "";
  if (!caption.trim()) {
    return refuse("\u0627\u0644\u0645\u0642\u0637\u0639 \u0644\u0627 \u064a\u062d\u0645\u0644 \u0648\u0635\u0641\u064b\u0627\u060c \u0648\u0648\u0635\u0641\u0647 \u0647\u0648 \u0645\u0627 \u064a\u062d\u0645\u0644 \u0627\u0644\u0625\u0633\u0646\u0627\u062f \u0648\u0627\u0644\u062d\u0642\u0648\u0642.");
  }
  const parentUrl = typeof clip.parentUrl === "string" ? clip.parentUrl.trim() : "";
  if (!/^https?:\/\//i.test(parentUrl)) {
    return refuse("\u0627\u0644\u0645\u0642\u0637\u0639 \u0644\u0627 \u064a\u062d\u0645\u0644 \u0631\u0627\u0628\u0637 \u0627\u0644\u0641\u064a\u0644\u0645 \u0627\u0644\u0643\u0627\u0645\u0644\u060c \u0648\u0647\u0648 \u0627\u0644\u0633\u0628\u0628 \u0627\u0644\u0648\u062d\u064a\u062f \u0644\u0648\u062c\u0648\u062f \u0627\u0644\u0645\u0642\u0637\u0639.");
  }
  if (!caption.includes(parentUrl)) {
    return refuse("\u0648\u0635\u0641 \u0627\u0644\u0645\u0642\u0637\u0639 \u0644\u0627 \u064a\u0634\u064a\u0631 \u0625\u0644\u0649 \u0627\u0644\u0641\u064a\u0644\u0645 \u0627\u0644\u0643\u0627\u0645\u0644\u061b \u0627\u0644\u0645\u0642\u0637\u0639 \u0628\u0644\u0627 \u0631\u0627\u0628\u0637 \u064a\u062e\u0633\u0631 \u0627\u0644\u0645\u0634\u0627\u0647\u062f \u0627\u0644\u0630\u064a \u062c\u0627\u0621 \u0645\u0646\u0647.");
  }
  if (parent.category === "quran") {
    const missingCredit = describeMissingQuranCredit(caption, "quran_video");
    if (missingCredit) {
      return refuse("\u0648\u0635\u0641 \u0627\u0644\u0645\u0642\u0637\u0639 \u0644\u0627 \u064a\u0648\u0641\u064a \u062d\u0642\u0648\u0642 \u0627\u0644\u0646\u0635 \u0648\u0627\u0644\u062a\u0644\u0627\u0648\u0629: " + missingCredit + ".");
    }
  }
  // Inherited, and named as inherited: a reader of the row can tell an approval a person gave the film from
  // an approval the clip earned, and there is no such thing as the second one.
  return { approved: true, reason: null, missingChecks: [], approvalStatus: "inherited_from_parent" };
}

export function inspectVideoQueueItemApproval(input: {
  contentType: string;
  contentId: string | null;
  queuedVideoUrl: string | null;
  request: VideoPublishRequestSnapshot | null;
  /** The film a clip was cut from. Ignored for every other content type. */
  parentRequest?: VideoPublishRequestSnapshot | null;
}): VideoPublishApprovalDiagnostics {
  // A clip is answered before the video branch, not inside it: it has no quality review to inspect, and the
  // question it does raise - is its parent approved, and are these the same words - is a different one.
  if (isClipContentType(input.contentType)) {
    return inspectVideoClipApproval({
      contentId: input.contentId,
      queuedVideoUrl: input.queuedVideoUrl,
      request: input.request,
      parentRequest: input.parentRequest ?? null,
    });
  }
  if (!isVideoContentType(input.contentType)) {
    return { approved: true, reason: null, missingChecks: [], approvalStatus: "not_required" };
  }
  if (!input.contentId || !input.queuedVideoUrl || !input.request) {
    return { approved: false, reason: "بيانات طلب الفيديو أو ملفه غير مكتملة.", missingChecks: [...REQUIRED_VIDEO_APPROVAL_CHECKS], approvalStatus: null };
  }
  if (input.request.status !== "completed" || !input.request.video_url) {
    return { approved: false, reason: "الفيديو لم يكتمل توليده أو لم يعد ملفه متاحًا.", missingChecks: [...REQUIRED_VIDEO_APPROVAL_CHECKS], approvalStatus: record(input.request.content)?.approvalStatus === "approved" ? "approved" : null };
  }
  if (!sameMasterFile(input.queuedVideoUrl, input.request.video_url)) {
    return { approved: false, reason: "ملف الفيديو في الطابور مختلف عن الملف الذي تمت مراجعته؛ يلزم تحديث الطابور وإعادة المراجعة.", missingChecks: [...REQUIRED_VIDEO_APPROVAL_CHECKS], approvalStatus: typeof record(input.request.content)?.approvalStatus === "string" ? String(record(input.request.content)?.approvalStatus) : null };
  }

  const content = record(input.request.content);
  if (!content) {
    return { approved: false, reason: "بيانات طلب الفيديو غير مكتملة.", missingChecks: [...REQUIRED_VIDEO_APPROVAL_CHECKS], approvalStatus: null };
  }
  const reviewData = record(content.qualityReview);
  const missingChecks = REQUIRED_VIDEO_APPROVAL_CHECKS.filter((key) => reviewData?.[key] !== true);
  const approvalStatus = typeof content.approvalStatus === "string" ? content.approvalStatus : null;
  const audience = normalizeVideoAudience(content.audience);
  if (!audience) {
    return { approved: false, reason: "فئة الجمهور غير معروفة؛ تم إيقاف النشر لحين مراجعة البيانات.", missingChecks: [...REQUIRED_VIDEO_APPROVAL_CHECKS], approvalStatus };
  }
  if (isKidsVideoContentMarker(content) && audience !== "kids") {
    return {
      approved: false,
      reason: "علامات محتوى الأطفال لا تتوافق مع فئة الجمهور المسجلة؛ تم إيقاف النشر الخارجي.",
      missingChecks: [...REQUIRED_VIDEO_APPROVAL_CHECKS],
      approvalStatus,
    };
  }

  // Owner override: an approval the account owner pressed himself, recorded in
  // content.ownerApprovalOverride with who, when, why and the checks it skipped.
  // It settles this one request. The gates, the rights rules and the asset topic
  // controls are unchanged and still decide every other path.
  const ownerOverride = record(content.ownerApprovalOverride);
  if (
    ownerOverride?.approved === true &&
    typeof ownerOverride.approvedBy === "string" && ownerOverride.approvedBy.trim().length > 0 &&
    typeof ownerOverride.approvedAt === "string" && ownerOverride.approvedAt.trim().length > 0 &&
    typeof ownerOverride.reason === "string" && ownerOverride.reason.trim().length > 0
  ) {
    return { approved: true, reason: null, missingChecks: [], approvalStatus: "owner_override", approvalRoute: "owner_override" };
  }
  if (audience === "kids" && (
    !hasCompleteKidsVideoSeriesMetadata(content) ||
    normalizeVideoMarker(content.kidsVideoQaStatus) !== "passed"
  )) {
    return {
      approved: false,
      reason: "فحص أمان فيديو الأطفال أو بيانات السلسلة غير مكتملة؛ تم إيقاف النشر الخارجي.",
      missingChecks: [...REQUIRED_VIDEO_APPROVAL_CHECKS],
      approvalStatus,
    };
  }
  // The fingerprint's only job here was to prove the approval describes this render, and it did it by
  // hashing the master URL. That meant a host move invalidated an approval given to the same film: on
  // 2026-12-21 rows 14c2c009, d2226b48 and fd9ca042 were refused by this branch after their queue and
  // request rows were reconciled to the media release, which is a repair that made four rows refuse.
  //
  // The binding is the file's digest now, verified against the bytes the row would publish by
  // verifyApprovedMasterBytes before the publisher reaches a platform. What stays here is the part
  // that is about the record and not about where the file lives: the approval must be complete, and
  // the request must still carry the fields a fingerprint is made of, because a request missing its
  // source or content hash cannot be tied to any render at all.
  const snapshotHash = buildVideoApprovalSnapshotHashForRequest(input.request);
  if (!snapshotHash) {
    return { approved: false, reason: "بصمة المصدر أو المحتوى أو ملف الفيديو غير مكتملة.", missingChecks: [...REQUIRED_VIDEO_APPROVAL_CHECKS], approvalStatus };
  }
  const approved = hasCompleteVideoApprovalRecord(content);
  if (approved) {
    // Which of the two routes the predicate was satisfied by. A placement approval is the only way a
    // record with no approvalStatus can pass, so the route is decidable here rather than guessed later.
    const approvalRoute = approvalStatus !== "approved" && hasPlacementApproval(content) ? "placement" as const : "review" as const;
    return { approved: true, reason: null, missingChecks: [], approvalStatus, approvalRoute };
  }

  // A verdict that refused a film for its length, under a ceiling that has since moved, is decided
  // again rather than inherited (qa-duration-rejudgement.ts). Only the duration condition is decided
  // again, and only when every other required check passed at review time - so this cannot approve a
  // film for any reason except the one number that changed. On 2026-12-22 the layl ceiling moved from
  // 120 to 180 and the story ceiling from 60 to 90; without this, every film those numbers had already
  // refused stays refused forever, because the publisher reads the stored verdict.
  if (approvalStatus === "qa_failed") {
    const automatedQa = record(content.automatedVideoQa);
    const checksMissingBesidesVisuals = missingChecks.filter((key) => key !== "visualsReviewed");
    const rejudgement = rejudgeDurationOnlyQaFailure({
      approvalStatus,
      visualFailures: automatedQa?.visualFailures,
      storedCeilingSeconds: automatedQa?.reviewedCeilingSeconds,
      durationSeconds: record(content.render)?.durationSeconds,
      videoClass: videoDurationClassForStoredVerdict({
        category: input.request.category,
        content,
      }),
    });
    if (checksMissingBesidesVisuals.length === 0 && rejudgement.kind === "rejudged") {
      return {
        approved: true,
        reason: null,
        missingChecks: [],
        approvalStatus: "rejudged_under_current_ceiling",
        approvalRoute: "rejudged_under_current_ceiling",
      };
    }
  }

  let reason: string;
  if (approvalStatus !== "approved") {
    reason = "بانتظار اكتمال فحص الجودة الآلي.";
  } else if (missingChecks.length > 0) {
    reason = "فحوص الجودة الآلية غير مكتملة؛ تم إيقاف النشر الخارجي."
  } else if (typeof content?.approvalReviewerId !== "string" || !content.approvalReviewerId.trim() || typeof content?.approvalReviewedAt !== "string") {
    reason = "سجل فحص الجودة الآلي غير مكتمل؛ تم إيقاف النشر الخارجي."
  } else {
    reason = "لم يجتز الفيديو شروط الاعتماد النهائي للنشر.";
  }
  return { approved: false, reason, missingChecks, approvalStatus };
}

export function inspectVideoQueueItemExternalApproval(input: {
  contentType: string;
  contentId: string | null;
  queuedVideoUrl: string | null;
  request: VideoPublishRequestSnapshot | null;
  parentRequest?: VideoPublishRequestSnapshot | null;
}): VideoPublishApprovalDiagnostics {
  const diagnostics = inspectVideoQueueItemApproval(input);
  if (!diagnostics.approved) return diagnostics;

  const content = record(input.request?.content);
  if (!input.request || !content) return diagnostics;

  const render = record(content.render);
  const hasStoryboardField = Boolean(render && Object.prototype.hasOwnProperty.call(render, "storyboard"));
  const storyboardValue = render?.storyboard;
  const storyboard = record(storyboardValue);
  const referencedAssetKeys = new Set<string>();
  let hasInvalidVisualReference = false;
  const isStudioBinding = content.templateBindingMode === "studio";
  const requiresAssetRightsCheck =
    isStudioBinding ||
    typeof content.templateAssetKey === "string" ||
    hasStoryboardField ||
    Object.prototype.hasOwnProperty.call(content, "visualAssetKeys");

  if (isStudioBinding) {
    const configSnapshot = record(content.templateConfigSnapshot);
    if (
      typeof content.templateId !== "string" || !content.templateId.trim() ||
      typeof content.templateSlug !== "string" || !content.templateSlug.trim() ||
      typeof content.templateVersionId !== "string" || !content.templateVersionId.trim() ||
      !configSnapshot ||
      typeof configSnapshot.assetKey !== "string" ||
      configSnapshot.assetKey !== content.templateAssetKey
    ) {
      hasInvalidVisualReference = true;
    }
  }

  if (requiresAssetRightsCheck && typeof content.audience !== "string") {
    hasInvalidVisualReference = true;
  }
  if (requiresAssetRightsCheck && typeof content.templateAssetKey === "string") {
    if (content.templateAssetKey.trim()) referencedAssetKeys.add(content.templateAssetKey.trim());
    else hasInvalidVisualReference = true;
  } else if (isStudioBinding) {
    hasInvalidVisualReference = true;
  }

  if (Object.prototype.hasOwnProperty.call(content, "visualAssetKeys")) {
    if (!Array.isArray(content.visualAssetKeys) || content.visualAssetKeys.length === 0) {
      hasInvalidVisualReference = true;
    } else {
      for (const value of content.visualAssetKeys) {
        if (typeof value === "string" && value.trim()) referencedAssetKeys.add(value.trim());
        else hasInvalidVisualReference = true;
      }
    }
  }

  if (hasStoryboardField) {
    if (
      !storyboard ||
      storyboard.version !== "zikr-storyboard-v1" ||
      !Array.isArray(storyboard.scenes) ||
      storyboard.scenes.length < 2 ||
      storyboard.scenes.length > 6
    ) {
      hasInvalidVisualReference = true;
    } else {
      for (const value of storyboard.scenes) {
        const scene = record(value);
        if (
          !scene ||
          typeof scene.assetKey !== "string" ||
          !scene.assetKey.trim() ||
          !Number.isInteger(scene.index) ||
          typeof scene.id !== "string" ||
          !scene.id.trim() ||
          typeof scene.startSeconds !== "number" ||
          !Number.isFinite(scene.startSeconds) ||
          scene.startSeconds < 0 ||
          typeof scene.durationSeconds !== "number" ||
          !Number.isFinite(scene.durationSeconds) ||
          scene.durationSeconds <= 0
        ) {
          hasInvalidVisualReference = true;
        } else {
          referencedAssetKeys.add(scene.assetKey.trim());
        }
      }
    }
  }

  if (requiresAssetRightsCheck) {
    const audience = normalizeVideoAudience(content.audience);
    if (!audience || hasInvalidVisualReference || referencedAssetKeys.size === 0) {
      return {
        ...diagnostics,
        approved: false,
        reason: "بيانات النسخة المثبتة أو قائمة الأصول البصرية غير مكتملة؛ تم إيقاف النشر الخارجي لحين استكمالها وإثبات الحقوق الموثقة.",
        missingChecks: ["rightsReviewed"],
      };
    }
    // Original kids fiction episodes are stored under the generic "other"
    // category, so the assets are checked against the topic they are actually
    // registered for instead of the editorial category string.
    const assetTopic = resolveVideoAssetTopic({
      category: input.request.category,
      audience,
      contentType: content.type,
      sourceType: content.sourceType,
      aiMode: content.aiMode,
    });
    for (const assetKey of referencedAssetKeys) {
      const publicSiteDecision = inspectVideoAssetUse({
        assetKey,
        audience,
        destination: "public_site",
        topic: assetTopic,
      });
      const socialDecision = inspectVideoAssetUse({
        assetKey,
        audience,
        destination: "social",
        topic: assetTopic,
      });
      if (!publicSiteDecision.allowed || !socialDecision.allowed) {
        return {
          ...diagnostics,
          approved: false,
          reason: "الأصل البصري " + assetKey + " لم يحصل على مراجعة حقوق موثقة؛ المعاينة الداخلية مسموحة لكن النشر العام والاجتماعي متوقف.",
          missingChecks: ["rightsReviewed"],
        };
      }
    }
  }

  if (normalizeVideoAudience(content.audience) !== "kids") return diagnostics;

  const snapshotHash = buildVideoApprovalSnapshotHashForRequest(input.request);
  if (!snapshotHash) return {
    ...diagnostics,
    approved: false,
    reason: "بصمة مراجعة فيديو الأطفال غير مكتملة؛ تم إيقاف النشر الخارجي.",
    missingChecks: [],
  };
  if (isAutomatedKidsVideoApprovalRecorded(content, snapshotHash)) return diagnostics;

  return {
    ...diagnostics,
    approved: false,
    reason: "فيديو الأطفال لم يجتز اعتماد الجودة الآلي الكامل أو لا تطابق بصمته ملف الفيديو الحالي.",
    missingChecks: [],
  };
}

export function isVideoQueueItemApprovedForPublishing(input: {
  contentType: string;
  contentId: string | null;
  queuedVideoUrl: string | null;
  request: VideoPublishRequestSnapshot | null;
  /** The film a clip was cut from. Ignored for every other content type. */
  parentRequest?: VideoPublishRequestSnapshot | null;
}): boolean {
  return inspectVideoQueueItemExternalApproval(input).approved;
}

/**
 * Merge a re-render's fresh fields over a published catalog row's metadata, and refuse the merge
 * if the row would end up describing two different masters or a stale approval.
 *
 * This exists because the catalog document carries two master fields (`videoUrl` and
 * `generatedVideoUrl`) and an approval fingerprint, and on 2026-12-13 a re-render refreshed one of
 * the three: the catalog said `v1797114907` while the request said `v1797160672`, and the publish
 * then failed its own approval gate with "The catalog automated QA snapshot does not match the
 * current generation request." The video was correct; the row vouching for it was not.
 *
 * The check is inside the merge rather than beside it, so a caller cannot refresh the master and
 * forget the fingerprint without throwing at the render instead of at the publish.
 */
export function mergePublishedCatalogRefresh(input: {
  existingMetadata: Record<string, unknown> | null;
  refreshed: Record<string, unknown>;
}): Record<string, unknown> {
  const merged = { ...(input.existingMetadata ?? {}), ...input.refreshed };
  const videoUrl = typeof merged.videoUrl === "string" ? merged.videoUrl.trim() : "";
  const generatedVideoUrl = typeof merged.generatedVideoUrl === "string" ? merged.generatedVideoUrl.trim() : "";
  if (!videoUrl) throw new Error("Published catalog refresh would leave the row without a master URL.");
  if (generatedVideoUrl !== videoUrl) {
    throw new Error(
      "Published catalog refresh left two masters on one row: videoUrl " + videoUrl +
        " and generatedVideoUrl " + generatedVideoUrl +
        ". Both must name the file this render produced.",
    );
  }
  const snapshotHash = typeof merged.approvalSnapshotHash === "string" ? merged.approvalSnapshotHash.trim() : "";
  const refreshedSnapshotHash =
    typeof input.refreshed.approvalSnapshotHash === "string" ? input.refreshed.approvalSnapshotHash.trim() : "";
  if (!snapshotHash || snapshotHash !== refreshedSnapshotHash) {
    throw new Error(
      "Published catalog refresh would keep a stale approval fingerprint: the row would carry " +
        (snapshotHash || "none") + " while this render produced " + (refreshedSnapshotHash || "none") + ".",
    );
  }
  return merged;
}

/**
 * The four copies of one artifact, checked in one place before a publish pass.
 *
 * The pipeline stores the master and its approval in the generation request, in two fields of the
 * published catalog row, and in the social queue row. Each of the four has been wrong separately
 * on 2026-12-13. A publish reads whichever one its code path happens to select, so the only safe
 * precondition is that all four agree.
 */
/**
 * The media hosts accepted by the existing publishing path. The catalog gate now identifies files by
 * recorded or measured content, not by their URL host or filename.
 */
const APPROVED_MASTER_HOSTS = new Set(["res.cloudinary.com", "github.com"]);

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

type MasterBytes = { sha256: string; bytes: number };

async function hashMasterUrl(url: string, fetchImpl: typeof fetch): Promise<MasterBytes | null> {
  if (!APPROVED_MASTER_HOSTS.has(hostOf(url))) return null;
  try {
    const response = await fetchImpl(url);
    if (!response.ok || !response.body) return null;
    const hash = createHash("sha256");
    const reader = response.body.getReader();
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        hash.update(value);
        bytes += value.byteLength;
      }
    }
    return bytes > 0 ? { sha256: hash.digest("hex"), bytes } : null;
  } catch {
    return null;
  }
}

/**
 * The stem of a master file on an approved media host, with every trailing archive hash tag
 * stripped. The render is `...-eac91d5c8cfc9bb0.mp4` and the archive adds its own on top,
 * `...-eac91d5c8cfc9bb0-427498ee.mp4`, so stripping once would leave the two names different.
 * Returns null for any URL that is not on an approved host or has no usable stem: a name on some
 * other host is not evidence of the same bytes. Kept alongside the content-identity gate below
 * because `sameMasterFile` and the catalog publication policy still match by stem.
 */
export function masterFileIdentity(url: string): string | null {
  if (!APPROVED_MASTER_HOSTS.has(hostOf(url))) return null;
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return null;
  }
  const base = pathname.split("/").filter(Boolean).pop() ?? "";
  if (!base) return null;
  const withoutExtension = base.replace(/\.[A-Za-z0-9]+$/, "");
  let stem = withoutExtension;
  for (;;) {
    const next = stem.replace(/-[0-9a-f]{8,16}$/i, "");
    if (next === stem) break;
    stem = next;
  }
  return stem ? stem.toLowerCase() : null;
}

/**
 * Whether a queue row and a request name the same file, rather than the same string.
 *
 * The media archive moved finished films to the GitHub release on 2026-12-20, so one film is now
 * named twice: the Cloudinary render the request carries, and the archived copy on the release with
 * an archive tag on the name. Comparing the two as strings refused four films whose files were
 * byte-identical, and the refusal read like corruption.
 *
 * Identity is the file's stem on an approved host (masterFileIdentity). When either URL is not on an
 * approved host there is no identity to compare, so the answer falls back to exact string equality:
 * a URL we cannot identify is not evidence of a match.
 */
export function sameMasterFile(queuedVideoUrl: string, requestVideoUrl: string): boolean {
  const queued = typeof queuedVideoUrl === "string" ? queuedVideoUrl.trim() : "";
  const request = typeof requestVideoUrl === "string" ? requestVideoUrl.trim() : "";
  if (!queued || !request) return false;
  if (queued === request) return true;
  const queuedIdentity = masterFileIdentity(queued);
  const requestIdentity = masterFileIdentity(request);
  return queuedIdentity !== null && requestIdentity !== null && queuedIdentity === requestIdentity;
}

/**
 * Confirm that the four row references identify one film. Prefer a digest already recorded on the
 * render or catalog master. For pre-recorded rows, stream and hash each distinct URL once. URL and
 * filename equality are locations/names, not evidence that the files are the same film.
 *
 * One fast path stays from the stem-based gate: when every URL already names the same file on an
 * approved host (the 2026-12-20 archive move, where the copies differ only by host and archive
 * tag), agreement by stem is accepted without downloading each copy. The approval itself is bound
 * to the bytes by digest in verifyApprovedMasterBytes, checked by the caller.
 */
export async function assertPublishRowsAgree(input: {
  queueVideoUrl: string | null;
  requestVideoUrl: string | null;
  catalogVideoUrl: string | null;
  catalogGeneratedVideoUrl: string | null;
  queueSha256?: string | null;
  requestSha256?: string | null;
  catalogSha256?: string | null;
  catalogGeneratedSha256?: string | null;
  queueBytes?: number | null;
  requestBytes?: number | null;
  catalogBytes?: number | null;
  catalogGeneratedBytes?: number | null;
  requestQaStatus?: string | null;
  queueQaStatus?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<void> {
  const refs = [
    { name: "queue", url: input.queueVideoUrl, sha256: input.queueSha256, bytes: input.queueBytes },
    { name: "request", url: input.requestVideoUrl, sha256: input.requestSha256, bytes: input.requestBytes },
    { name: "catalog", url: input.catalogVideoUrl, sha256: input.catalogSha256, bytes: input.catalogBytes },
    { name: "catalogGenerated", url: input.catalogGeneratedVideoUrl, sha256: input.catalogGeneratedSha256, bytes: input.catalogGeneratedBytes },
  ].map((ref) => ({
    ...ref,
    url: typeof ref.url === "string" ? ref.url.trim() : "",
    sha256: typeof ref.sha256 === "string" && /^[a-f0-9]{64}$/i.test(ref.sha256.trim()) ? ref.sha256.trim().toLowerCase() : "",
    bytes: Number.isSafeInteger(ref.bytes) && Number(ref.bytes) > 0 ? Number(ref.bytes) : null,
  }));
  const missing = refs.filter((ref) => !ref.url).map((ref) => ref.name);
  if (missing.length > 0) {
    throw new Error("Refusing to publish: the master URL is missing from " + missing.join(", ") + ".");
  }

  // Fast path (main's stem rule): one file named on two approved hosts after the archive move.
  // Recorded digests, when present, must still not contradict each other on this path.
  const recordedDigests = new Set(refs.map((ref) => ref.sha256).filter(Boolean));
  if (recordedDigests.size <= 1) {
    const identities = refs.map((ref) => masterFileIdentity(ref.url));
    if (identities.every((identity) => identity !== null) && new Set(identities).size === 1) {
      const normalizeQa = (value: string | null | undefined) => (typeof value === "string" ? value.trim() : "");
      const requestQaFast = normalizeQa(input.requestQaStatus).toLowerCase();
      const queueQaFast = normalizeQa(input.queueQaStatus).toLowerCase();
      if (requestQaFast && queueQaFast && requestQaFast !== queueQaFast) {
        throw new Error(
          "Refusing to publish: the QA verdict disagrees — request=" + requestQaFast + " queue=" + queueQaFast +
            ". The queue row is describing an earlier render; refresh it from the request before publishing.",
        );
      }
      return;
    }
  }

  const byUrl = new Map<string, { names: string[]; sha256: string; bytes: number | null }>();
  for (const ref of refs) {
    const previous = byUrl.get(ref.url);
    if (!previous) {
      byUrl.set(ref.url, { names: [ref.name], sha256: ref.sha256, bytes: ref.bytes });
      continue;
    }
    previous.names.push(ref.name);
    if (previous.sha256 && ref.sha256 && previous.sha256 !== ref.sha256) {
      throw new Error("Refusing to publish: different sha recorded for " + previous.names.join(" and ") + ".");
    }
    if (previous.bytes !== null && ref.bytes !== null && previous.bytes !== ref.bytes) {
      throw new Error("Refusing to publish: different size recorded for " + previous.names.join(" and ") + ".");
    }
    if (!previous.sha256) previous.sha256 = ref.sha256;
    if (previous.bytes === null) previous.bytes = ref.bytes;
  }

  const fetchImpl = input.fetchImpl ?? fetch;
  for (const [url, file] of byUrl) {
    if (file.sha256) continue;
    const fetched = await hashMasterUrl(url, fetchImpl);
    if (!fetched) {
      throw new Error("Refusing to publish: could not fetch " + url + " to verify the film identity.");
    }
    if (file.bytes !== null && file.bytes !== fetched.bytes) {
      throw new Error("Refusing to publish: different size for " + file.names.join(" and ") + ".");
    }
    file.sha256 = fetched.sha256;
    file.bytes = fetched.bytes;
  }

  const files = [...byUrl.values()];
  const sizes = new Set(files.map((file) => file.bytes).filter((size): size is number => size !== null));
  if (sizes.size > 1) {
    throw new Error("Refusing to publish: different size recorded or measured across the film sources.");
  }
  const digests = new Set(files.map((file) => file.sha256));
  if (digests.size > 1) {
    throw new Error("Refusing to publish: different sha across the film sources.");
  }
  // The approval fingerprint is checked elsewhere. This comparison settles only whether the queue,
  // generation request and catalog rows point to the same bytes; QA status remains an independent gate.
  const normalize = (value: string | null | undefined) => (typeof value === "string" ? value.trim() : "");
  const requestQa = normalize(input.requestQaStatus).toLowerCase();
  const queueQa = normalize(input.queueQaStatus).toLowerCase();
  if (requestQa && queueQa && requestQa !== queueQa) {
    throw new Error(
      "Refusing to publish: the QA verdict disagrees — request=" + requestQa + " queue=" + queueQa +
        ". The queue row is describing an earlier render; refresh it from the request before publishing.",
    );
  }
}
