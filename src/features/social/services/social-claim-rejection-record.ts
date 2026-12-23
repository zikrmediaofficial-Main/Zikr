import { buildVideoApprovalHoldMetadata } from "@/features/videos/services/video-publish-approval";
import { buildVideoSocialQueueUpdateFilter } from "@/features/social/services/social-queue-selection";
import { buildNextRowVersionUpdatedAt } from "@/lib/supabase/row-version";
import {
  rejudgeDurationOnlyQaFailure,
  videoDurationClassForStoredVerdict,
  type DurationRejudgement,
} from "@/features/videos/services/qa-duration-rejudgement";

/**
 * What a row says about itself after the claim passed it over.
 *
 * The distinction this file exists to make is between a row that is quiet and a row that is loud:
 *
 * - held: the film's review passed and nobody has approved it yet. A decision can arrive, so a past-due
 *   row in this state is named and counted, and the pass does not fail on it.
 * - blocked: the row cannot publish until something is fixed - its own review refused it (a QA failure,
 *   a duration ceiling), its source media is gone, or its review state cannot be read. A past-due row in
 *   this state still fails the pass, naming the defect, because a queue stopped by a defect is an alarm
 *   and a queue waiting on a person is not.
 *
 * On 2026-12-22 row 346b9e99 was passed over for video_not_approved, and its own review had already
 * refused it: approvalStatus qa_failed, visualFailures [durationWithinReviewedCeiling], a block reason
 * saying the film is 90.51 seconds against a 60-second ceiling. Writing that row down as "held for
 * approval" would have turned the pass green over a defect that no approval can clear - the inverse of
 * every guard fixed tonight, a guard that passes on the wrong thing.
 *
 * The approval vocabulary here is the one `src/features/admin/video-detail/approval-state.ts` already
 * uses (reviewed, waiting, refused, not_recorded, unknown).
 *
 * READ FROM THE REQUEST, NOT FROM THE ROW'S COPY. Until 2026-12-23 this classifier read the queue row's
 * metadata, because the drain holds the row and not the generation request. That made two readers of one
 * film: the publish gate read the request and found `approvalStatus: qa_failed`, while the row carried no
 * approvalStatus at all, so this file said `not_recorded` and called the row blocked. Both were right
 * about their own input and the row was stuck. The drain already knows the row's `content_id`, so it can
 * read the same record the gate reads; when it cannot, the row's own copy is still used and the reason is
 * recorded on the row rather than silently substituting one source for the other.
 */
export type SocialClaimRejectionState = "held" | "blocked" | "clearable";

export type RowApprovalState = "reviewed" | "waiting" | "refused" | "not_recorded" | "unknown";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * Whether the file on this row is waiting on a person, or is refused by something that has to change first.
 *
 * Only "waiting" is quiet. A row that says it was reviewed and approved is not waiting for anything, so
 * a rejection on it is a disagreement between two rules and belongs in the loud set. A row with no
 * review record cannot show that a decision can arrive, so it is loud too: the pass must not go quiet on
 * a state nobody can name.
 */
/**
 * The duration re-judgement, decided with the same function and the same inputs the publish gate uses.
 *
 * The gate reads a stored verdict, re-judges it when the class's ceiling has moved, and publishes the
 * film under `rejudged_under_current_ceiling`. A classifier that read only the stored `qa_failed` would
 * call that row blocked while the gate approves it, and the two would disagree about the same row -
 * which is the confusion this week has been about. So this is not a second rule: it is the gate's own
 * predicate, called on the row's copy of the facts.
 *
 * The facts live on the generation request in the gate and on the queue row here, so the key paths are
 * read tolerantly: the nested `automatedVideoQa` and `render` objects when the row carries them, and the
 * flattened fields when it carries a copy. A row that does not carry a readable duration is not
 * re-judged, which leaves it blocked and loud - the honest failure, not a quiet one.
 */
/**
 * The record the approval facts are read from: the generation request's content when the caller has it,
 * which is the same record the publish gate reads, and the queue row's metadata only when it does not.
 */
