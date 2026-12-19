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
const AUTHORED_LEVEL_COUNTS: Record<string, number> = {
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
