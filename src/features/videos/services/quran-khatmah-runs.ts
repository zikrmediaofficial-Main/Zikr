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
