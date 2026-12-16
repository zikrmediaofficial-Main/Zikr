/**
 * Zikr-runner's level catalogue: twelve obstacle patterns, not thirty pacing profiles.
 *
 * The unit of a level here is an obstacle pattern. The engine today has no pattern
 * vocabulary at all: it spawns hazards on a timer divided by a hazard multiplier and
 * stars on a timer derived from `pattern % 4`. So a level differs from its neighbour in
 * pace, density and star cadence, which is why the old catalogue's ninety levels were
 * ninety copies of one road at different speeds.
 *
 * Twelve is the count because twelve is how many lane sequences this engine can be made
 * to render differently without new mechanics. If a thirteenth is added the number
 * becomes thirteen, in the catalogue and on the shelf.
 *
 * There are no lanes in this game: the player stays at one x and jumps, so a pattern is
 * a rhythm of gaps and star heights rather than a path across the road. The spawner
 * reads `gaps`, `variantMix` and `starHeights` from this file, walking each in order and
 * repeating, which is what makes one level different from the next.
 *
 * Edit level-catalog.data.json, never this file; then run
 * `node scripts/generate-kids-level-catalog.mjs`.
 */
import catalog from "./level-catalog.data.json";

export type RunnerPattern = {
  id: string;
  index: number;
  patternId: string;
  titleAr: string;
  titleEn: string;
  cueAr: string;
  cueEn: string;
  objectiveAr: string;
  objectiveEn: string;
  /** What the child is meant to learn, in one line. */
  learningAr: string;
  learningEn: string;
  /** Gap multipliers between gates, walked in order and repeated. */
  gaps: number[];
  /** Share of each obstacle shape, summing to 1. */
  variantMix: { box: number; cone: number; stone: number };
  /** Where each star sits, 0 low and 1 high, walked in order and repeated. */
  starHeights: number[];
  starCadenceMultiplier: number;
};

const runner = catalog.games.find(game => game.game === "zikr-runner");

export const RUNNER_PATTERNS = (runner?.levels ?? []) as RunnerPattern[];

export const RUNNER_PATTERN_COUNT = RUNNER_PATTERNS.length;

export function getRunnerPattern(index: number): RunnerPattern {
  const safe = Math.max(0, Math.min(RUNNER_PATTERN_COUNT - 1, Math.floor(index)));
  return RUNNER_PATTERNS[safe];
}
