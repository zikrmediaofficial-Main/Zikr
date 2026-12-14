import { createHash } from "node:crypto";

/**
 * A handmade film has no factory QA record, so it enters the queue through an
 * explicit per-episode approval instead. The record is written by whoever
 * approved that episode and names the file by hash; the claim path re-reads the
 * media and refuses the row when the bytes no longer match the approval.
 */
export const MANUAL_EPISODE_APPROVAL_KEY = "manualEpisodeApproval";

export type ManualEpisodeApproval = {
  approver: string;
  approvedAt: string;
  fileSha256: string;
  durationSeconds: number;
  title: Record<string, string>;
  description: Record<string, string>;
  privacyStatus: "public" | "unlisted" | "private" | null;
  /**
   * YouTube asks two questions that a factory render answers in its generation request and a
   * handmade film has nowhere to answer: who is this made for, and does it contain synthetic
   * media. The approver answers both here, because a film with no request row would otherwise
   * have them inferred from an absent provider and a queue default.
   */
  platformAudience: "general" | "kids";
  containsSyntheticMedia: boolean;
};

export type ManualEpisodeApprovalResult =
  | { ok: true; approval: ManualEpisodeApproval }
  | { ok: false; reason: string };

const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const MIN_DURATION_SECONDS = 1;
const MAX_DURATION_SECONDS = 60 * 60;
const MIN_APPROVER_LENGTH = 3;
const MAX_FUTURE_SKEW_MS = 5 * 60_000;

function readNonEmptyString(value: unknown, max = 200): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > max) return null;
  return trimmed;
}

function readPerPlatformText(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return null;
  const out: Record<string, string> = {};
  for (const [platform, text] of entries) {
    const clean = readNonEmptyString(text, 5000);
    if (!clean) return null;
    out[platform] = clean;
  }
  return out;
}

export function readManualEpisodeApproval(metadata: Record<string, unknown> | null): ManualEpisodeApprovalResult {
  const raw = metadata?.[MANUAL_EPISODE_APPROVAL_KEY];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, reason: "no_manual_approval_record" };
  }
  const record = raw as Record<string, unknown>;
  const approver = readNonEmptyString(record.approver, 120);
  if (!approver || approver.length < MIN_APPROVER_LENGTH) return { ok: false, reason: "approver_missing" };
  if (/^(auto|system|default|any|all|\*)$/i.test(approver)) return { ok: false, reason: "approver_must_be_a_person" };

  const approvedAt = readNonEmptyString(record.approvedAt, 40);
  if (!approvedAt || !Number.isFinite(Date.parse(approvedAt))) return { ok: false, reason: "approved_at_invalid" };
  if (Date.parse(approvedAt) > Date.now() + MAX_FUTURE_SKEW_MS) return { ok: false, reason: "approved_at_in_the_future" };

  const fileSha256 = typeof record.fileSha256 === "string" ? record.fileSha256.trim().toLowerCase() : "";
  if (!SHA256_PATTERN.test(fileSha256)) return { ok: false, reason: "file_sha256_invalid" };

  const durationSeconds = Number(record.durationSeconds);
  if (!Number.isFinite(durationSeconds) || durationSeconds < MIN_DURATION_SECONDS || durationSeconds > MAX_DURATION_SECONDS) {
    return { ok: false, reason: "duration_invalid" };
  }

  const title = readPerPlatformText(record.title);
  if (!title) return { ok: false, reason: "title_per_platform_missing" };
  const description = readPerPlatformText(record.description);
  if (!description) return { ok: false, reason: "description_per_platform_missing" };

  const requestedPrivacy = typeof record.privacyStatus === "string" ? record.privacyStatus.trim().toLowerCase() : "";
  const privacyStatus = requestedPrivacy === "public" || requestedPrivacy === "unlisted" || requestedPrivacy === "private"
    ? (requestedPrivacy as "public" | "unlisted" | "private")
    : null;
  if (requestedPrivacy && !privacyStatus) return { ok: false, reason: "privacy_status_invalid" };

  const requestedAudience = typeof record.platformAudience === "string" ? record.platformAudience.trim().toLowerCase() : "";
  if (requestedAudience !== "general" && requestedAudience !== "kids") {
    return { ok: false, reason: "platform_audience_missing" };
  }
  const containsSyntheticMedia = record.containsSyntheticMedia;
  if (typeof containsSyntheticMedia !== "boolean") {
    return { ok: false, reason: "synthetic_media_declaration_missing" };
  }

  return {
    ok: true,
    approval: {
      approver,
      approvedAt,
      fileSha256,
      durationSeconds: Math.round(durationSeconds),
      title,
      description,
      privacyStatus,
      platformAudience: requestedAudience,
      containsSyntheticMedia,
    },
  };
}

export async function hashMediaUrl(url: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const response = await fetchImpl(url, { method: "GET" });
  if (!response.ok || !response.body) throw new Error(`media fetch failed with ${response.status}`);
  const hash = createHash("sha256");
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) hash.update(value);
  }
  return hash.digest("hex");
}

export type ManualApprovalVerification =
  | { ok: true; approval: ManualEpisodeApproval }
  | { ok: false; reason: string };

/**
 * The approval only counts while the media it names is the media in the row.
 */
export async function verifyManualEpisodeApproval(
  metadata: Record<string, unknown> | null,
  videoUrl: string | null,
  fetchImpl: typeof fetch = fetch,
): Promise<ManualApprovalVerification> {
  const parsed = readManualEpisodeApproval(metadata);
  if (!parsed.ok) return parsed;
  if (!videoUrl) return { ok: false, reason: "manual_approval_row_has_no_media_url" };
  let actual: string;
  try {
    actual = await hashMediaUrl(videoUrl, fetchImpl);
  } catch (error) {
    return { ok: false, reason: "manual_approval_media_unreadable:" + (error instanceof Error ? error.message : "unknown") };
  }
  if (actual !== parsed.approval.fileSha256) {
    return { ok: false, reason: "manual_approval_hash_mismatch" };
  }
  return { ok: true, approval: parsed.approval };
}
