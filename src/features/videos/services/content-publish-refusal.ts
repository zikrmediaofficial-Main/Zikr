/**
 * Naming a content publish refusal, and saying what was false.
 *
 * The queue row used to carry one generic sentence for six different gates. Twice on 2026-12-31 a
 * failed row could not say which gate refused it, and the answer had to be reconstructed from the
 * source: the media-asset sentence covers an unpublished draft, media that is not ours, media that
 * will not play, an unknown audience, a missing approval record and failed kids QA alike.
 *
 * code names the family, retryable says whether a later tick could plausibly clear it, and
 * diagnostics names the predicates that were false in their own words - including the approval
 * gate's own reason, which the publisher was discarding.
 *
 * There is NO retry loop yet, deliberately: a bounded retry needs an attempts counter on the row, a
 * counter needs a column, and a column needs a migration this repository cannot apply while the
 * management endpoint refuses it (20270107150000 has sat unapplied since 2026-12-31 for that
 * reason). When that route works the migration adds attempts and last_attempt_at, and the loop goes
 * in behind a flag. Until then `retryable` is recorded on the row and nothing acts on it.
 */

export type ContentPublishRefusalCode =
  | "media_asset"
  | "draft_changed"
  | "unsupported_table"
  | "claim_lost"
  | "commit_unconfirmed";

export class ContentPublishRefusal extends Error {
  readonly code: ContentPublishRefusalCode;
  readonly retryable: boolean;
  readonly diagnostics: string | null;

  constructor(
    code: ContentPublishRefusalCode,
    message: string,
    options: { retryable?: boolean; diagnostics?: string | null } = {},
  ) {
    super(message);
    this.name = "ContentPublishRefusal";
    this.code = code;
    this.retryable = options.retryable === true;
    this.diagnostics = options.diagnostics ?? null;
  }
}

/** What the queue row carries as error_message: the family, the reason, and what was false. */
export function failureMessageFor(error: unknown): string {
  if (error instanceof ContentPublishRefusal) {
    const parts = [error.code, error.message];
    if (error.diagnostics) parts.push(error.diagnostics);
    if (error.retryable) parts.push("retryable");
    return parts.join(" · ").slice(0, 500);
  }
  return (error instanceof Error ? error.message : String(error ?? "unknown")).slice(0, 500);
}

/**
 * Which predicates of the video eligibility gate were false, in their own words.
 *
 * Pure, so the sentence a row carries is tested without a database. This is the line that has cost
 * the most to reconstruct twice in one day.
 */
export function videoEligibilityFailures(input: {
  row: { published: boolean | null; updated_at: string | null } | null;
  approvedOwnedMedia: boolean;
  mediaHost: string;
  hasPlayableMedia: boolean;
  audience: unknown;
  approval: { approved: boolean; reason: string | null; missingChecks: readonly string[]; approvalStatus: string | null };
  kidsQaPassed: boolean;
  kidsVideoQaStatus: unknown;
  automatedQaStatus: unknown;
}): string[] {
  const failures: string[] = [];
  if (!input.row) {
    failures.push("no videos row");
  } else {
    if (input.row.published !== false) failures.push("videos.published is " + String(input.row.published) + ", not false");
    if (!input.row.updated_at) failures.push("videos.updated_at is missing");
  }
  if (!input.approvedOwnedMedia) {
    failures.push("media is not approved ZIKR-owned (host: " + (input.mediaHost || "none") + ")");
  }
  if (!input.hasPlayableMedia) failures.push("no playable media URL resolves from youtube_id or metadata");
  if (!(input.audience === "general" || input.audience === "kids")) {
    failures.push("metadata.audience is " + String(input.audience));
  }
  if (!input.approval.approved) {
    failures.push(
      "approval: " + (input.approval.reason ?? "refused without a reason") +
        " · missing checks: " + (input.approval.missingChecks.length > 0 ? input.approval.missingChecks.join(", ") : "none") +
        " · approvalStatus: " + String(input.approval.approvalStatus ?? "absent"),
    );
  }
  if (!input.kidsQaPassed) {
    failures.push(
      "kids QA: metadata.kidsVideoQaStatus=" + String(input.kidsVideoQaStatus) +
        ", automatedVideoQa.status=" + String(input.automatedQaStatus),
    );
  }
  return failures;
}
