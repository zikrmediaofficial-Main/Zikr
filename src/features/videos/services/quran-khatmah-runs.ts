/**
 * A khatmah unit that is a run of whole surahs, because a short chapter is not a film.
 *
 * Al-Ikhlas is 25.4 seconds and Al-Kawthar 26.6. The floor is a minute, so neither can be a film on its own,
 * and refusing them is not an option - they are mushaf, they are in the plan, and padding them or slowing the
 * recitation would be a lie about how the Quran sounds. The answer is the one a reader already meets: the next
 * surah in the mushaf comes with it, and the next after that if it is still short, until the unit clears the
 * floor. Never a selection, never a jump: adjacent chapters, in mushaf order.
 *
 * The grouping is the MINIMUM that clears the floor. Two short surahs that come to 65 seconds are a unit of
 * two, not of three, even though the third is adjacent - a plan that grouped everything adjacent would walk
 * the mushaf in a handful of enormous films and stop being a plan.
 *
 * A run that reaches the end of the mushaf without clearing the floor is returned with its measured length
 * rather than dropped: the caller can mark it, and a unit that silently vanished from a partition is how a
 * plan stops covering every ayah exactly once.
 */

export type KhatmahSurahRun = {
  /** The surahs in this unit, in mushaf order. Always contiguous: surahs[i + 1] === surahs[i] + 1. */
  surahs: number[];
  /** The measured recitation of the run, from the bundled recordings. */
  seconds: number;
  /**
   * Why this run is the size it is. A bare boolean was not enough: a unit of one because the chapter is long
   * enough, and a unit of one because there is no recording to measure, look identical in a list and mean
   * opposite things - one is a film, the other cannot be filmed at all and is an exception to the owner's
   * "never under a minute" that he never agreed to.
   */
  reason:
    | { kind: "clears-floor" }
    | { kind: "no-bundled-recording" }
    | { kind: "short-cannot-extend"; seconds: number };
};

/**
 * Walks `surahIds` (mushaf order, contiguous or not) and groups them into the fewest, smallest runs that
 * each clear the floor. `durationSecondsOf` returns the chapter's own recitation length, or null when the
 * chapter has no bundled recording - a chapter that cannot be measured is kept as a unit of one rather than
 * merged on a guess.
 */
export function planKhatmahSurahRuns(input: {
  surahIds: readonly number[];
  durationSecondsOf: (surahId: number) => number | null;
  floorSeconds: number;
  /**
   * How far under the floor a run may come and still be a film: the renderer holds the last frame to reach
   * it. Zero means the recitation itself must clear the floor.
   */
  tailHoldSeconds?: number;
}): KhatmahSurahRun[] {
  const { surahIds, durationSecondsOf, floorSeconds } = input;
  const reach = floorSeconds - Math.max(0, input.tailHoldSeconds ?? 0);
  const runs: KhatmahSurahRun[] = [];
  let index = 0;
  while (index < surahIds.length) {
    const surahs: number[] = [];
    let seconds = 0;
    while (index < surahIds.length) {
      const surahId = surahIds[index];
      const measured = durationSecondsOf(surahId);
      if (measured === null) {
        // No recording to measure: this chapter stands alone, and the plan says so by leaving it a unit of
        // one rather than by pretending the next chapter's seconds are its own.
        if (surahs.length === 0) {
          surahs.push(surahId);
          index += 1;
        }
        break;
      }
      surahs.push(surahId);
      seconds += measured;
      index += 1;
      if (seconds >= reach) break;
    }
    // The reason is about the run's OWN chapters, not about why it stopped: a measured chapter that ran out
    // of neighbours is short, not unrecorded, and calling it "no recording" would hide a real bundled surah
    // behind a missing one. Caught by running this over the real manifest: Al-Fatiha is 58.8 seconds and its
    // neighbour has no recording, and the first version of this function labelled Al-Fatiha itself unrecorded.
    const ownChaptersUnmeasured = seconds === 0 && surahs.length > 0;
    const reason: KhatmahSurahRun["reason"] = ownChaptersUnmeasured
      ? { kind: "no-bundled-recording" }
      : seconds >= reach
        ? { kind: "clears-floor" }
        : { kind: "short-cannot-extend", seconds };
    runs.push({ surahs, seconds, reason });
  }
  return runs;
}

