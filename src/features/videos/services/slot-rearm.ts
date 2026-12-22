/**
 * Whether a slot that died at the gate gets another attempt today.
 *
 * On 2026-12-19 the 08:00 film was refused at 03:22Z with two and a half hours of runway left
 * before its slot. Nothing re-armed it: the row went terminal, the day finished three films of
 * four, and the slot went empty with no attempt after the first. A film that cannot pass the gate
 * should not be retried forever - that is the ceiling that gets spent by the failure it guards -
 * but a slot with hours left is worth one more attempt.
 *
 * ONE re-arm, and the bound is a runway argument rather than a taste: a render takes minutes and
 * the slots are at least two hours apart, so a second re-arm would be spending the day's remaining
 * capacity on a subject that has already failed twice. One re-arm, recorded on the row and printed
 * in the run, so a person can see the slot was retried rather than lost.
 */
export const MAX_SLOT_REARMS = 1;
/** Below this much runway there is no time to render and still publish inside the slot. */
export const SLOT_REARM_MINIMUM_LEAD_MINUTES = 20;

export type SlotRearmDecision =
  | { rearm: true; minutesLeft: number }
  | { rearm: false; reason: "no-slot" | "slot-passed" | "bound-reached" };

export function decideSlotRearm(input: {
  now: Date;
  slotAt: string | Date | null | undefined;
  rearmsSoFar: number;
  minimumLeadMinutes?: number;
  maxRearms?: number;
}): SlotRearmDecision {
  const now = input.now instanceof Date && Number.isFinite(input.now.getTime()) ? input.now : new Date();
  const lead = Math.max(0, Math.trunc(input.minimumLeadMinutes ?? SLOT_REARM_MINIMUM_LEAD_MINUTES));
  const bound = Math.max(0, Math.trunc(input.maxRearms ?? MAX_SLOT_REARMS));
  const rearms = Math.max(0, Math.trunc(Number(input.rearmsSoFar) || 0));
  if (!input.slotAt) return { rearm: false, reason: "no-slot" };
  const slot = input.slotAt instanceof Date ? input.slotAt : new Date(input.slotAt);
  if (!Number.isFinite(slot.getTime())) return { rearm: false, reason: "no-slot" };
  const minutesLeft = Math.floor((slot.getTime() - now.getTime()) / 60_000);
  if (minutesLeft <= lead) return { rearm: false, reason: "slot-passed" };
  if (rearms >= bound) return { rearm: false, reason: "bound-reached" };
  return { rearm: true, minutesLeft };
}
