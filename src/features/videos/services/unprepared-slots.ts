import { cairoWallClockToUtc, type VideoPublishSlot } from "@/features/social/services/video-publishing-schedule";

/**
 * The slots a run left empty, said out loud.
 *
 * A run that created nothing logged "created=0" and exited successfully. That is how 18:00 and 20:00
 * went by on 2026-12-17 with every run green: no row had been made for either slot, the run had
 * nothing to report, and the only place the fact existed was a log line nobody reads. A slot that is
 * still ahead of us today and has no row prepared for it is a fact about the schedule, not a quiet
 * tick, and it belongs on the slot itself where the control centre can show it.
 */
export type UnpreparedSlot = { hour: number; minute: number; at: string };

const CAIRO_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Africa/Cairo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const CAIRO_WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", weekday: "short" });
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The Cairo calendar date `now` falls on, as numbers, so a wall clock can be turned into an instant. */
export function cairoDateParts(now: Date): { year: number; month: number; day: number } {
  const parts = CAIRO_DATE.formatToParts(now);
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  return { year: pick("year"), month: pick("month"), day: pick("day") };
}

/** 0 = Sunday, the same convention video_publish_slots.days_of_week uses. */
export function cairoWeekdayIndex(now: Date): number {
  const index = WEEKDAYS.indexOf(CAIRO_WEEKDAY.format(now));
  return index < 0 ? 0 : index;
}

/**
 * The slots still ahead on this Cairo day with no row prepared for them.
 *
 * "Prepared" means a video queue row whose scheduled_at is within the slot tolerance, which is the
 * same ninety minutes the publisher uses to decide that a row belongs to a slot.
 */
export function unpreparedSlotsAheadToday(input: {
  now: Date;
  slots: readonly VideoPublishSlot[];
  rows: ReadonlyArray<{ scheduled_at?: string | null }>;
  toleranceMinutes?: number;
}): UnpreparedSlot[] {
  const tolerance = Math.max(0, Math.floor(input.toleranceMinutes ?? 90)) * 60_000;
  const date = cairoDateParts(input.now);
  const weekday = cairoWeekdayIndex(input.now);
  const preparedAt = input.rows
    .map((row) => (row.scheduled_at ? Date.parse(row.scheduled_at) : Number.NaN))
    .filter((value) => Number.isFinite(value));
  const empty: UnpreparedSlot[] = [];
  for (const slot of input.slots) {
    if (slot.daysOfWeek && slot.daysOfWeek.length > 0 && !slot.daysOfWeek.includes(weekday)) continue;
    const at = cairoWallClockToUtc({ ...date, hour: slot.hour, minute: slot.minute });
    if (at.getTime() <= input.now.getTime()) continue;
    if (preparedAt.some((value) => Math.abs(value - at.getTime()) <= tolerance)) continue;
    empty.push({ hour: slot.hour, minute: slot.minute, at: at.toISOString() });
  }
  return empty;
}
