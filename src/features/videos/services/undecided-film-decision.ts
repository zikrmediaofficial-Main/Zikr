/**
 * What to do with a finished film whose approval nobody wrote.
 *
 * The owner's instruction is that nothing waits for him, and two states on a request are still a
 * waiting room: `awaiting_human_review` and `awaiting_automated_review`. The create route writes the
 * second, the ليل programme's own request body and an admin retry write the first, and the only thing
 * that ever leaves them is the render path in template-video-automation.ts, which decides the rows it
 * renders. A film that was placed rather than rendered, or one whose render ran while the switch was
 * off, is never decided by anything: the publisher refuses it, the admin screen lists it as waiting
 * for a person, and a slot passes.
 *
 * This module is that decision for one row. It is pure - the facts are the ones already recorded on
 * the request, and it writes nothing - so the same function can be read, tested against an artefact,
 * and run by a job without a database in the test. scripts/jobs/decide-undecided-films.ts does the
 * effects: one compare-and-set write per row, and the sentence a person reads afterwards.
 *
 * It decides only rows that are undecided. An `approved` or `qa_failed` row is left exactly as it is,
 * because re-deciding a decided film is how a published one gets replaced by accident, and a verdict
 * that was refused under a ceiling that has since moved is a different question with its own rule
 * (qa-duration-rejudgement.ts).
 */
import {
  autoApprovalContentPatch,
  decideFromRender,
  factsFromRenderContent,
  isUndecidedApprovalStatus,
} from "./video-auto-approval-wiring";
import type { AutoApprovalGate } from "./video-auto-approval";

/** The columns the decision reads. Anything else on the row is not its business. */
export type UndecidedFilmRow = {
  id: string;
  status: string;
  category: string | null;
  title: string | null;
  description: string | null;
  video_url: string | null;
  template_version: string | null;
  content: Record<string, unknown> | null;
  /** The row version the decision was made against; the write compares-and-sets on it. */
  updated_at?: string | null;
};

export type UndecidedFilmVerdict =
  | { kind: "skip"; reason: string }
  | {
      kind: "decided";
      approved: boolean;
      /** The fields to merge into content, exactly as the render path writes them. */
      write: Record<string, unknown>;
      /** What a person reads: which gates passed, or which gate refused and what it measured. */
      sentence: string;
      gates: readonly AutoApprovalGate[];
    };

function gateSummary(gates: readonly AutoApprovalGate[]): string {
  return gates.map((gate) => `${gate.id}: ${gate.measured}`).join("; ");
}

/**
 * The decision for one undecided film, at `at`.
 *
 * The render's wall clock is passed as 0 on purpose: `factsFromRenderContent` takes it only so a
 * caller can report it, and the film's length comes from the QA snapshot's own reported duration.
 * Handing it a real wall clock is what once measured a 35.3s film as 113.8s.
 */
export function decideUndecidedFilm(row: UndecidedFilmRow, at: string): UndecidedFilmVerdict {
  if (row.status !== "completed") {
    return { kind: "skip", reason: `the request is ${row.status}, not a finished film` };
  }
  if (!row.video_url || !row.video_url.trim()) {
    return { kind: "skip", reason: "the request carries no video file" };
  }
  const content = row.content;
  if (!content || typeof content !== "object" || Array.isArray(content)) {
    return { kind: "skip", reason: "the request carries no content record to decide from" };
  }
  const approvalStatus = typeof content.approvalStatus === "string" ? content.approvalStatus : null;
  if (!isUndecidedApprovalStatus(approvalStatus)) {
    return {
      kind: "skip",
      reason: `the approval is already decided (approvalStatus: ${approvalStatus ?? "absent"}); this sweep decides nothing it did not leave undecided`,
    };
  }
  const decision = decideFromRender(
    factsFromRenderContent({
      title: row.title ?? "",
      description: row.description ?? "",
      content,
      renderDurationMs: 0,
      templateVersion: row.template_version ?? null,
      category: row.category ?? null,
    }),
  );
  const write = autoApprovalContentPatch(decision, at);
  if (decision.approved) {
    return {
      kind: "decided",
      approved: true,
      write,
      sentence: `approved by the gates: ${gateSummary(decision.record.gates)}`,
      gates: decision.record.gates,
    };
  }
  return {
    kind: "decided",
    approved: false,
    write,
    sentence: `refused by the ${decision.gate} gate: ${decision.reason}${decision.permanent ? " (permanent: no re-render changes this measurement)" : ""}`,
    gates: decision.record.gates,
  };
}

/**
 * Whether a decided-and-approved film still needs a queue row.
 *
 * A rendered film is queued by the render path, so most approved rows already have one. A placed film
 * is not, and approving it without saying so would leave it approved and unreachable - the state that
 * kept a film invisible for three days on 2026-12-20 (approval-publication.ts). The sweep reports
 * these rather than writing a row itself: the row has an owner already (enqueue-approved-video.ts),
 * and two writers of the same row is the defect this repository keeps finding.
 */
export function needsQueueRow(input: {
  approved: boolean;
  queueRows: readonly { status: string | null }[];
}): boolean {
  if (!input.approved) return false;
  return input.queueRows.length === 0;
}
