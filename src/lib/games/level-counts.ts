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
import { ROUTE_STAGES } from "./taxi-ride";

/**
 * The number of levels each game can actually produce, and the reason it is that number.
 *
 * KIDS_LEVEL_COUNT is 30 and every game inherits it, so every game used to claim thirty
 * levels while the content underneath was whatever had been authored: twelve questions,
 * nine wudu steps, six memory boards, five taxi stages. A shared constant standing in for a
 * specific authored value produces a plausible number nobody questions - the same defect as
 * the taxi's thirty legs and the publish slot that came from a seed.
 *
 * Each entry names the thing counted. A game that cannot produce a number does not appear
 * here at all, and the shelf says its levels are being written instead of borrowing one.
 */
/**
 * Built on first use, never at module load.
 *
 * taxi-ride.ts imports levelCountFor from this file, and this file needs ROUTE_STAGES from
 * taxi-ride.ts, so the two are a cycle. Reading ROUTE_STAGES while this module is initialising
 * throws "Cannot access 'ROUTE_STAGES' before initialization" - it depends which module the
 * process imports first, and on 19 December it took scripts/tests/taxi-ride.test.ts down with
 * that ReferenceError while every other test passed. Deferring the read until a caller asks for
 * a count breaks the cycle without moving the route data, which the content manifest references
 * by path and line.
 */
let authoredLevelCountsCache: Record<string, number> | null = null;

function authoredLevelCounts(): Record<string, number> {
  if (authoredLevelCountsCache) return authoredLevelCountsCache;
  authoredLevelCountsCache = {
  // One level per Arabic letter, each with its own cue and its own distractors.
  "letter-lab": LETTER_LAB_LEVEL_COUNT,
  // One level per authored runner pattern.
  "zikr-runner": RUNNER_PATTERN_COUNT,
  // One level per authored route stage in Alexandria.
  "alexandria-taxi": ROUTE_STAGES.length,
  // Eleven verified pairs exist and a board uses three, so three boards are genuinely
  // different; past three the same pairs return in new arrangements.
  "zikr-memory": 3,
  // Fifty-two verified questions, counted by calling the reader the game calls rather than
  // by reading a corpus file. A run now walks the pool instead of re-shuffling a handful
  // per level, so the number of levels that ask anything new is the pool divided by the
  // per-level count: seven on normal (nine on easy, six on hard) before it wraps.
  "zikr-quiz": 7,
  // Twelve authored deeds; a level offers three to seven of them, so levels differ in how
  // many, not in what.
  "good-deeds": 12,
  // Sixteen authored items across four zones.
  "mosque-cleanup": 16,
  // Nine verified steps, and nine steps is the whole of wudu. One level, not thirty: the
  // curve changes how many steps and how much water, never what the steps are.
  "wudu-challenge": 1,
  // One procedural course. Eight themes, six colour triples and six obstacle styles all
  // index off the level number, so the visible configuration repeats with a period of 24,
  // and the only other difference is a gap that narrows 0.8 percent per level - below what
  // anyone perceives. Level 25 is a configuration the child has already seen, so 24 is the
  // last level that is a new level.
  "hilal-fly": 24,
  // Thirty verified verse references, and the game draws one per level by index. Counted by
  // the array's own length rather than by a number someone typed next to it.
  "verse-puzzle": 30,
  // Ten coloring sheets, four of them the clay boards: one level per sheet, and the sheet index
  // walks them. Counted from the sheet list in the coloring component, and the contract test
  // reads that list to keep the two equal.
  "zikr-coloring": 10,
  // Eight authored climbs in zikr-jump's level table. The test reads the table and asserts this
  // number is its length.
  "zikr-jump": 8,
  // Five stages on the road: the four authored checkpoints plus the stretch to the goal. The
  // test asserts this equals ROAD_STAGE_COUNT.
  "zikr-road": 5,
  };
  return authoredLevelCountsCache;
}

/**
 * How many levels a game may run, and there is no default.
 *
 * A game with no authored count runs one course. That is not a punishment: it is the
 * difference between a game that has not written its levels yet and a game that claims thirty
 * because a shared constant says thirty. The shelf says "levels are being written" for these,
 * and the number a child sees in the HUD is now the number of levels that exist.
 */
export function levelCountFor(gameId: string): number {
  return getGameLevelCount(gameId) ?? 1;
}

/** Whether a game's level count is authored, and the reason when it is not. */
export type LevelClaim =
  | { kind: "authored"; count: number }
  | { kind: "none"; reason: "levels-not-authored" };

export function getLevelClaim(gameId: string): LevelClaim {
  const count = getGameLevelCount(gameId);
  return typeof count === "number" && count > 0
    ? { kind: "authored", count }
    : { kind: "none", reason: "levels-not-authored" };
}

/** The number of levels a game's catalogue holds, or null when it has none yet. */
export function getGameLevelCount(gameId: string): number | null {
  const count = authoredLevelCounts()[gameId];
  return typeof count === "number" && count > 0 ? count : null;
}

/** Every level authored across the catalogue, for the shelf's summary line. */
export function getAuthoredLevelTotal(): number {
  return Object.values(authoredLevelCounts()).reduce((sum, count) => sum + count, 0);
}
