/**
 * How long an episode must be: a floor as well as a ceiling.
 *
 * Every duration contract in this repository used to be a ceiling. The Layl programme is the clear
 * case: `LAYL_MAX_DURATION_SECONDS` and `LAYL_MAX_NARRATION_WORDS` bound how long an episode may run,
 * and its contract test asserts that bound and a safety margin under it - so an episode of any length
 * at all passes, as long as it is not too long. Measured on 22 December 2026, all eight Layl scripts
 * run 85 to 107 seconds at the programme's own 90 words a minute, on a programme called "دقيقتين مع
 * ليل" that the owner's rule says is at least two minutes. Nothing failed, because nothing was
 * asking.
 *
 * A ceiling answers "does this fit the slot". It does not answer "is this a film". Those are two
 * questions and a contract that asks one of them will happily ship a one-minute episode.
 *
 * So the floor is stated here once, with the rate it is measured at, and both numbers are used by the
 * tests rather than carried separately in each file. The rate is the programme's own: 90 words a
 * minute, which is what `layl-program-contract` already divides by.
 */

/** The owner's rule, since 22 December 2026: every episode of every series is at least two minutes. */
export const MIN_EPISODE_DURATION_SECONDS = 120;

/**
 * The narration rate every duration in this repository is measured at.
 *
 * It is a measurement assumption, not a target: at 140 words a minute the same script runs a third
 * shorter, so anything checked at the faster rate is checked against a film nobody will hear. The
 * programmes already use 90 (see the Layl contract test), and a floor is only meaningful at the rate
 * the script is actually spoken at.
 */
export const NARRATION_WORDS_PER_MINUTE = 90;

export function countNarrationWords(value: string): number {
  return value.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
}

/** How many seconds a narration of `words` runs, at the programme rate. */
export function narrationSeconds(words: number): number {
  if (!Number.isFinite(words) || words < 0) return 0;
  return (words / NARRATION_WORDS_PER_MINUTE) * 60;
}

export type EpisodeDurationProblem =
  | { kind: "under-floor"; label: string; seconds: number; floorSeconds: number }
  | { kind: "over-ceiling"; label: string; seconds: number; ceilingSeconds: number }
  | { kind: "declared-mismatch"; label: string; declaredSeconds: number; measuredSeconds: number }
  | { kind: "declared-under-floor"; label: string; declaredSeconds: number; floorSeconds: number };

/**
 * Check one episode against both ends of its contract.
 *
 * `declaredSeconds` is optional and only checked when a file states one: a file that declares a
 * target the script cannot fill is the same defect as a script that is too short, and it is worse to
 * read, because the number in the front matter looks like a measurement.
 *
 * The declared/measured tolerance is deliberately generous - 20% - because a duration estimate for a
 * script with pauses in it is an estimate. It is not generous enough to hide a script that is half the
 * length it claims.
 */
export function checkEpisodeDuration(input: {
  label: string;
  narrationWords: number;
  ceilingSeconds: number;
  declaredSeconds?: number | null;
  floorSeconds?: number;
}): EpisodeDurationProblem[] {
  const floorSeconds = input.floorSeconds ?? MIN_EPISODE_DURATION_SECONDS;
  const measured = narrationSeconds(input.narrationWords);
  const problems: EpisodeDurationProblem[] = [];
  if (measured < floorSeconds) {
    problems.push({ kind: "under-floor", label: input.label, seconds: measured, floorSeconds });
  }
  if (measured > input.ceilingSeconds) {
    problems.push({ kind: "over-ceiling", label: input.label, seconds: measured, ceilingSeconds: input.ceilingSeconds });
  }
  if (typeof input.declaredSeconds === "number" && Number.isFinite(input.declaredSeconds)) {
    if (input.declaredSeconds < floorSeconds) {
      problems.push({
        kind: "declared-under-floor",
        label: input.label,
        declaredSeconds: input.declaredSeconds,
        floorSeconds,
      });
    }
    const tolerance = Math.max(1, measured * 0.2);
    if (Math.abs(input.declaredSeconds - measured) > tolerance) {
      problems.push({
        kind: "declared-mismatch",
        label: input.label,
        declaredSeconds: input.declaredSeconds,
        measuredSeconds: measured,
      });
    }
  }
  return problems;
}

/** One line per problem, for a test's failure message. */
export function describeDurationProblems(problems: readonly EpisodeDurationProblem[]): string {
  return problems
    .map((problem) => {
      switch (problem.kind) {
        case "under-floor":
          return `${problem.label}: ${problem.seconds.toFixed(0)}s of narration, under the ${problem.floorSeconds}s floor`;
        case "over-ceiling":
          return `${problem.label}: ${problem.seconds.toFixed(0)}s of narration, over the ${problem.ceilingSeconds}s ceiling`;
        case "declared-under-floor":
          return `${problem.label}: declares ${problem.declaredSeconds}s, under the ${problem.floorSeconds}s floor`;
        case "declared-mismatch":
          return `${problem.label}: declares ${problem.declaredSeconds}s but its script measures ${problem.measuredSeconds.toFixed(0)}s`;
      }
    })
    .join("\n  ");
}
