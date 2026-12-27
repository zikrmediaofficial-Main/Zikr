/**
 * What a slot makes when the type the programme gave it has nothing left to film.
 *
 * The series programme alternates Quran and adhkar across the four publish times. When one of the two
 * runs out, the slot used to pass empty and record why - a true record of a short pool and a poor
 * outcome for a channel with four publish times a day. The owner's rule is that a slot does not stay
 * empty while something can still be filmed for it, so a slot whose own type is exhausted takes the
 * next type that is not, and the row it produces says which type it should have been and why it is not.
 *
 * This module is only the decision: which mode a publish minute belongs to, which modes a slot may fall
 * back to, and the words that record it. Whether a type actually has something to film is asked in the
 * worker, where the pools and the films already are - a decision made here on a guess about supply would
 * be a second copy of the pool rules, and the first time the two disagreed the slot would be wrong.
 */
import { PROGRAMME_MODE_TYPES } from "./studio-slot-schedule";

export type SlotTypeFallback = {
  /** The studio type the slot was scheduled to make. */
  fromType: string;
  /** The studio type that filled the slot instead. */
  toType: string;
  fromMode: number;
  toMode: number;
  /** The sentence the slot card and the row carry: what was wanted, what was made, and why. */
  reasonAr: string;
};

/**
 * The modes a fallback may try, in order, when the series programme's own type is exhausted.
 *
 * Only the programme's two types are here. The series is Quran and adhkar on purpose, and a fallback
 * that reached for a hadith or a story would change what the channel is rather than keeping its
 * schedule - a decision the owner has not made. When both of these are empty the slot stays empty and
 * says so, which is the honest state.
 */
export const SERIES_SLOT_FALLBACK_MODES: readonly number[] = [0, 3];

/**
 * The mode the programme gives a publish minute, or null when the minute is not one of its times.
 *
 * The scheduler dispatches a slot, and a dispatched run used to make the first position's type whatever
 * slot it was for: every dispatched film was a Quran film, including the ones sent for an adhkar time.
 * The minute is what the slot is, so the minute decides the type.
 */
export function intendedModeForPublishMinute(input: {
  minuteOfDay: number;
  programmeMinutes: readonly number[];
  modes: readonly number[];
}): number | null {
  const index = input.programmeMinutes.indexOf(input.minuteOfDay);
  if (index < 0) return null;
  const mode = input.modes[index];
  return typeof mode === "number" ? mode : null;
}

/** The modes a slot of `mode` may fall back to, in the order they should be tried. */
export function slotTypeFallbackCandidates(
  mode: number,
  chain: readonly number[] = SERIES_SLOT_FALLBACK_MODES,
): number[] {
  return chain.filter((candidate) => candidate !== mode);
}

/**
 * The record a fallback leaves behind.
 *
 * `fromReasonAr` is the branch's own words for why its pool had nothing - the same sentence the skip
 * recorder would have written - so the fallback row explains the shortage and the substitution in one
 * place instead of sending a reader to two.
 */
export function describeSlotTypeFallback(input: {
  fromMode: number;
  toMode: number;
  fromReasonAr: string;
}): SlotTypeFallback {
  const fromType = PROGRAMME_MODE_TYPES[input.fromMode] ?? `mode-${input.fromMode}`;
  const toType = PROGRAMME_MODE_TYPES[input.toMode] ?? `mode-${input.toMode}`;
  const reason = input.fromReasonAr.trim();
  const sentence =
    `الفتحة مخصّصة لنوع ${fromType} ولا يوجد محتوى متاح له${reason ? ` (${reason})` : ""}، ` +
    `فصُوّرت من نوع ${toType} بدلًا منه حتى لا تبقى الفتحة بلا فيلم.`;
  // video_branch_skips.reason_ar is capped at 600 characters, and a truncated reason is still a reason.
  return {
    fromType,
    toType,
    fromMode: input.fromMode,
    toMode: input.toMode,
    reasonAr: sentence.length > 600 ? `${sentence.slice(0, 597)}…` : sentence,
  };
}
