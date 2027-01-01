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
 * How many times this dhikr has to be said to land inside the media gate's window, or why it cannot.
 *
 * The rule answered the floor alone until 2027-01-01, and a floor-only rule has a failure it cannot
 * see: the smallest count that clears 25 seconds is often past the 30-second ceiling, because one
 * repetition is a whole dhikr and the step between counts is that dhikr's own length. A dhikr of 15.9
 * seconds has no count inside 25-30 at all - once is 15.9, twice is 31.8 - and the old rule chose
 * twice, so the film was rendered and the gate refused it at 31.8 and, on a longer dhikr, at 47.6.
 * A rule that answers a window says which side of it a dhikr fell off, and the caller can leave the
 * slot empty with that reason instead of spending a render on a refusal.
 *
 * Null is no longer the only refusal: a dhikr that states no count and is short has nothing to repeat
 * to, and one whose every count clears the floor but not the ceiling has nothing that fits. Both are
 * answered with the reason and the two lengths, so the row can say why.
 */
export type AdhkarWindowRefusal =
  /** The row carries no text to narrate. */
  | "no-text"
  /** Short, and the dhikr states no count, so there is nothing faithful to repeat it to. */
  | "no-stated-count"
  /** Repeated to the dhikr's own full count and still under the floor. */
  | "cannot-reach-floor"
  /** Every count that clears the floor is past the ceiling, so no faithful count fits the window. */
  | "overshoots-ceiling";

export type AdhkarRepetitionFit =
  // `seconds` is optional because a caller can answer "said once" without measuring anything, and under
  // the owner's ruling there is no window left to measure against. A number invented to fill the field
  // would be the same defect as a label that describes the category instead of the text.
  | { fits: true; repetitions: number; seconds?: number; statedCount: number }
  | {
      fits: false;
      reason: AdhkarWindowRefusal;
      statedCount: number;
      /** The film if the dhikr is said once. */
      shortestSeconds: number;
      /** The film at the dhikr's own full count. */
      longestSeconds: number;
    };

/** The dhikr's own count, never invented: absent or unreadable means said once. */
function statedCountOf(statedCount: number | null | undefined): number {
  const stated = typeof statedCount === "number" && Number.isFinite(statedCount) ? Math.trunc(statedCount) : 1;
  return Math.max(1, stated);
}

/** The pause between repetitions, in seconds, at the rate the estimator already uses for those characters. */
const ADHKAR_SEPARATOR_SECONDS = estimatedNarrationSeconds(ADHKAR_REPETITION_SEPARATOR);

/**
 * The count that lands inside the window, or the reason none does.
 *
 * One implementation for both callers - the text estimate and the measured audio - because the two
 * answer the same question and a second copy of this loop would drift the first time either moved.
 */
function fitWindow(input: {
  statedCount: number;
  floorSeconds: number;
  ceilingSeconds: number;
  secondsFor: (repetitions: number) => number;
}): AdhkarRepetitionFit {
  const stated = input.statedCount;
  const floor = Math.max(0, input.floorSeconds);
  const ceiling = Math.max(floor, input.ceilingSeconds);
  const shortest = input.secondsFor(1);
  const longest = input.secondsFor(stated);
  for (let repetitions = 1; repetitions <= stated; repetitions += 1) {
    const seconds = input.secondsFor(repetitions);
    if (seconds >= floor && seconds <= ceiling) {
      return { fits: true, repetitions, seconds, statedCount: stated };
    }
  }
  // Which side it fell off. A dhikr whose shortest film is already over the ceiling is over at every
  // count; one whose longest film is still under the floor never reaches it; and the remaining case is
  // the one the floor-only rule used to take - it clears the floor and steps past the ceiling.
  const reason: AdhkarWindowRefusal =
    shortest > ceiling
      ? "overshoots-ceiling"
      : longest < floor
        ? stated > 1
          ? "cannot-reach-floor"
          : "no-stated-count"
        : "overshoots-ceiling";
  return { fits: false, reason, statedCount: stated, shortestSeconds: shortest, longestSeconds: longest };
}

/** The count for this dhikr's own text, by the estimator the rest of the pipeline uses. */
export function adhkarRepetitionsInWindow(input: {
  text: string;
  statedCount: number | null | undefined;
  floorSeconds: number;
  ceilingSeconds: number;
}): AdhkarRepetitionFit {
  const text = (input.text ?? "").trim();
  const stated = statedCountOf(input.statedCount);
  if (!text) {
    return { fits: false, reason: "no-text", statedCount: stated, shortestSeconds: 0, longestSeconds: 0 };
  }
  return fitWindow({
    statedCount: stated,
    floorSeconds: input.floorSeconds,
    ceilingSeconds: input.ceilingSeconds,
    // The narration string the render will actually speak, separators and all, rather than the text
    // repeated: the separators are part of what the voice reads.
    secondsFor: (repetitions) => estimatedNarrationSeconds(adhkarNarrationText(text, repetitions)),
  });
}

