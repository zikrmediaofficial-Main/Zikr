/**
 * Whose approval a row carries, and whether an automated pass may replace it.
 *
 * A person approving a film outranks a QA pass. On 2026-12-20 the auto-approval refusal path wrote
 * `qa_failed` over two rows that already read `approved`, and the approval disappeared from the row it
 * was recorded on. The pass had measured real defects - a film naming no recitation source, a first line
 * over the ceiling - but a defect is a finding, and a finding is appended. Revoking an approval is not
 * the pass's to do.
 *
 * The authorships are not the same thing, and the difference decides what a pass may write:
 *  - `owner`: the row records an owner override, or an approval reviewed by a named person.
 *  - `factory`: the approval this same predicate wrote. It may take back its own, because a later
 *    measurement disagreeing with an earlier one is the same author changing its mind.
 *  - `unattributed`: `approved` with nobody named. The owner batch of 12 December has this shape. It is
 *    kept rather than revoked: a pass that cannot tell who approved a film is in no position to decide the
 *    approval was wrong.
 *  - `none`: no approval to preserve, so the pass decides as it always has.
 */
export const FACTORY_APPROVER_ID = "system:zikr-video-factory";

export type ApprovalAuthorship = "owner" | "factory" | "unattributed" | "none";

function contentRecord(content: unknown): Record<string, unknown> | null {
  return content && typeof content === "object" && !Array.isArray(content)
    ? (content as Record<string, unknown>)
    : null;
}

/** Who approved this row, as far as the row itself says. */
export function approvalAuthorship(content: unknown): ApprovalAuthorship {
  const record = contentRecord(content);
  if (!record) return "none";
  const override = contentRecord(record.ownerApprovalOverride);
  if (override && override.approved === true) return "owner";
  if (record.approvalStatus !== "approved") return "none";
  const reviewer = typeof record.approvalReviewerId === "string" ? record.approvalReviewerId.trim() : "";
  if (!reviewer) return "unattributed";
  return reviewer === FACTORY_APPROVER_ID ? "factory" : "owner";
}

/**
 * Whether an automated pass may write its own approval verdict over the row's current one.
 *
 * False for an owner approval and for an approval nobody is named on; true when the row is undecided or
 * when the approval is the factory's own.
 */
export function automatedPassMayReplaceApproval(content: unknown): boolean {
  const authorship = approvalAuthorship(content);
  return authorship === "none" || authorship === "factory";
}

/**
 * The note an automated pass leaves instead of a new status.
 *
 * It carries what the pass measured and which gate refused, so the finding is on the row beside the
 * approval rather than in place of it.
 */
export function preservedApprovalNote(input: {
  authorship: Exclude<ApprovalAuthorship, "none">;
  gate: string;
  reason: string;
  at: string;
  measured?: readonly unknown[];
}): Record<string, unknown> {
  return {
    authorship: input.authorship,
    gate: input.gate,
    reason: input.reason,
    at: input.at,
    note:
      "An automated pass refused this film and the approval it carried stands: an approval the pass did not write is not the pass's to revoke.",
    ...(input.measured ? { gates: input.measured } : {}),
  };
}
