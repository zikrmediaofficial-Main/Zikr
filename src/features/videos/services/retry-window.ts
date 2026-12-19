/**
 * When a retry will actually be tried.
 *
 * The video worker runs four windows a day, and only the video worker drains the video queue:
 * the fifteen-minute publisher runs with `BACKGROUND_JOB_TARGET=social` and never touches it. So
 * a backoff of forty-four minutes is a fiction — on 2026-12-19 a row was set to retry at 04:06Z
 * and sat in `retry_wait` until the 09:17Z dispatch, five hours later, while the control centre
 * showed a time two hours in the past that read as overdue.
 *
 * The row keeps its backoff, but the time it carries is rounded up to the next window that can
 * actually run it. A future time that is true is worth more than a past time that is precise.
 */
export const VIDEO_WORKER_WINDOW_HOURS = 6;
/** The dispatch lands a few minutes after the boundary; a retry due on the boundary waits for it. */
export const VIDEO_WORKER_WINDOW_GRACE_MINUTES = 5;

export function nextVideoWorkerWindow(now: Date, timeZone = "Africa/Cairo"): Date {
  const at = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  const hour = pick("hour") % 24;
  const minute = pick("minute");
  const intoWindow = hour % VIDEO_WORKER_WINDOW_HOURS;
  let minutesToBoundary = (VIDEO_WORKER_WINDOW_HOURS - intoWindow) * 60 - minute;
  if (minutesToBoundary <= 0) minutesToBoundary += VIDEO_WORKER_WINDOW_HOURS * 60;
  return new Date(at.getTime() + (minutesToBoundary + VIDEO_WORKER_WINDOW_GRACE_MINUTES) * 60_000);
}

/** The time a row should carry: the next window that can actually run it. */
export function retryAtNextWorkerWindow(backoffAt: Date, timeZone = "Africa/Cairo"): Date {
  return nextVideoWorkerWindow(backoffAt, timeZone);
}
