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
  /**
   * This slot's own lead, when the thing that owns it sets one. A type can say how long before its
   * publish time generation must start; a slot without a lead uses the one derived from the queue.
   */
  leadMinutes?: number;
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
  /** The lead this slot was judged with: its own when it has one, otherwise the scheduler's. */
  leadMinutes: number;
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
  const fallbackLead = Math.max(0, Math.round(input.leadMinutes));
  const due: DueDispatch[] = [];

  for (const slot of input.slots) {
    if (!slot.enabled) continue;
    if (!slot.daysOfWeek.includes(input.localNow.weekday)) continue;
    const lead = Math.max(0, Math.round(slot.leadMinutes ?? fallbackLead));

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

    due.push({ slotId: slot.slotId, slotDate, startMinuteOfDay: start, startsPreviousDay, leadMinutes: lead });
  }

  return due;
}

/**
 * Whether a due slot should actually be dispatched, once the world has been asked about it.
 *
 * A dispatch that returns an error is not the same as one that did not happen: the call may have
 * succeeded and the bookkeeping been lost. Retrying on that assumption starts a second generator for one
 * slot, and with a pool of six reminder texts a second run does not just cost quota, it eats a third of
 * the material. So before any retry the caller asks the outcome question - do rows already exist for
 * this slot on this date - and only dispatches when the answer is no.
 */
export function reconcileDispatch(input: {
  /** A dispatch row already exists for this slot and slot-date. */
  hasDispatchRow: boolean;
  /** Rows already created for this slot on this slot-date, whatever started them. */
  existingRows: number;
  /**
   * Statuses of rows already created for this slot and date, when the caller read them.
   * A terminal row is not proof that generation produced a film: cancelled and failed rows
   * are the exact missed-slot state this reconciliation is meant to recover.
   */
  existingStatuses?: Array<string | null>;
}): { dispatch: boolean; reason: string } {
  if (input.hasDispatchRow) return { dispatch: false, reason: "dispatch row already recorded" };
  if (input.existingStatuses?.length) {
    const retryableTerminal = new Set(["cancelled", "failed", "needs_source", "qa_failed"]);
    const allTerminalAndRetryable = input.existingStatuses.every(
      (status) => typeof status === "string" && retryableTerminal.has(status),
    );
    if (allTerminalAndRetryable) {
      return {
        dispatch: true,
        reason: `no dispatch row and ${input.existingStatuses.length} terminal row(s) can be replaced`,
      };
    }
  }
  if (input.existingRows > 0) {
    return { dispatch: false, reason: `reconciled: ${input.existingRows} row(s) already exist for this slot and date` };
  }
  return { dispatch: true, reason: "no dispatch row and no rows for this slot and date" };
}
