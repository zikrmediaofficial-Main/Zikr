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
