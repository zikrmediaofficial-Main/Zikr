/**
 * How many levels a game really has, taken from its catalogue.
 *
 * A page must not state a number that no query produced. The shelf used to print
 * KIDS_LEVEL_COUNT for every game - thirty - while the catalogue held thirty numbers per
 * game stored three times and the games themselves could not reach most of them. This
 * reads the authored catalogue instead, and returns null for a game whose levels have
 * not been written yet, so the shelf can say that rather than borrow a number.
 */
import { LETTER_LAB_LEVEL_COUNT } from "./letter-lab-levels";
import { RUNNER_PATTERN_COUNT } from "./runner-patterns";

const AUTHORED_LEVEL_COUNTS: Record<string, number> = {
  "letter-lab": LETTER_LAB_LEVEL_COUNT,
  "zikr-runner": RUNNER_PATTERN_COUNT,
};

/** The number of levels a game's catalogue holds, or null when it has none yet. */
export function getGameLevelCount(gameId: string): number | null {
  const count = AUTHORED_LEVEL_COUNTS[gameId];
  return typeof count === "number" && count > 0 ? count : null;
}

/** Every level authored across the catalogue, for the shelf's summary line. */
export function getAuthoredLevelTotal(): number {
  return Object.values(AUTHORED_LEVEL_COUNTS).reduce((sum, count) => sum + count, 0);
}
