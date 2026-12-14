/**
 * Which publish slots are due a generation dispatch right now.
 *
 * The scheduler ticks every few minutes; this decides, for one tick, which slots have reached
 * (slot time minus the derived lead). It is pure and takes "now" as local wall-clock values so the
 * caller owns the timezone: Egypt observes daylight saving again, and a hardcoded UTC offset would be
 * an hour wrong for half the year.
 *
 * Two rules that exist because of what happens when they are missing:
 * - A slot is dispatched once per date. A tick that lands twice inside the same window must not start
 *   a second generation run, so the caller passes the slot-dates already dispatched and this skips them.
 * - A start that has already passed still dispatches, as long as the publish moment has not. A deploy,
 *   a delayed tick or a slot created for two hours from now all land here, and skipping them would make
 *   a slot that the owner just created look exactly like a quiet day.
 */
import { generationStartForSlot } from "./publish-lead";

export type PublishSlotPlan = {
  slotId: string;
  minuteOfDay: number;
  /** 0 = Sunday, matching the column in video_publish_slots. */
  daysOfWeek: number[];
  enabled: boolean;
};

export type LocalNow = {
  /** yyyy-mm-dd in the owner's timezone. */
  date: string;
  /** 0 = Sunday. */
  weekday: number;
  minuteOfDay: number;
};

export type DueDispatch = {
  slotId: string;
  slotDate: string;
  /** Minute of day the generation run must start, already wrapped. */
  startMinuteOfDay: number;
  /** True when the start lands on the previous calendar day. */
  startsPreviousDay: boolean;
};

export const slotDispatchKey = (slotId: string, slotDate: string) => `${slotId}@${slotDate}`;

/** Date arithmetic on a yyyy-mm-dd string, without pulling a date library into the worker. */
function addOneDay(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return next.toISOString().slice(0, 10);
}

export function dueDispatches(input: {
  slots: PublishSlotPlan[];
  leadMinutes: number;
  localNow: LocalNow;
  /** Width of one scheduler tick, in minutes. Used only for a slot whose lead is zero. */
  windowMinutes: number;
  /** slotDispatchKey values that already have a dispatch row. */
  dispatched: Set<string>;
}): DueDispatch[] {
  const tick = Math.max(1, Math.round(input.windowMinutes));
  const lead = Math.max(0, Math.round(input.leadMinutes));
  const due: DueDispatch[] = [];

  for (const slot of input.slots) {
    if (!slot.enabled) continue;
    if (!slot.daysOfWeek.includes(input.localNow.weekday)) continue;

    const start = generationStartForSlot(slot.minuteOfDay, lead);
    // Distance from the start minute to now, measured forward inside the day.
    const elapsed = (((input.localNow.minuteOfDay - start) % 1440) + 1440) % 1440;
    // How long the run may still be started after its computed start: the whole lead, because a run that
    // begins late still finishes before the publish moment. A zero lead falls back to one tick so the
    // slot is not skipped entirely.
    const lateWindow = Math.max(tick, (((slot.minuteOfDay - start) % 1440) + 1440) % 1440);
    if (elapsed >= lateWindow) continue;

    // The slot's own date is the date it publishes. A lead that crosses midnight starts the day
    // before, so the publish date is tomorrow and the dedupe key follows the publish date - otherwise
    // an overnight slot would be keyed to the wrong day and could dispatch twice.
    const startsPreviousDay = start > slot.minuteOfDay;
    const slotDate = startsPreviousDay ? addOneDay(input.localNow.date) : input.localNow.date;
    const key = slotDispatchKey(slot.slotId, slotDate);
    if (input.dispatched.has(key)) continue;

    due.push({ slotId: slot.slotId, slotDate, startMinuteOfDay: start, startsPreviousDay });
  }

  return due;
}
