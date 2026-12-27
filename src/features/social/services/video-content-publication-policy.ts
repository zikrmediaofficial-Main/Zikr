import type { VideoPublishRequestSnapshot } from "@/features/videos/services/video-publish-approval";

const REQUIRED_VIDEO_APPROVAL_CHECKS = ["sourceVerified", "audioReviewed", "visualsReviewed", "captionsReviewed", "rightsReviewed"] as const;

export const VIDEO_CONTENT_PUBLICATION_POLICY_VERSION = "2026-12-27-no-content-gates-v1";
export const VIDEO_CONTENT_PUBLICATION_ACTOR = "system:zikr-video-factory";

type QueueItemForPolicy = {
  id: string;
  content_type: string;
  content_id: string | null;
  video_url: string | null;
  metadata: Record<string, unknown> | null;
};

function objectRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function booleanValue(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").slice(0, 24)
    : [];
}

/**
 * Publication authorization is now separate from content QA. Keep the QA facts intact and attach
 * them as warnings to the queue row; never turn a failed or unavailable check into an approval.
 */
export function buildVideoContentPublicationRecord(input: {
  item: QueueItemForPolicy;
  request: VideoPublishRequestSnapshot | null;
  decidedAt?: string;
  observedMasterSha256?: string | null;
  observedMasterBytes?: number | null;
}): Record<string, unknown> {
  const decidedAt = input.decidedAt ?? new Date().toISOString();
  const requestContent = objectRecord(input.request?.content);
  const qa = objectRecord(requestContent?.automatedVideoQa) ?? objectRecord(input.item.metadata?.automatedVideoQa);
  const qaChecks = objectRecord(qa?.checks);
  const qualityReview = objectRecord(requestContent?.qualityReview) ?? objectRecord(input.item.metadata?.qualityReview);
  const mediaStorage = objectRecord(requestContent?.mediaStorage);
  const warnings: Array<Record<string, unknown>> = [];

  if (!input.request) {
    warnings.push({ gate: "generation_request", result: "unavailable" });
  } else if (input.request.status !== "completed") {
    warnings.push({ gate: "generation_request", result: "not_completed" });
  }
  if (!input.item.video_url?.trim()) {
    warnings.push({ gate: "media", result: "missing_queue_url" });
  }
  if (input.request?.video_url && input.item.video_url && input.request.video_url.trim() !== input.item.video_url.trim()) {
    warnings.push({ gate: "master_identity", result: "queue_request_url_mismatch" });
  }
  if (qa && qa.status !== "passed") {
    warnings.push({
      gate: "automated_video_qa",
      result: typeof qa.status === "string" ? qa.status : "not_passed",
      missingChecks: stringList(qa.missingChecks),
      visualFailures: stringList(qa.visualFailures),
    });
  } else if (!qa) {
    warnings.push({ gate: "automated_video_qa", result: "not_recorded" });
  }

  const checks = REQUIRED_VIDEO_APPROVAL_CHECKS.map((check) => {
    const quality = booleanValue(qualityReview?.[check]);
    const automated = booleanValue(qaChecks?.[check]);
    const result = quality === true || automated === true
      ? "attested_pass"
      : quality === false || automated === false
        ? "attested_fail"
        : "unattested";
    if (result !== "attested_pass") warnings.push({ gate: check, result });
    return { check, qualityReview: quality, automatedVideoQa: automated, result };
  });

  const expectedMasterSha256 = stringValue(mediaStorage?.sha256);
  const observedMasterSha256 = stringValue(input.observedMasterSha256);
  if (!expectedMasterSha256) warnings.push({ gate: "master_sha256", result: "not_recorded_at_render" });
  if (expectedMasterSha256 && observedMasterSha256 && expectedMasterSha256 !== observedMasterSha256) {
    warnings.push({ gate: "master_sha256", result: "render_record_mismatch" });
  }

  return {
    policyVersion: VIDEO_CONTENT_PUBLICATION_POLICY_VERSION,
    decision: "publish_without_content_gate",
    decidedBy: VIDEO_CONTENT_PUBLICATION_ACTOR,
    decidedAt,
    requestId: input.item.content_id,
    contentType: input.item.content_type,
    queueMasterUrl: input.item.video_url,
    requestMasterUrl: input.request?.video_url ?? null,
    requestUrlMatchesQueue: Boolean(
      input.request?.video_url && input.item.video_url &&
      input.request.video_url.trim() === input.item.video_url.trim(),
    ),
    metadataSnapshotHash: null,
    recordedMasterSha256: expectedMasterSha256,
    observedMasterSha256,
    observedMasterBytes: Number.isSafeInteger(input.observedMasterBytes) ? input.observedMasterBytes : null,
    qa: {
      status: stringValue(qa?.status),
      engine: stringValue(qa?.engine),
      engineVersion: stringValue(qa?.engineVersion),
      reviewedAt: stringValue(qa?.reviewedAt),
      missingChecks: stringList(qa?.missingChecks),
      checks,
    },
    qualityReview: {
      mode: stringValue(qualityReview?.mode),
      reviewerId: stringValue(qualityReview?.reviewerId),
      reviewedAt: stringValue(qualityReview?.reviewedAt),
    },
    manualEpisodeApprovalPresent: input.item.metadata?.manualEpisodeApproval !== undefined,
    warnings,
  };
}