export function approvalFacts(metadata: unknown, requestContent?: unknown): Record<string, unknown> | null {
  return asRecord(requestContent) ?? asRecord(metadata);
}

export function rejudgeStoredDurationVerdict(metadata: unknown, requestContent?: unknown): DurationRejudgement | null {
  const meta = approvalFacts(metadata, requestContent);
  if (!meta) return null;
  const automatedQa = asRecord(meta.automatedVideoQa) ?? meta;
  const render = asRecord(meta.render) ?? asRecord(meta.renderEnvelope) ?? {};
  return rejudgeDurationOnlyQaFailure({
    approvalStatus: meta.approvalStatus,
    visualFailures: automatedQa.visualFailures,
    storedCeilingSeconds: automatedQa.reviewedCeilingSeconds,
    durationSeconds: render.durationSeconds ?? meta.durationSeconds,
    videoClass: videoDurationClassForStoredVerdict({
      category: typeof meta.category === "string" ? meta.category : null,
      content: meta,
      verifiedHadyEditorial: meta.verifiedHadyEditorial === true,
    }),
  });
}

export function classifyVideoApprovalOnRow(metadata: unknown, requestContent?: unknown): {
  state: RowApprovalState;
  defect: string | null;
  rejudgement: DurationRejudgement | null;
} {
  const meta = approvalFacts(metadata, requestContent);
  if (!meta) return { state: "unknown", defect: null, rejudgement: null };
  const rejudgement = rejudgeStoredDurationVerdict(metadata, requestContent);
  const approvalStatus = typeof meta.approvalStatus === "string" ? meta.approvalStatus.trim() : "";
  const defectParts: string[] = [];
  if (typeof meta.blockReason === "string" && meta.blockReason.trim()) defectParts.push(meta.blockReason.trim());
  if (Array.isArray(meta.visualFailures) && meta.visualFailures.length > 0) {
    defectParts.push(meta.visualFailures.map((entry) => String(entry)).join(", "));
  }
  if (Array.isArray(meta.missingChecks) && meta.missingChecks.length > 0) {
    defectParts.push("missing checks: " + meta.missingChecks.map((entry) => String(entry)).join(", "));
  }
  const defect = defectParts.length > 0 ? defectParts.join("; ") : null;
  switch (approvalStatus) {
    case "approved":
    case "owner_override":
    case "inherited_from_parent":
    case "not_required":
      return { state: "reviewed", defect, rejudgement };
    case "awaiting_human_review":
    case "invalidated":
      return { state: "waiting", defect, rejudgement };
    case "qa_failed":
      return { state: "refused", defect, rejudgement };
    default:
      return { state: approvalStatus ? "unknown" : "not_recorded", defect, rejudgement };
  }
}

/**
 * The state a rejection puts a row in, or null when the row must not carry it.
 *
 * `video_not_approved` splits on the row's own review: waiting on a person is held, refused is blocked.
 * `source_media_missing` is always blocked - the media is gone, and no approval brings it back.
 *
 * The reasons that are facts about the run rather than the row are not written at all: batch_full and
 * limit_zero say the claim ran out of budget this tick, and no_attemptable_platform says no enabled
 * platform can take anything right now. Writing those on a row would excuse a row that then sits for
 * hours, and the pass would go green over a stall. Any reason outside this table is not written, so the
 * row stays unexplained and the pass keeps failing on it.
 */
export function socialClaimRejectionState(
  reason: string,
  metadata?: unknown,
  requestContent?: unknown,
): SocialClaimRejectionState | null {
  const normalized = (reason ?? "").trim();
  if (!normalized) return null;
  if (normalized === "source_media_missing") return "blocked";
  if (normalized !== "video_not_approved") return null;
  const approval = classifyVideoApprovalOnRow(metadata, requestContent);
  if (approval.state === "waiting") return "held";
  // The verdict refused this film, but if the ceiling that refused it has moved and the film fits the
  // one in force now, the gate would approve it: clearable, not blocked.
  if (approval.rejudgement?.kind === "rejudged") return "clearable";
  return "blocked";
}

