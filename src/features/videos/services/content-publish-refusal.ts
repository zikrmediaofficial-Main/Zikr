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
 * Two of these refusals are not verdicts on the content and must not end a row:
 *
 *  - `approval_pending` - the film is finished and nothing has approved it yet. On 2026-12-31 five
 *    finished films were refused by this gate and written `failed`, which is a terminal state the
 *    publisher never looks at again, so the approval arriving an hour later could not publish them.
 *    A review that arrives after the slot must not be able to fail the film: the row waits, and the
 *    next tick asks again.
 *  - `claim_lost` and `commit_unconfirmed` - the worker lost its lease or the database did not return
 *    the version it wrote. Neither says anything about the content.
 *
 * `publishFailureOutcome` is the one place that decides which of the two a failure is, so the
 * publisher and any repair job cannot disagree about it.
 */

export type ContentPublishRefusalCode =
  | "media_asset"
  | "draft_changed"
  | "unsupported_table"
  | "claim_lost"
  | "commit_unconfirmed"
  /** The film is finished and nothing has approved it yet. Not a verdict on the film. */
  | "approval_pending"
  /** A generated article is waiting for its complete English translation. */
  | "translation_pending";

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

/** What a refusal means for the queue row that carried it. */
export type PublishFailureOutcome = {
  /** `defer` puts the row back in the queue; `terminal` writes `failed` and stops. */
  action: "defer" | "terminal";
  /** The family, or `unknown` for a throw that carried no refusal. */
  code: ContentPublishRefusalCode | "unknown";
  /** Minutes before the next attempt. Ignored when the action is terminal. */
  delayMinutes: number;
};

/**
 * Whether a refusal ends the row or waits.
 *
 * The rule is not "the publisher could not publish it" - that is true of both. It is whether a later
 * tick could plausibly publish it without anyone doing anything: an approval that has not been written
 * yet can be, and a lease that was lost can be re-taken. A draft that is no longer a draft, content
 * that is not ours, or a table the publisher may not touch cannot, and those keep the sentence and stop.
 *
 * Fifteen minutes for an approval is deliberately longer than the publisher's own tick: the gate is
 * waiting for another writer (the render, the sweep, a person on the admin screen), and re-asking every
 * five minutes about a film nobody has approved yet is a log full of the same sentence.
 */
export function publishFailureOutcome(error: unknown): PublishFailureOutcome {
  if (error instanceof ContentPublishRefusal) {
    if (error.code === "approval_pending") return { action: "defer", code: error.code, delayMinutes: 15 };
    if (error.code === "translation_pending") return { action: "defer", code: error.code, delayMinutes: 60 };
    if (error.retryable) return { action: "defer", code: error.code, delayMinutes: 5 };
    return { action: "terminal", code: error.code, delayMinutes: 0 };
  }
  // A throw that carried no refusal is not evidence about the content. It keeps today's behaviour -
  // the row stops with the sentence - until it is classified, because guessing "transient" about an
  // unknown error is how a row loops for ever on a defect.
  return { action: "terminal", code: "unknown", delayMinutes: 0 };
}

/**
 * Whether the missing approval is the only thing wrong with this film.
 *
 * The publisher needs this answer to tell "not yet" from "no". A film refused for its audience, its
 * kids check, its media host or its playable URL has a defect, and failing it is right; a film refused
 * only because nothing has approved it yet is waiting for another writer, and failing it is how the
 * approval that arrives an hour later finds nothing to publish.
 *
 * It reads the sentences `videoEligibilityFailures` writes, and it is here rather than inline so the
 * rule can be tested against those sentences instead of against a database.
 */
export function approvalIsTheOnlyFailure(input: {
  failures: readonly string[];
  approved: boolean;
}): boolean {
  if (input.approved) return false;
  if (input.failures.length === 0) return false;
  return input.failures.every((failure) => failure.startsWith("approval: "));
}
