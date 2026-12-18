// The sentence a failed insights sync fails with.
//
// The run used to say "details are recorded in the worker log", and the log then held
// seventeen copies of one provider error. The count is the size of the problem; the cause is
// the thing someone can fix, so the cause goes in the sentence.
//
// It lives here rather than in run-background-jobs.ts because that file runs its job on
// import, so a test cannot load it.

export type InsightFailureReason = { code: string; message: string; count: number };

/**
 * The run's verdict, as opposed to a crash: the job finished and is reporting what it found.
 * It is printed as one sentence, because a stack trace under a sentence that already says
 * what happened is noise that buries the sentence.
 */
export class RunVerdictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RunVerdictError";
  }
}

/** The most common provider causes behind a failed insights sync, biggest first, at most three. */
export function describeInsightFailures(insights: unknown): string {
  const reasons = insights as {
    facebookInsights?: { failureReasons?: InsightFailureReason[] };
    youtubeInsights?: { failureReasons?: InsightFailureReason[] };
  } | null;
  const parts: string[] = [];
  const add = (label: string, list?: InsightFailureReason[]) => {
    for (const reason of list ?? []) {
      const code = reason.code && reason.code !== "unknown" ? ` code ${reason.code}` : "";
      parts.push(`${reason.count}x ${label}${code} (${reason.message})`);
    }
  };
  add("Facebook Reels", reasons?.facebookInsights?.failureReasons);
  add("YouTube", reasons?.youtubeInsights?.failureReasons);
  return parts.slice(0, 3).join("; ");
}