/** The defect a blocked row names, so the pass can say what is wrong rather than that something is. */
export function describeRowDefect(reason: string, metadata: unknown, requestContent?: unknown): string | null {
  const normalized = (reason ?? "").trim();
  if (normalized === "source_media_missing") return "the source media this row names is gone";
  if (normalized !== "video_not_approved") return null;
  const approval = classifyVideoApprovalOnRow(metadata, requestContent);
  if (approval.state === "waiting") return null;
  if (approval.rejudgement?.kind === "rejudged") return null;
  return approval.defect ?? ("its review is " + approval.state + ", not awaiting a decision");
}

/** The sentence a person reading the queue sees. It says what the row is waiting on, not which code
 * path dropped it. */
export function describeSocialClaimRejection(reason: string, metadata?: unknown, requestContent?: unknown): string | null {
  const state = socialClaimRejectionState(reason, metadata, requestContent);
  if (!state) return null;
  if (state === "held") {
    return "Video held: the file on this row has not been approved for publishing yet.";
  }
  if (state === "clearable") {
    const approval = classifyVideoApprovalOnRow(metadata, requestContent);
    const why = approval.rejudgement?.kind === "rejudged" ? approval.rejudgement.reason : "the ceiling that refused it has moved";
    return "Row clearable, not blocked: " + why + ". The stored verdict is left as it was; the publish gate decides again.";
  }
  const defect = describeRowDefect(reason, metadata, requestContent) ?? "a defect on the row";
  return "Row blocked, not held: " + defect + ". This row cannot publish until that is fixed.";
}

export type SocialClaimRejectionRecordInput = {
  id: string;
  reason: string;
  detail?: string;
  status: string | null | undefined;
  updatedAt: string | null | undefined;
  metadata: unknown;
  /** The generation request's content, when the caller could read it: the same record the publish gate reads. */
  requestContent?: unknown;
  at: string;
};

export type SocialClaimRejectionRecord = {
  filter: string;
  body: { error_message: string; metadata: Record<string, unknown>; updated_at: string };
};

/**
 * The patch that writes a rejection onto its row, or null when the row cannot carry it.
 *
 * The body is exactly three fields on purpose. A claim that passed a row over decided not to publish
 * it; it did not approve it, publish it, defer it or move its slot. Writing status or scheduled_at here
 * would turn "the drain explained itself" into "the drain changed the schedule". The compare-and-set
 * filter keeps the write from landing on a row another writer changed in between.
 */
export function buildSocialClaimRejectionRecord(
  input: SocialClaimRejectionRecordInput,
): SocialClaimRejectionRecord | null {
  const state = socialClaimRejectionState(input.reason, input.metadata, input.requestContent);
  if (!state) return null;
  const sentence = describeSocialClaimRejection(input.reason, input.metadata, input.requestContent);
  if (!sentence) return null;
  const filter = buildVideoSocialQueueUpdateFilter(input.id, input.status ?? "", input.updatedAt);
  if (!filter) return null;
  const at = input.at;
  if (!Number.isFinite(Date.parse(at))) return null;
  const base = asRecord(input.metadata) ?? {};
  const detail = (input.detail ?? "").trim();
  const defect = state === "blocked" ? describeRowDefect(input.reason, input.metadata, input.requestContent) : null;
  const stamped: Record<string, unknown> = {
    ...base,
    claimRejectedReason: input.reason.trim(),
    claimRejectedState: state,
    claimRejectedAt: at,
    claimRejectedDetail: detail || null,
    claimRejectedDefect: defect,
    // Which record this verdict was read from. "request" is the publish gate's own source; "row" means
    // the request could not be read this tick and the row's copy answered instead. Recording it keeps a
    // fallback from looking like the normal path.
    claimRejectedFactsSource: asRecord(input.requestContent) ? "request" : "row",
  };
  const metadata = state === "held"
    ? buildVideoApprovalHoldMetadata({ metadata: stamped, reason: sentence, at })
    : stamped;
  if (!metadata) return null;
  return {
    filter,
    body: {
      error_message: sentence,
      metadata,
      updated_at: buildNextRowVersionUpdatedAt(input.updatedAt ?? null, new Date(at)),
    },
  };
}
