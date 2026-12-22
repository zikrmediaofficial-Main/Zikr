/**
 * How many levels a game really has, taken from the same place its runtime takes it.
 *
 * A page must not state a number that no query produced. The shelf used to print
 * KIDS_LEVEL_COUNT for every game - thirty - while the catalogue held thirty numbers per
 * game stored three times and the games themselves could not reach most of them. Then it
 * swung the other way and printed "levels being written" for twelve of fourteen games,
 * while the runtimes of those same games went on labelling every round "n/30". Two
 * numbers, one fact, both on screen.
 *
 * So there are two readers here, and the shelf uses the second:
 *
 *  - `getAuthoredLevelCount` answers for a game whose levels are individually written
 *    (a letter, an obstacle pattern). That is the better number when it exists, because
 *    every level in it was authored on purpose.
 *  - `getRuntimeLevelCount` answers for every other game from the very constant or rule
 *    table its runtime reads to decide when the last level has been reached. It is not a
 *    number copied into this file; each entry imports the source of truth.
 *
 * `getDisplayLevelCount` prefers the authored catalogue and falls back to the runtime, so
 * whatever the shelf prints is what a player will meet. A game that declares no level
 * progression at all still returns null, and the shelf says so rather than borrowing a
 * number.
 */
import { KIDS_LEVEL_COUNT } from "./kids-level-system";
import { LETTER_LAB_LEVEL_COUNT } from "./letter-lab-levels";
import { RUNNER_PATTERN_COUNT } from "./runner-patterns";
import type { GameId } from "./registry";

/** Games whose levels are individually authored rather than generated. */
const AUTHORED_LEVEL_COUNTS: Partial<Record<GameId, number>> = {
  "letter-lab": LETTER_LAB_LEVEL_COUNT,
  "zikr-runner": RUNNER_PATTERN_COUNT,
};

/**
 * The last level each runtime can reach, read from the constant or rules table that
 * runtime itself reads. A game absent from this map makes no level claim.
 */
const RUNTIME_LEVEL_COUNTS: Partial<Record<GameId, number>> = {
  "zikr-runner": RUNNER_PATTERN_COUNT,
  "zikr-memory": KIDS_LEVEL_COUNT,
  "wudu-challenge": KIDS_LEVEL_COUNT,
  "verse-puzzle": KIDS_LEVEL_COUNT,
  "zikr-quiz": KIDS_LEVEL_COUNT,
  "mosque-adventure": KIDS_LEVEL_COUNT,
  "zikr-road": KIDS_LEVEL_COUNT,
  "zikr-jump": KIDS_LEVEL_COUNT,
  "good-deeds": KIDS_LEVEL_COUNT,
  "hilal-fly": KIDS_LEVEL_COUNT,
  "mosque-cleanup": KIDS_LEVEL_COUNT,
  "letter-lab": LETTER_LAB_LEVEL_COUNT,
  "zikr-coloring": KIDS_LEVEL_COUNT,
  // alexandria-taxi is a shift, not a level run: it declares no level count, and the
  // shelf must not invent one for it.
};

/** The number of individually authored levels a game holds, or null when it has none. */
export function getAuthoredLevelCount(gameId: string): number | null {
  const count = AUTHORED_LEVEL_COUNTS[gameId as GameId];
  return typeof count === "number" && count > 0 ? count : null;
}

/** The last level the game's own runtime can reach, or null when it declares none. */
export function getRuntimeLevelCount(gameId: string): number | null {
  const count = RUNTIME_LEVEL_COUNTS[gameId as GameId];
  return typeof count === "number" && count > 0 ? count : null;
}

/**
 * The number the shelf prints: the authored catalogue when there is one, otherwise the
 * count the runtime walks. Null only for a game that makes no level claim.
 */
export function getDisplayLevelCount(gameId: string): number | null {
  return getAuthoredLevelCount(gameId) ?? getRuntimeLevelCount(gameId);
}

/**
 * The shelf's summary line: every stage a child can actually reach across the games that
 * declare levels. It sums what the cards print, so the summary can never disagree with
 * them.
 */
export function getDisplayLevelTotal(gameIds: readonly string[]): number {
  return gameIds.reduce((sum, gameId) => sum + (getDisplayLevelCount(gameId) ?? 0), 0);
}

/** Backwards-compatible name for callers that only need the authored count. */
export const getGameLevelCount = getAuthoredLevelCount;

/** Backwards-compatible name for the authored total. */
export function getAuthoredLevelTotal(): number {
  return Object.values(AUTHORED_LEVEL_COUNTS).reduce(
    (sum, count) => sum + (typeof count === "number" ? count : 0),
    0,
  );
}
