/**
 * Where a declined row goes next.
 *
 * The publisher used to move a declined row six hours forward from the moment of the decline
 * (`new Date(Date.now() + 6 * 60 * 60 * 1000)`). That is not a publish time. Measured on
 * 2026-12-17: four of the day's five publishes landed within eighty seconds of a publisher tick
 * and exactly six hours after an earlier tick, at 09:01, 09:16, 09:31 and 22:47 Cairo. None of
 * those is one of the four slot times, and the slots the rows belonged to went by with a green
 * run in the log. A row that declines does not fail, it disappears for six hours, and the
 * schedule stops describing what the channel does.
 *
 * A deferral now answers one question the owner can read: what is the next publish moment the
 * schedule holds? Three outcomes, and each one is a decision rather than a fallback:
 *
 *  - reschedule: the row keeps its place on the grid, carrying its reason and a count.
 *  - escalate: the same reason has declined this row MAX_SAME_REASON_DEFERRALS times, so it is
 *    not waiting for a better moment, it is waiting for a person. It becomes a failed row that
 *    shows up, instead of sliding forever.
 *  - hold: the schedule could not be read, so the row keeps the time it already has. Leaving it
 *    due means the stall guard counts it as late and says so; moving it would hide the outage
 *    behind a plausible-looking time, which is the defect this module exists to remove.
 */
import { nextPublishSlotAfter, type VideoPublishSlot } from "./video-publishing-schedule";

/** How many times one reason may decline the same row before it stops sliding and shows up. */
export const MAX_SAME_REASON_DEFERRALS = 3;

/** How many deferral records the row keeps. The count is separate, so history can stay bounded. */
export const MAX_DEFERRAL_HISTORY = 10;

export type DeferralRecord = { at?: string; kind?: string; reason?: string };

export type SlotDeferralPlan =
  | { action: "reschedule"; scheduledAt: string; count: number }
  | { action: "hold"; count: number; reason: "schedule-unavailable" }
  | { action: "escalate"; count: number };

/**
 * Decide the next move for a row the preflight declined.
 *
 * Pure: the schedule is passed in, so the decision can be asserted without a database, and the
 * caller reads the schedule the same way the reservation path does.
 */
export function planSlotDeferral(input: {
  now: Date;
  slots: readonly VideoPublishSlot[];
  kind: string;
  deferrals: ReadonlyArray<DeferralRecord>;
  maxSameKind?: number;
  searchDays?: number;
}): SlotDeferralPlan {
  const deferrals = Array.isArray(input.deferrals) ? input.deferrals : [];
  const count = deferrals.length + 1;
  const sameKind = deferrals.filter((record) => record && record.kind === input.kind).length + 1;
  const cap = Math.max(1, Math.floor(input.maxSameKind ?? MAX_SAME_REASON_DEFERRALS));

  // The schedule first: without it there is no slot to name, and naming an invented time is the
  // whole defect. A hold does not count as a decline, so a schedule outage cannot burn a row's
  // allowance while nothing is actually being declined.
  const scheduledAt = nextPublishSlotAfter({
    now: input.now,
    slots: input.slots,
    searchDays: input.searchDays,
  });
  if (!scheduledAt) return { action: "hold", count: deferrals.length, reason: "schedule-unavailable" };

  if (sameKind >= cap) return { action: "escalate", count };
  return { action: "reschedule", scheduledAt, count };
}
