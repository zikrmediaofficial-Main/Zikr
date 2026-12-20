/**
 * An approval is a film that can be published, not a word on a row.
 *
 * On 2026-12-20 a fully approved film sat invisible for three days. The row said
 * `approvalStatus: "approved"` and every screen agreed, because the render wrote the approval
 * and then called the social enqueue as a separate step; when that step did not land, the only
 * trace was `content.socialQueueEnqueueStatus: "pending"`, and nothing anywhere treated a
 * pending enqueue as an unfinished approval. The film was approved and unreachable.
 *
 * So the approval and the queue row are written as one thing. Before the queue row exists the
 * row carries `awaiting_publication_queue`, never `approved`; once the row exists the approval
 * is written with the queue's own outcome beside it. If the queue row cannot be written, the
 * film stays visibly unapproved and says why, which is a state a person can find and fix -
 * unlike an approved film with no way out.
 *
 * Two kinds of `not_required` are legitimate and keep the approval: a QA-only row, a test row,
 * or a channel whose external publishing is switched off by configuration is not a film that
 * was meant to be queued. A film with no platform target at all is the opposite - it was meant
 * to publish and cannot - so that one holds the approval, which is the exact case that produced
 * the invisible film.
 */

/** The status a decided film carries while its queue row does not exist yet. */
export const APPROVAL_AWAITING_PUBLICATION_QUEUE = "awaiting_publication_queue";

/**
 * What the queue attempt produced.
 *
 * `approvalMayStand` is the queue's own answer to "may this film be called approved without a
 * queue row": true only when the film was never meant to be queued.
 */
export type SocialQueueOutcome =
  | { status: "queued" }
  | { status: "not_required"; reason: string; approvalMayStand: boolean }
  | { status: "failed"; reason: string };

/**
 * The content a decided film may carry before its queue row exists: everything the decision
 * measured, with the status itself held back. `qualityReview`, the automated QA record and the
 * auto-approval gates stay, so the evidence is durable even if the enqueue never lands.
 */
export function holdApprovalForQueue(
  content: Record<string, unknown>,
  at: string
): Record<string, unknown> {
  if (content.approvalStatus !== "approved") return content;
  return {
    ...content,
    approvalStatus: APPROVAL_AWAITING_PUBLICATION_QUEUE,
    publicationQueue: {
      status: "pending",
      reason:
        "the approval is written with the queue row it needs, and that row does not exist yet",
      at,
    },
  };
}

/**
 * The content after the queue attempt.
 *
 * A queued film keeps its approval and records the queue's outcome beside it. A film that was
 * never meant to be queued keeps its approval and records why. Anything else loses the approval
 * and keeps the reason, because an approval that cannot be published is not an approval.
 */
export function settleApprovalAfterQueue(
  content: Record<string, unknown>,
  outcome: SocialQueueOutcome,
  at: string
): Record<string, unknown> {
  const decided =
    content.approvalStatus === "approved" ||
    content.approvalStatus === APPROVAL_AWAITING_PUBLICATION_QUEUE;
  if (!decided) return content;
  if (outcome.status === "queued") {
    return {
      ...content,
      approvalStatus: "approved",
      publicationQueue: { status: "queued", at },
    };
  }
  if (outcome.status === "not_required" && outcome.approvalMayStand) {
    return {
      ...content,
      approvalStatus: "approved",
      publicationQueue: { status: "not_required", reason: outcome.reason, at },
    };
  }
  return {
    ...content,
    approvalStatus: APPROVAL_AWAITING_PUBLICATION_QUEUE,
    publicationQueue: {
      status: outcome.status === "failed" ? "failed" : "not_queued",
      reason: outcome.reason,
      at,
    },
  };
}
