/**
 * Single source of truth for the daily video target. The template worker never plans more than
 * MAX_VIDEO_DAILY_TARGET videos per day (raised from 2 to 4 on 2026-12-01 by the owner, Telegram
 * 44995136; raised from 4 to 50 on 2026-12-13, first number not a target), so Admin must not
 * accept or show a larger target.
 *
 * Fifty is inventory, not a publishing cadence: the publish schedule still runs four slots a
 * day, and films made ahead of a slot wait as a backlog on purpose. It sits far below the
 * measured render ceiling (~500 films a night) so one bad night cannot fill the disk.
 *
 * Raising it is still an explicit decision: change this constant, the workflow
 * DAILY_VIDEO_TARGET and the docs together, and re-measure storage after three nights.
 */
export const MAX_VIDEO_DAILY_TARGET = 50;
export const DEFAULT_VIDEO_DAILY_TARGET = 50;
/**
 * Ceiling for a single Cairo day's dated override. The owner can raise one specific day
 * (for example to fit an extra program that day) without changing the standing cap; the
 * override carries its own date and is inert on every other day.
 */
export const MAX_VIDEO_DAILY_TARGET_OVERRIDE = 100;

export function effectiveVideoDailyTarget(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_VIDEO_DAILY_TARGET;
  return Math.max(1, Math.min(MAX_VIDEO_DAILY_TARGET, Math.trunc(n)));
}

/**
 * Resolve the target for one Cairo day, honouring a dated override that applies only when
 * its date equals today's Cairo date. Any other day falls back to the standing cap.
 */
export function effectiveVideoDailyTargetForDay(
  value: unknown,
  override: { date?: unknown; value?: unknown; today: string },
): number {
  const base = effectiveVideoDailyTarget(value);
  const overrideDate = typeof override.date === "string" ? override.date.trim() : "";
  if (!overrideDate || overrideDate !== override.today) return base;
  const n = typeof override.value === "number" ? override.value : Number(override.value);
  if (!Number.isFinite(n)) return base;
  return Math.max(base, Math.min(MAX_VIDEO_DAILY_TARGET_OVERRIDE, Math.trunc(n)));
}

/** The worker trusts the runner's already-validated target, bounded by the override ceiling. */
export function resolveWorkerDailyTarget(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_VIDEO_DAILY_TARGET;
  return Math.max(1, Math.min(MAX_VIDEO_DAILY_TARGET_OVERRIDE, Math.trunc(n)));
}

/**
 * Pacing target: how many films the "due by now" check expects by this point in the window.
 *
 * This used to be the daily target itself, in
 * `dueByNow = ceil((dailyTarget * scheduleWindow) / 4)`. With the daily target at 20 - which is
 * headroom for retries and manual dispatches - that asked for twenty films across a window the
 * schedule can only express four slots in, so the shortfall check answered "yes, overdue" for
 * most of the day. A guard told to expect five times what can be produced is not a guard.
 *
 * Pacing is the publishing cadence, so its default is the number of slots the schedule can
 * express. It is a separate setting precisely so headroom and cadence cannot be confused again.
 */
export const DEFAULT_VIDEO_PACING_TARGET = 4;
export const MAX_VIDEO_PACING_TARGET = 50;

export function effectiveVideoPacingTarget(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_VIDEO_PACING_TARGET;
  return Math.max(1, Math.min(MAX_VIDEO_PACING_TARGET, Math.trunc(n)));
}

/**
 * How many films the "due by now" check expects at this point in the publish window.
 *
 * The bug this exists to prevent: the check used the daily target for pacing, so with the target
 * at 20 - headroom for retries and manual dispatches - it expected twenty films across a window
 * the schedule can express four slots in. Every shortfall then looked overdue for most of the day.
 *
 * Pacing is the cadence, so it takes the pacing target. Written as one function so the arithmetic
 * has one home and can be tested against the case that was wrong.
 */
export function videoDueByNow(pacingTarget: number, scheduleWindow: number): number {
  const target = effectiveVideoPacingTarget(pacingTarget);
  // scheduleWindow is which quarter of the Cairo day the worker is in: 1, 2, 3 or 4. The divisor
  // is the number of windows, so the expectation grows through the day and reaches the target at
  // the fourth window - which is why a target of 20 asked for twenty films by the end of a day the
  // schedule can only publish four of.
  const window = Number.isFinite(scheduleWindow) ? Math.max(1, Math.min(4, Math.trunc(scheduleWindow))) : 4;
  return Math.ceil((target * window) / 4);
}
