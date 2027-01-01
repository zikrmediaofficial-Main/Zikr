/**
 * Which dhikr a slot films when the pool is small: the one that has rested longest, never the last one used.
 *
 * The adhkar pool is a few dozen dhikr against two films a day, so a repeat is going to happen. The
 * owner's rule, set on 30 December 2026, is not "never repeat" - it is that a repeat three weeks old
 * is invisible and yesterday's is glaring. So a dhikr with no film at all always wins; when every
 * dhikr in the slot has a film, the slot takes the one whose last film is oldest, and only if that
 * film is at least the reuse window old. A slot left empty is the last resort, not the first, and the
 * caller still names it when it happens.
 *
 * The rule lives here rather than inline in the worker because it is a decision with three outcomes
 * and a boundary, and a boundary that only exists inside a 5,000-line job is a boundary nothing can
 * test. The worker passes in the two things only it knows: which film a candidate would become, and
 * whether that dhikr fits the media gate's window.
 *
 * That second answer is a fit rather than a count since 2027-01-01. A dhikr can fail the window from
 * either side - too short to reach the floor, or past the ceiling at every count its own text states -
 * and the slot's own skip record has to be able to say which, or an empty slot reads as a shortage
 * when the truth is that the dhikr is the wrong length.
 */
import { type AdhkarRepetitionFit, type AdhkarWindowRefusal } from "./adhkar-repetition";

export const ADHKAR_SOURCE_REUSE_DAYS = 14;

export type AdhkarReusePick<T> = {
  /** The dhikr to film, or undefined when the slot is left empty. */
  row: T | undefined;
  /** How many times the dhikr is said, as the caller's own estimator decided. */
  repetitions: number;
  /** How many candidates at the head of the rotation already have a film. */
  filmedAtHead: number;
  /** How many candidates cannot become a film inside the window, counted by the reason they cannot. */
  tooShortForFloor: number;
  /** The same count, split by side: which dhikr fell off the floor and which off the ceiling. */
  refusals: Partial<Record<AdhkarWindowRefusal, number>>;
  /** Days since the chosen dhikr was last filmed, or null when it had no film. */
  reusedDays: number | null;
};

export function pickAdhkarWithReuse<T>(
  pool: readonly T[],
  candidates: readonly number[],
  input: {
    /** The film each dhikr would become. */
    filmHash: (row: T) => string;
    /** When that film was last made, keyed by film hash. */
    filmedAt: ReadonlyMap<string, string>;
    /** The count that lands inside the window, or the reason this dhikr has none. */
    repetitionsFor: (row: T) => AdhkarRepetitionFit;
    reuseAfterDays?: number;
    now?: Date;
  },
): AdhkarReusePick<T> {
  const filmed = input.filmedAt;
  let filmedAtHead = 0;
  let tooShortForFloor = 0;
  const refusals: Partial<Record<AdhkarWindowRefusal, number>> = {};
  const refuse = (fit: Extract<AdhkarRepetitionFit, { fits: false }>) => {
    tooShortForFloor += 1;
    refusals[fit.reason] = (refusals[fit.reason] ?? 0) + 1;
  };

  for (const index of candidates) {
    const candidate = pool[index];
    if (!candidate) continue;
    if (filmed.has(input.filmHash(candidate))) {
      filmedAtHead += 1;
      continue;
    }
    const fit = input.repetitionsFor(candidate);
    if (!fit.fits) {
      refuse(fit);
      continue;
    }
    return { row: candidate, repetitions: fit.repetitions, filmedAtHead, tooShortForFloor, refusals, reusedDays: null };
  }

  const reuseAfterDays = input.reuseAfterDays ?? ADHKAR_SOURCE_REUSE_DAYS;
  const now = (input.now ?? new Date()).getTime();
  let best: { row: T; repetitions: number; at: number } | null = null;
  for (const index of candidates) {
    const candidate = pool[index];
    if (!candidate) continue;
    const at = filmed.get(input.filmHash(candidate));
    if (!at) continue;
    const filmedTime = new Date(at).getTime();
    if (!Number.isFinite(filmedTime)) continue;
    if (best && filmedTime >= best.at) continue;
    const fit = input.repetitionsFor(candidate);
    if (!fit.fits) {
      refuse(fit);
      continue;
    }
    best = { row: candidate, repetitions: fit.repetitions, at: filmedTime };
  }
  if (!best) return { row: undefined, repetitions: 1, filmedAtHead, tooShortForFloor, refusals, reusedDays: null };
  const restedDays = Math.floor((now - best.at) / (24 * 60 * 60 * 1000));
  if (restedDays < reuseAfterDays) {
    return { row: undefined, repetitions: 1, filmedAtHead, tooShortForFloor, refusals, reusedDays: null };
  }
  return { row: best.row, repetitions: best.repetitions, filmedAtHead, tooShortForFloor, refusals, reusedDays: restedDays };
}
