/**
 * How a dhikr that is too short for the media gate becomes a film anyway.
 *
 * The gate refuses a film under 25 seconds, and a dhikr's film is the dhikr: on 2026-12-23 two adhkar
 * films came back refused at 12.3s and 10.0s because their narration measured 11.496s and 3.072s.
 * The seeder's answer was to skip such a dhikr, which is honest but leaves the slot empty - and on
 * 2026-12-26 both adhkar slots were left empty that way while the pool still held dhikr the channel
 * publishes on its own adhkar pages.
 *
 * The answer here is the one the dhikr already carries. Many adhkar state how many times they are
 * said: «سبحان الله وبحمده» a hundred times, «أعوذ بكلمات الله التامات» three times, the tawhid dhikr
 * a hundred. Repeating a dhikr its own stated count is faithful to it, where padding the script or
 * slowing the voice would be a lie about the words. So the count comes from the dhikr data, never
 * from a number chosen to reach the floor, and a dhikr that states no count is said once and is not
 * repeated at all - inventing a count is the same defect as inventing the text.
 *
 * The estimate is taken on the words alone, without the pauses that separate the repetitions, so it
 * is the conservative side of the same 11 characters a second the media gate's ceiling uses.
 */
import { estimatedNarrationSeconds } from "./render-duration";

/** The separator the narration puts between repetitions, so the voice pauses instead of stuttering. */
export const ADHKAR_REPETITION_SEPARATOR = " … ";

/** The words as they are spoken: the dhikr repeated, with a pause between each saying. */
export function adhkarNarrationText(text: string, repetitions: number): string {
  const trimmed = (text ?? "").trim();
  const times = Number.isFinite(repetitions) ? Math.max(1, Math.trunc(repetitions)) : 1;
  if (times === 1) return trimmed;
  return Array.from({ length: times }, () => trimmed).join(ADHKAR_REPETITION_SEPARATOR);
}

/**
 * How many times this dhikr has to be said to clear the floor, or null when it cannot.
 *
 * Null is the answer for a dhikr that states no count and is short: there is nothing to repeat to,
 * and the slot is better left empty and said so than filled with a film that the gate will refuse.
 */
export function adhkarRepetitionsToClearFloor(input: {
  text: string;
  statedCount: number | null | undefined;
  floorSeconds: number;
}): number | null {
  const text = (input.text ?? "").trim();
  if (!text) return null;
  const floor = Math.max(0, input.floorSeconds);
  if (estimatedNarrationSeconds(text) >= floor) return 1;
  const stated = typeof input.statedCount === "number" && Number.isFinite(input.statedCount)
    ? Math.trunc(input.statedCount)
    : 1;
  const ceiling = Math.max(1, stated);
  for (let repetitions = 2; repetitions <= ceiling; repetitions += 1) {
    if (estimatedNarrationSeconds(text.repeat(repetitions)) >= floor) return repetitions;
  }
  return null;
}

/**
 * The most a set film says any one dhikr, whatever its own count states.
 *
 * A set film walks a whole sitting - «أذكار الصباح» in order, each dhikr with its own count - because
 * that is how the adhkar are practised and because the corpus already groups them that way. The
 * trouble is that two dhikr in the morning sitting state a hundred repetitions each: at the gate's
 * own rate they are 273 and 1,073 seconds, and a film that says them both is twenty-four minutes long,
 * which is not a daily film and is not what the sitting is for on a phone.
 *
 * So the audio says each dhikr up to five times and the card shows the count the dhikr states -
 * «×١٠٠» on screen, five heard. Nothing is invented: the count is the dhikr's own and it is displayed
 * rather than asserted by the narration, and a listener who wants the full count has the long film
 * of that dhikr, which exists for exactly the two that can carry it. Five is the cap because it is the
 * largest count the corpus states short of the hundreds (three and thirty-three are common, a hundred
 * is the outlier), so a five-fold saying stays inside the shape the adhkar already have.
 */
export const ADHKAR_SET_MAX_REPETITIONS = 5;

/**
 * A dhikr that states this many repetitions carries a long film of its own.
 *
 * A hundred is the corpus's own line: it is the count that makes a dhikr un-filmable inside a set and
 * worth watching on its own. Two dhikr in the corpus state it, and they are the two the owner named.
 */
export const ADHKAR_LONG_FORM_MIN_COUNT = 100;

/** How many times a set film says this dhikr: its own count, capped, and never less than once. */
export function adhkarSetSegmentRepetitions(statedCount: number | null | undefined): number {
  const stated = typeof statedCount === "number" && Number.isFinite(statedCount)
    ? Math.trunc(statedCount)
    : 1;
  return Math.min(Math.max(1, stated), ADHKAR_SET_MAX_REPETITIONS);
}

export type AdhkarSetItem = { text: string; count?: number | null };

/**
 * The narration of a whole sitting, in the order the corpus lists it.
 *
 * The segments are returned alongside the text so the card can say which dhikr of how many is on
 * screen without counting separators, and so a renderer never has to re-derive the set's shape.
 */
export function adhkarSetNarration(items: readonly AdhkarSetItem[]): { text: string; segments: number } {
  const spoken = items
    .map((item) => (item.text ?? "").trim())
    .filter(Boolean)
    .map((text, index) => adhkarNarrationText(text, adhkarSetSegmentRepetitions(items[index]?.count)));
  return { text: spoken.join(ADHKAR_REPETITION_SEPARATOR), segments: spoken.length };
}

/** The dhikr that can carry a long film on their own, at their full stated count. */
export function adhkarLongFormItems<T extends AdhkarSetItem>(
  items: readonly T[],
  minimumCount: number = ADHKAR_LONG_FORM_MIN_COUNT,
): T[] {
  return items.filter((item) => Math.max(1, Math.trunc(Number(item.count) || 1)) >= minimumCount);
}
