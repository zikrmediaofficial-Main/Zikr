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
import { fallbackFamilyOrder, familyForMinute, familyForMode, modeForFamily } from "./video-day-grid";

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
 * The modes a fallback may try, in order, when the slot's own family has nothing left to film.
 *
 * This used to be `[0, 3]` - Quran and adhkar only - because the series was those two on purpose. The grid
 * makes the channel out of six families, so a hadith slot with an empty pool had no legal substitute and
 * passed empty while five other families were asked to fill nothing. Every family the grid publishes is now
 * a candidate, and the worker still asks each one whether it actually has supply before taking it, so this
 * list is an order to try rather than a claim that anything is available.
 *
 * The order is the grid's; `slotTypeFallbackCandidates` rotates it so that each slot is offered the family
 * next door to its own first and reaches Quran last. That is deliberate: a chain that begins at Quran is a
 * chain that answers every shortage with Quran, and a channel whose answer to every gap is more Quran is
 * not the mix the grid describes.
 */
export const SERIES_SLOT_FALLBACK_MODES: readonly number[] = fallbackFamilyOrder(null).map(modeForFamily);

/**
 * The mode the grid gives a publish minute on a weekday, or null when the grid does not name that minute.
 *
 * The minute and the weekday decide the family; the slot's position in a list does not, because a position
 * moves when a slot is added and a dispatch can arrive late. Both the scheduler and the worker call the
 * grid, so there is one answer for one minute instead of two.
 */
export function intendedModeForPublishMinute(input: { minuteOfDay: number; weekday: number }): number | null {
  const family = familyForMinute(input.minuteOfDay, input.weekday);
  return family ? modeForFamily(family) : null;
}

/**
 * The modes a slot of `mode` may fall back to, in the order they should be tried.
 *
 * The chain is the set of families that may substitute; the ORDER is the slot's own. It starts at the
 * family next door to the slot's and wraps, which is what the comment above SERIES_SLOT_FALLBACK_MODES
 * describes and what the chain alone could not do: a chain is the same list for every slot, so a hadith
 * slot with an empty pool was handed Quran first - the exact behaviour the six-family change was made
 * to stop. The rotation belongs here because this is the only place that knows which slot is asking.
 */
export function slotTypeFallbackCandidates(
  mode: number,
  chain: readonly number[] = SERIES_SLOT_FALLBACK_MODES,
): number[] {
  const index = chain.indexOf(mode);
  const order = index < 0 ? [...chain] : [...chain.slice(index + 1), ...chain.slice(0, index)];
  return order.filter((candidate) => candidate !== mode);
}

/** What to call a mode in a sentence. Kids has no studio type row, so its family name is the honest name. */
function typeNameForMode(mode: number): string {
  const typed = PROGRAMME_MODE_TYPES[mode];
  if (typed) return typed;
  const family = familyForMode(mode);
  return family ? family : `mode-${mode}`;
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
  const fromType = typeNameForMode(input.fromMode);
  const toType = typeNameForMode(input.toMode);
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
