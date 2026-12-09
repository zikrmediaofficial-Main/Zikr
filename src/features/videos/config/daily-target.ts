/**
 * Single source of truth for the daily video target. The template worker never plans more than
 * MAX_VIDEO_DAILY_TARGET videos per day (raised from 2 to 4 on 2026-12-01 by the owner, Telegram 44995136), so Admin must not accept or show a larger target.
 * Raising it is an explicit decision: change this constant, the workflow DAILY_VIDEO_TARGET and the docs together.
 */
export const MAX_VIDEO_DAILY_TARGET = 4;
export const DEFAULT_VIDEO_DAILY_TARGET = 4;
/**
 * Ceiling for a single Cairo day's dated override. The owner can raise one specific day
 * (for example to fit an extra program that day) without changing the standing cap; the
 * override carries its own date and is inert on every other day.
 */
export const MAX_VIDEO_DAILY_TARGET_OVERRIDE = 8;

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