/** The runs that are an exception to the one-minute rule, with the reason they are one. */
export function khatmahExceptions(runs: readonly KhatmahSurahRun[]): KhatmahSurahRun[] {
  return runs.filter((run) => run.reason.kind !== "clears-floor");
}

/**
 * Why this run may not become a film, or null when it may.
 *
 * The plan already knows which runs are exceptions - that is what `reason` is for - and until now nothing
 * downstream read it. A run marked `no-bundled-recording` or `short-cannot-extend` was returned by the
 * planner, and because a whole chapter has no floor at the render and the approval gate measures a quran
 * chapter against the ceiling alone, such a run would ship at whatever length it happened to have. So the
 * plan's own admission of failure was the one thing nobody acted on, and a 26-second run of short surahs
 * would have published under a one-minute rule with every check green.
 *
 * This is the enforcement point that exists, so it lives here: a caller that turns runs into requests asks
 * this first, and a refused run is recorded with the sentence below instead of becoming a film. It does not
 * re-group anything - the grouping is the plan's decision, and a run that cannot reach the floor is refused
 * as it stands rather than merged with a neighbour to make the number work.
 *
 * The length is re-checked here as well as read from `reason`, because a plan built with a different floor
 * would otherwise carry a `clears-floor` label that the floor in force does not agree with.
 */
export function khatmahRunRefusal(
  run: KhatmahSurahRun,
  floorSeconds: number,
  tailHoldSeconds = 0,
): string | null {
  const reach = Math.max(0, floorSeconds - Math.max(0, tailHoldSeconds));
  if (run.reason.kind === "no-bundled-recording") {
    return (
      "this run has no bundled recording, so its recitation length cannot be measured and nothing can show " +
      "that a film of it would reach the " + floorSeconds + "s floor. It is left unfilmed rather than filmed at a length nobody measured."
    );
  }
  if (run.seconds + 1e-9 < reach) {
    return (
      "this run is " + run.seconds.toFixed(1) + "s of recitation against a " + floorSeconds + "s floor and cannot be " +
      "extended - it reached the end of the mushaf without clearing it" +
      (run.reason.kind === "short-cannot-extend" ? "" : " (the plan labelled it otherwise, so the floor in force is the one applied)") +
      ". It is refused rather than published short."
    );
  }
  return null;
}

/** The plan, split into the runs that may become films and the ones that may not, with the reason kept. */
export function partitionKhatmahRuns(
  runs: readonly KhatmahSurahRun[],
  floorSeconds: number,
  tailHoldSeconds = 0,
): { filmable: KhatmahSurahRun[]; refused: { run: KhatmahSurahRun; why: string }[] } {
  const filmable: KhatmahSurahRun[] = [];
  const refused: { run: KhatmahSurahRun; why: string }[] = [];
  for (const run of runs) {
    const why = khatmahRunRefusal(run, floorSeconds, tailHoldSeconds);
    if (why) refused.push({ run, why });
    else filmable.push(run);
  }
  return { filmable, refused };
}

/** True when every run is contiguous and ascending by exactly one - the invariant the database CHECK enforces. */
export function khatmahRunIsContiguous(run: KhatmahSurahRun): boolean {
  return run.surahs.every((surahId, index) => index === 0 || surahId === run.surahs[index - 1] + 1);
}

/**
 * The names a film's title and description carry: every surah in the run, in order. A viewer hearing three
 * surahs and reading one name has been misled about what they are listening to.
 */
export function khatmahRunTitleParts(run: KhatmahSurahRun, nameOf: (surahId: number) => string): string[] {
  return run.surahs.map((surahId) => nameOf(surahId));
}
