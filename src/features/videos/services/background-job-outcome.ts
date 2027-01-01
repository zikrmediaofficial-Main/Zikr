export type BackgroundJobOutcomeInput = {
  videoSucceeded: number;
  videoFailed: number;
  /** Of those failures, the ones a gate refused permanently - recorded outcomes, not the run's verdict. */
  videoRefused?: number;
  socialFailed: number;
  sitePublishingFailed: boolean;
};

export type BackgroundJobOutcome = {
  hasPartialVideoFailures: boolean;
  shouldFailRun: boolean;
  fatalFailureCount: number;
};

/**
 * How many video failures with nothing succeeding make the run itself a failure.
 *
 * One does not. A dispatched run seeds exactly one film - the publish-slot scheduler dispatches per
 * slot, and the seeder caps a dispatched run at one row - so "everything this run attempted failed"
 * and "one film failed" are the same sentence on those runs, and the run went red on 29 December for
 * it. A red run is the alarm for an operation that did not happen; one bad film is a queue row with
 * a reason on it, and the queue row is where a person can see it.
 *
 * Two or more is the batch that says something systemic - the renderer, the source, the provider -
 * and that stays fatal, because nothing was delivered and nobody would otherwise look.
 */
export const MIN_FATAL_VIDEO_FAILURES = 2;

/**
 * A single invalid video must not suppress delivery of other videos that
 * have already passed QA. Keep the failed item in audit/queue diagnostics,
 * but let the workflow complete so the dependent social publisher can run.
 * A wholly failed generation batch, a social-provider failure, or an internal
 * site-publishing failure remains a failed workflow.
 */
export function evaluateBackgroundJobOutcome(input: BackgroundJobOutcomeInput): BackgroundJobOutcome {
  const videoSucceeded = Math.max(0, Math.floor(input.videoSucceeded));
  const videoFailed = Math.max(0, Math.floor(input.videoFailed));
  const socialFailed = Math.max(0, Math.floor(input.socialFailed));
  // A run that produced nothing is reported either way; it is only a verdict when more than one
  // film was attempted, because a single-film dispatch has no other outcome to offer.
  // A permanent refusal is a recorded outcome: the gate measured something a re-render cannot change
  // and said so. Counting it as the run's failure turns a correct refusal into an alarm nobody can act
  // on, which is how a red run stops meaning anything.
  const videoRefused = Math.min(videoFailed, Math.max(0, Math.floor(input.videoRefused ?? 0)));
  const unclassifiedFailures = videoFailed - videoRefused;
  const fatalVideoFailures = unclassifiedFailures >= MIN_FATAL_VIDEO_FAILURES && videoSucceeded === 0 ? unclassifiedFailures : 0;
  // "Partial" here means "not the run's verdict": a film that failed is said out loud even when it
  // is the only one this run attempted, which is the line that keeps a green run honest.
  const hasPartialVideoFailures = videoFailed > 0 && fatalVideoFailures === 0;
  const hasSocialFailures = socialFailed > 0;
  const fatalFailureCount = fatalVideoFailures + (hasSocialFailures ? socialFailed : 0) + (input.sitePublishingFailed ? 1 : 0);

  return {
    hasPartialVideoFailures,
    shouldFailRun: fatalFailureCount > 0,
    fatalFailureCount,
  };
}


export type RunNowConsumptionInput = {
  hasRequest: boolean;
  target: string;
  automationEnabled: boolean;
  videosProcessed: number;
};

/**
 * Run Now is a one-shot dispatch request, not a retry loop. Once the worker
 * processes at least one item, consume the request even when another item
 * failed; failed queue rows retain their own retry schedule.
 */
export function shouldClearRunNowRequest(input: RunNowConsumptionInput): boolean {
  return input.hasRequest &&
    (input.target === "videos" || input.target === "all") &&
    input.automationEnabled &&
    Number.isFinite(input.videosProcessed) &&
    input.videosProcessed > 0;
}

export type RunNowRequestIdentity = {
  requestedAt: string;
  requestId?: string | null;
};

/** A worker may consume only the exact Run Now request it started with. */
export function isSameRunNowRequest(
  current: RunNowRequestIdentity,
  expected: RunNowRequestIdentity,
): boolean {
  return current.requestedAt === expected.requestedAt &&
    (current.requestId ?? null) === (expected.requestId ?? null);
}

/**
 * Build an atomic JSONB compare-and-set filter for mutating a Run Now row.
 * A worker/action may update the row only while it still contains the exact
 * request object it originally wrote; this prevents a slower dispatch from
 * overwriting a newer administrator request.
 */
