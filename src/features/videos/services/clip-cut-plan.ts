/**
 * Where a film is cut into clips.
 *
 * A clip is one unit of a film - one verse, one adhkar item, one scene - and the two ends of the clip
 * are where that unit starts and stops. The film already says where its units are: it draws a card per
 * page, and the card changes at a known second. The audio says where it is safe to cut: a cut belongs in
 * the quiet between two spoken units, never inside a word.
 *
 * So a cut is made where those two agree. Each card change is snapped to the quietest 20 ms within a
 * second of it, which is the shortest silence the ear treats as a break. Measured on the trial film,
 * every card change had a quiet point within a second of it, and the eleven cuts landed on the ten
 * card boundaries plus the film's own end.
 *
 * The plan is pure: it takes the film's measured card changes, its measured audio envelope and the page
 * plan the renderer already built, and returns the windows. No ffmpeg, no database, no clock, so the
 * same film always cuts the same way and the numbers can be asserted in a test.
 */

export type ClipCutInput = {
  /** The film's measured length in seconds. */
  durationSeconds: number;
  /**
   * Every point at which the picture's card changes, in order, from the first card appearing to the
   * film's own end: `totalCards + 1` entries. Entry 0 is the first card fading in, entry k is the change
   * to card k+1, and the last entry is where the final card leaves the frame - which is where the last
   * clip ends, because the film's tail is that card's fade, not speech.
   */
  cardChangesSeconds: readonly number[];
  /**
   * The film's audio as consecutive 20 ms RMS windows from t=0. Only the values near a card change are
   * read, so a caller may pass the whole track or only the windows around the cuts.
   */
  envelope: readonly number[];
  /**
   * Cards per unit, in order: the page plan's `pageAyahs` grouped by the unit each page belongs to.
   * A long verse drawn over three pages is one unit of three cards, and stays one clip.
   */
  unitCardCounts: readonly number[];
  /** A clip shorter than this is not a clip: it is a fragment. Default 8 s. */
  minClipSeconds?: number;
  /** A clip longer than this is refused rather than published. Default 90 s, the Reels API ceiling. */
  maxClipSeconds?: number;
  /** How far from a card change a cut may move to find silence. Default 1 s. */
  searchSeconds?: number;
  /** The hard limit on that move, so a cut never drifts to the neighbouring unit. Default 1.2 s. */
  clampSeconds?: number;
  /** The width of one envelope window, in seconds. Default 0.02 s (20 ms). */
  windowSeconds?: number;
};

export type ClipCutWindow = {
  /** The unit this clip is, in the film's own order. */
  unitIndex: number;
  /** Which card of the film opens the clip, 1-based. */
  firstCard: number;
  /** The card change this cut was snapped from, in seconds. */
  cardChangeSeconds: number;
  startSeconds: number;
  endSeconds: number;
  durationSeconds: number;
  /** How far the cut moved off the card change to land on silence. Negative is earlier. */
  driftSeconds: number;
};

export type ClipCutRefusal = {
  unitIndex: number | null;
  reason: string;
  detail: string;
};

export type ClipCutPlan = {
  clips: ClipCutWindow[];
  refusals: ClipCutRefusal[];
  /** Seconds of the film kept across the clips. */
  keptSeconds: number;
  /** Seconds dropped, which is the pauses at the cuts plus any refused unit. */
  droppedSeconds: number;
};

const DEFAULTS = {
  minClipSeconds: 8,
  maxClipSeconds: 90,
  searchSeconds: 1,
  clampSeconds: 1.2,
  windowSeconds: 0.02,
} as const;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * The quietest point within `searchSeconds` of a card change.
 *
 * The minimum alone is a single 20 ms window, which can sit on one sample of one pause. The cut goes at
 * the centre of the run of windows that are within twice the minimum: that is the middle of the silence,
 * so a little jitter either way is still silence, and the clip keeps as much of its own audio as the gap
 * allows.
 */
export function snapToSilence(input: {
  atSeconds: number;
  envelope: readonly number[];
  windowSeconds: number;
  searchSeconds: number;
  clampSeconds: number;
  durationSeconds: number;
}): { cutSeconds: number; driftSeconds: number } {
  const { atSeconds, envelope, windowSeconds, searchSeconds, clampSeconds, durationSeconds } = input;
  const indexOf = (seconds: number) => Math.round(seconds / windowSeconds);
  const from = Math.max(0, indexOf(atSeconds - searchSeconds));
  const to = Math.min(envelope.length - 1, indexOf(atSeconds + searchSeconds));
  if (to < from || envelope.length === 0) {
    return { cutSeconds: round2(atSeconds), driftSeconds: 0 };
  }
  let minimum = Number.POSITIVE_INFINITY;
  let minimumIndex = from;
  for (let index = from; index <= to; index += 1) {
    if (envelope[index] < minimum) {
      minimum = envelope[index];
      minimumIndex = index;
    }
  }
  // The run of near-silence around that window, so the cut lands in the middle of the gap.
  const threshold = minimum <= 0 ? Number.EPSILON : minimum * 2;
  let runFrom = minimumIndex;
  let runTo = minimumIndex;
  while (runFrom > from && envelope[runFrom - 1] <= threshold) runFrom -= 1;
  while (runTo < to && envelope[runTo + 1] <= threshold) runTo += 1;
  const centre = ((runFrom + runTo) / 2) * windowSeconds;
  const clamped = Math.min(
    Math.max(centre, atSeconds - clampSeconds),
    Math.min(atSeconds + clampSeconds, durationSeconds),
  );
  const cutSeconds = round2(Math.max(0, clamped));
  return { cutSeconds, driftSeconds: round2(cutSeconds - atSeconds) };
}

