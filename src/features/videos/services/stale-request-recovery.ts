/**
 * What to do with a video request that has sat in `processing` past its lease.
 *
 * The lease exists (VIDEO_STALE_AFTER_MINUTES, 30 by default) and the claim only accepts pending
 * and retry_wait, so a stuck row never blocks new work. What was missing was a clock: the reclaim
 * ran inside a worker run, so a row stuck at 05:23 waited for the next run, which on the cron
 * cadence can be five and a half hours.
 *
 * The distinction this function exists for: a stale row with a video_url and zero attempts was
 * never attempted. It is a finished handmade film that was written as pending and then claimed
 * (99f2f603, «أنبياء الله — الحلقة ٢: نوح», 2026-12-19). Counting its recovery as an attempt sends
 * it to retry_wait, and the next run re-renders over a film that already exists. It goes back to
 * completed instead.
 */
export type StaleRecovery = {
  status: "completed" | "retry_wait" | "failed";
  attempts: number;
  countedAsAttempt: boolean;
  errorMessage: string;
  errorDetails: string;
};

export function decideStaleRecovery(input: {
  attempts: number | null | undefined;
  videoUrl: string | null | undefined;
  maxRetries: number;
}): StaleRecovery {
  const attempts = input.attempts ?? 0;
  const neverAttempted = attempts === 0 && Boolean(input.videoUrl);
  if (neverAttempted) {
    return {
      status: "completed",
      attempts,
      countedAsAttempt: false,
      errorMessage: "استُعيد صف عالق لم يُحاول قط، وفيه فيلم جاهز: أُعيد إلى مكتمل بدل إعادة توليده.",
      errorDetails:
        "Stale processing row with a video_url and zero attempts: a finished film that was claimed, not a failed render. Recovered to completed instead of retried.",
    };
  }
  const nextAttempts = attempts + 1;
  const status = nextAttempts >= input.maxRetries ? "failed" : "retry_wait";
  return {
    status,
    attempts: nextAttempts,
    countedAsAttempt: true,
    errorMessage:
      status === "failed"
        ? "تجاوزت عملية الفيديو حد المحاولات بعد الاستعادة."
        : "تمت استعادة عملية فيديو عالقة تلقائيًا.",
    errorDetails: "The worker reclaimed a stale processing item and counted the recovery as an attempt.",
  };
}