/**
 * The same rule on audio that has been measured rather than estimated.
 *
 * The estimate is a rate applied to characters, and this voice does not keep that rate: the two adhkar
 * films of 23 December read 98 characters in 11.496 seconds and 30 in 3.072, which is 8.5 and 9.8
 * characters a second against the estimator's 11. So a count chosen to sit at 26 estimated seconds can
 * arrive at 35, and the gate then refuses the film for passing a ceiling nothing warned it about. The
 * render measures the narration it was given and asks this function what count the measurement answers.
 */
export function adhkarRepetitionsForSeconds(input: {
  onePassSeconds: number;
  statedCount: number | null | undefined;
  floorSeconds: number;
  ceilingSeconds: number;
}): AdhkarRepetitionFit {
  const onePass = Number(input.onePassSeconds);
  const stated = statedCountOf(input.statedCount);
  if (!Number.isFinite(onePass) || onePass <= 0) {
    return { fits: false, reason: "no-text", statedCount: stated, shortestSeconds: 0, longestSeconds: 0 };
  }
  return fitWindow({
    statedCount: stated,
    floorSeconds: input.floorSeconds,
    ceilingSeconds: input.ceilingSeconds,
    secondsFor: (repetitions) => onePass * repetitions + ADHKAR_SEPARATOR_SECONDS * (repetitions - 1),
  });
}

/** The sentence a person reads when a dhikr cannot become a film inside the window. */
export function adhkarWindowRefusalSentence(input: {
  reason: AdhkarWindowRefusal;
  statedCount: number;
  shortestSeconds: number;
  longestSeconds: number;
  floorSeconds: number;
  ceilingSeconds: number;
}): string {
  const window = `${input.floorSeconds}-${input.ceilingSeconds}`;
  const opening = `لا يمكن توليد هذا الذكر فيلمًا داخل نافذة ${window} ثانية:`;
  const shortest = input.shortestSeconds.toFixed(1);
  const longest = input.longestSeconds.toFixed(1);
  switch (input.reason) {
    case "no-text":
      return `${opening} لا نص له في الصف، فلا شيء يُقرأ.`;
    case "no-stated-count":
      return `${opening} يُقرأ في ${shortest} ثانية، ونصُّه لا يذكر عددًا فلا يُكرَّر: العدد عددُه لا عددُنا، والفتحة تُترك بلا فيلم بدل توليد فيلم يرفضه البوّاب.`;
    case "cannot-reach-floor":
      return `${opening} يُقرأ في ${shortest} ثانية، وبتكراره ${input.statedCount} مرة يبلغ ${longest} ثانية، وهو دون حد الفيلم، فلا تكرار مشروع يبلغه.`;
    case "overshoots-ceiling":
      return input.statedCount > 1
        ? `${opening} يُقرأ في ${shortest} ثانية، وأول تكرار يبلغ حد الفيلم يتجاوزه إلى ${longest} ثانية عند عدده كله، فوق سقف الفيلم.`
        : `${opening} يُقرأ في ${shortest} ثانية، وهو فوق سقف الفيلم في قراءة واحدة، ونصُّه لا يذكر عددًا يُكرَّر به.`;
  }
}

/**
 * A dhikr that cannot become a film inside the window, raised before the render spends an encode.
 *
 * It is an error rather than a returned value because the render's contract is a film or a refusal, and
 * the row should carry one sentence with the numbers in it rather than three retry attempts that measure
 * the same film. The worker treats it as terminal: a dhikr's length does not change between attempts.
 */
export class AdhkarWindowRefusalError extends Error {
  readonly reason: AdhkarWindowRefusal;
  readonly statedCount: number;
  readonly shortestSeconds: number;
  readonly longestSeconds: number;
  readonly floorSeconds: number;
  readonly ceilingSeconds: number;
  constructor(input: {
    reason: AdhkarWindowRefusal;
    statedCount: number;
    shortestSeconds: number;
    longestSeconds: number;
    floorSeconds: number;
    ceilingSeconds: number;
  }) {
    super(adhkarWindowRefusalSentence(input));
    this.name = "AdhkarWindowRefusalError";
    this.reason = input.reason;
    this.statedCount = input.statedCount;
    this.shortestSeconds = input.shortestSeconds;
    this.longestSeconds = input.longestSeconds;
    this.floorSeconds = input.floorSeconds;
    this.ceilingSeconds = input.ceilingSeconds;
  }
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
