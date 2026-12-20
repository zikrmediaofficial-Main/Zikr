export type BackgroundJobOutcomeInput = {
  videoSucceeded: number;
  videoFailed: number;
  socialFailed: number;
  sitePublishingFailed: boolean;
};

export type BackgroundJobOutcome = {
  hasPartialVideoFailures: boolean;
  shouldFailRun: boolean;
  fatalFailureCount: number;
};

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
  const hasPartialVideoFailures = videoFailed > 0 && videoSucceeded > 0;
  const fatalVideoFailures = videoFailed > 0 && videoSucceeded === 0 ? videoFailed : 0;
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
 * - held: the publisher recorded an approval block on the row (metadata.approvalBlocked), so the row
 *   is waiting on a decision a person has to make, not on a job that failed to pick it up.
 * - explained: the row carries a reason of its own, so whatever is keeping it is written on it.
 * - stall: no reason anywhere. This is the state that cost hours on 2026-12-18, and it still fails.
 */
export type OverdueQueueVerdict = "held" | "explained" | "stall";

export type OverdueQueueRowFacts = {
  id: string;
  title?: string | null;
  scheduledAt?: string | null;
  status?: string | null;
  reason?: string | null;
  approvalBlocked?: boolean | null;
};

export function classifyOverdueQueueRow(row: {
  reason?: string | null;
  approvalBlocked?: boolean | null;
}): OverdueQueueVerdict {
  if (row.approvalBlocked === true) return "held";
  const reason = (row.reason ?? "").trim();
  if (!reason) return "stall";
  return "explained";
}

export type OverdueQueueVerdicts = {
  held: string[];
  explained: string[];
  stalls: string[];
  shouldFail: boolean;
};

/** Sort the past-due rows into the three states. Nothing is dropped: every row lands in exactly one. */
export function evaluateOverdueQueueRows(rows: readonly OverdueQueueRowFacts[]): OverdueQueueVerdicts {
  const verdicts: OverdueQueueVerdicts = { held: [], explained: [], stalls: [], shouldFail: false };
  for (const row of rows) {
    const verdict = classifyOverdueQueueRow(row);
    if (verdict === "held") verdicts.held.push(row.id);
    else if (verdict === "explained") verdicts.explained.push(row.id);
    else verdicts.stalls.push(row.id);
  }
  verdicts.shouldFail = verdicts.stalls.length > 0;
  return verdicts;
}