/**
 * The windows a film cuts into.
 *
 * Boundaries are the card changes that open a unit, snapped to silence, plus the film's own start and the
 * last card change. The film's opening card is at t=0, so the first clip starts at 0 and keeps the film's
 * opening silence: trimming it would make the first clip the only one without its card's breath.
 */
export function planFilmClipCuts(input: ClipCutInput): ClipCutPlan {
  const windowSeconds = input.windowSeconds ?? DEFAULTS.windowSeconds;
  const searchSeconds = input.searchSeconds ?? DEFAULTS.searchSeconds;
  const clampSeconds = input.clampSeconds ?? DEFAULTS.clampSeconds;
  const minClipSeconds = input.minClipSeconds ?? DEFAULTS.minClipSeconds;
  const maxClipSeconds = input.maxClipSeconds ?? DEFAULTS.maxClipSeconds;
  const refusals: ClipCutRefusal[] = [];
  const clips: ClipCutWindow[] = [];

  const unitCount = input.unitCardCounts.length;
  const totalCards = input.unitCardCounts.reduce((sum, count) => sum + count, 0);
  if (unitCount === 0) {
    return {
      clips: [],
      refusals: [{ unitIndex: null, reason: "no_units", detail: "The film carries no pages, so it has no units to clip." }],
      keptSeconds: 0,
      droppedSeconds: round2(input.durationSeconds),
    };
  }
  if (totalCards + 1 !== input.cardChangesSeconds.length) {
    return {
      clips: [],
      refusals: [
        {
          unitIndex: null,
          reason: "cards_do_not_match_plan",
          detail:
            "The page plan describes " + totalCards + " cards, which is " + (totalCards + 1) +
            " picture boundaries, and the film shows " + input.cardChangesSeconds.length +
            "; one of the two is wrong and neither is guessed.",
        },
      ],
      keptSeconds: 0,
      droppedSeconds: round2(input.durationSeconds),
    };
  }

  // The boundary that opens each unit, and the boundary that closes the last one.
  const boundaries: number[] = [0];
  let cardsSeen = 0;
  for (let unitIndex = 0; unitIndex < unitCount; unitIndex += 1) {
    cardsSeen += input.unitCardCounts[unitIndex];
    // Entry k is the change to card k+1, so the boundary after `cardsSeen` cards is entry `cardsSeen`.
    const cardChangeSeconds = input.cardChangesSeconds[cardsSeen];
    if (!Number.isFinite(cardChangeSeconds)) {
      return {
        clips: [],
        refusals: [
          {
            unitIndex,
            reason: "missing_card_change",
            detail: "The film's card " + (cardsSeen + 1) + " has no measured change time, so the cut after unit " + (unitIndex + 1) + " has no anchor.",
          },
        ],
        keptSeconds: 0,
        droppedSeconds: round2(input.durationSeconds),
      };
    }
    const snapped = snapToSilence({
      atSeconds: cardChangeSeconds,
      envelope: input.envelope,
      windowSeconds,
      searchSeconds,
      clampSeconds,
      durationSeconds: input.durationSeconds,
    });
    boundaries.push(snapped.cutSeconds);
  }

  // A boundary that does not move forward would make a zero-length clip; say so rather than emit one.
  for (let index = 1; index < boundaries.length; index += 1) {
    if (boundaries[index] <= boundaries[index - 1]) {
      return {
        clips: [],
        refusals: [
          {
            unitIndex: index - 1,
            reason: "boundaries_not_increasing",
            detail:
              "Cut " + index + " landed at " + boundaries[index] + " s, at or before the cut before it (" +
              boundaries[index - 1] + " s). The film's cards are closer together than the silence search allows.",
          },
        ],
        keptSeconds: 0,
        droppedSeconds: round2(input.durationSeconds),
      };
    }
  }

  let firstCard = 1;
  for (let unitIndex = 0; unitIndex < unitCount; unitIndex += 1) {
    const startSeconds = boundaries[unitIndex];
    const endSeconds = boundaries[unitIndex + 1];
    const durationSeconds = round2(endSeconds - startSeconds);
    const cardChangeSeconds = input.cardChangesSeconds[
      input.unitCardCounts.slice(0, unitIndex + 1).reduce((sum, count) => sum + count, 0)
    ];
    if (durationSeconds > maxClipSeconds) {
      refusals.push({
        unitIndex,
        reason: "unit_too_long",
        detail:
          "Unit " + (unitIndex + 1) + " runs " + durationSeconds + " s, over the " + maxClipSeconds +
          " s ceiling a Reel accepts. A unit that long is two units in the film's own text and has to be cut there, not here.",
      });
    } else if (durationSeconds < minClipSeconds) {
      refusals.push({
        unitIndex,
        reason: "unit_too_short",
        detail:
          "Unit " + (unitIndex + 1) + " runs " + durationSeconds + " s, under the " + minClipSeconds +
          " s floor. Merging it into a neighbour would put two units' words in one clip, which is not what the clip is.",
      });
    } else {
      clips.push({
        unitIndex,
        firstCard,
        cardChangeSeconds,
        startSeconds,
        endSeconds,
        durationSeconds,
        driftSeconds: round2(endSeconds - cardChangeSeconds),
      });
    }
    firstCard += input.unitCardCounts[unitIndex];
  }

  const keptSeconds = round2(clips.reduce((sum, clip) => sum + clip.durationSeconds, 0));
  return {
    clips,
    refusals,
    keptSeconds,
    droppedSeconds: round2(input.durationSeconds - keptSeconds),
  };
}