export function buildRunNowRequestValueFilter(value: unknown): string | null {
  const serializedValue = JSON.stringify(value);
  if (typeof serializedValue !== "string") return null;

  return [
    "key=eq.video_automation_run_now",
    `value=eq.${encodeURIComponent(serializedValue)}`,
  ].join("&");
}

/**
 * Build a compare-and-set filter for consuming a Run Now row.
 *
 * updated_at alone is not sufficient: callers write millisecond timestamps, so
 * two distinct requests can share one timestamp. Comparing the complete JSONB
 * value in the DELETE predicate makes the read/check/delete sequence atomic
 * with respect to a replacement request, including legacy string requests.
 */
export function buildRunNowRequestDeleteFilter(
  updatedAt: string | null,
  value: unknown,
): string | null {
  if (!updatedAt) return null;
  const serializedValue = JSON.stringify(value);
  if (typeof serializedValue !== "string") return null;

  return [
    "key=eq.video_automation_run_now",
    `updated_at=eq.${encodeURIComponent(updatedAt)}`,
    `value=eq.${encodeURIComponent(serializedValue)}`,
  ].join("&");
}


export type ScheduledContentPublishingInput = {
  target: string;
  videoDryRun: boolean;
};

/**
 * Scheduled internal site publication is part of the video worker's public
 * side effects. A video dry run must not claim or publish content queue rows.
 * The independent social publisher remains governed by its own opt-in.
 */
export function shouldRunScheduledContentPublishing(input: ScheduledContentPublishingInput): boolean {
  return !input.videoDryRun && (input.target === "videos" || input.target === "all");
}

/**
 * A queue row that is past due is in one of three states, and only one of them is a defect.
 *
 * The pass used to throw on any past-due row whatever the row said, so a row held for approval and a
 * row waiting on a named reason both reddened the run, and the run stopped telling anyone anything
 * useful about either. The three states:
 *
 * - held: the row is waiting on a decision a person has to make, not on a job that failed to pick it up.
 *   A film whose review passed and which nobody has approved yet is this state, and it is quiet.
 * - blocked: the row cannot publish until something is fixed - its own review refused it (a QA failure,
 *   a duration ceiling), its source media is gone, or its review state cannot be read. A row blocked by
 *   a defect still fails the pass, naming the defect: a queue stopped by a defect is an alarm, and a
 *   queue waiting on a person is not. Writing a defect down as "held" would make the pass green over a
 *   defect no approval can clear, which is the same shape as a guard failing on the wrong thing, only
 *   inverted.
 * - explained: the row carries a reason of its own that is neither of the above, so whatever is keeping
 *   it is written on it.
 * - stall: no reason anywhere. This is the state that cost hours on 2026-12-18, and it still fails.
 */
export type OverdueQueueVerdict = "held" | "explained" | "blocked" | "stall";

export type OverdueQueueRowFacts = {
  id: string;
  title?: string | null;
  scheduledAt?: string | null;
  status?: string | null;
  reason?: string | null;
  approvalBlocked?: boolean | null;
  claimRejectedState?: string | null;
  defect?: string | null;
};

export function classifyOverdueQueueRow(row: {
  reason?: string | null;
  approvalBlocked?: boolean | null;
  claimRejectedState?: string | null;
}): OverdueQueueVerdict {
  // The claim's own record of why it passed the row over is the most specific fact on the row, and a
  // blocked row must not be read as held just because an approval hold is also stamped on it.
  if ((row.claimRejectedState ?? "").trim() === "blocked") return "blocked";
  if (row.approvalBlocked === true) return "held";
  const reason = (row.reason ?? "").trim();
  if (!reason) return "stall";
  return "explained";
}

export type OverdueQueueVerdicts = {
  held: string[];
  explained: string[];
  blocked: string[];
  stalls: string[];
  shouldFail: boolean;
};

/** Sort the past-due rows into the four states. Nothing is dropped: every row lands in exactly one. */
export function evaluateOverdueQueueRows(rows: readonly OverdueQueueRowFacts[]): OverdueQueueVerdicts {
  const verdicts: OverdueQueueVerdicts = { held: [], explained: [], blocked: [], stalls: [], shouldFail: false };
  for (const row of rows) {
    const verdict = classifyOverdueQueueRow(row);
    if (verdict === "held") verdicts.held.push(row.id);
    else if (verdict === "blocked") verdicts.blocked.push(row.id);
    else if (verdict === "explained") verdicts.explained.push(row.id);
    else verdicts.stalls.push(row.id);
  }
  verdicts.shouldFail = verdicts.stalls.length > 0 || verdicts.blocked.length > 0;
  return verdicts;
}
