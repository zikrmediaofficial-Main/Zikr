import assert from "node:assert/strict";
import { quizLevelCountFor, questionsForLevel } from "../../src/lib/games/quiz-progression";

/**
 * The card and the game must state the same number.
 *
 * The quiz declares how many levels it can produce, and the run has to end there rather than at
 * the shared thirty-level constant: a card promising seven levels while the game runs thirty
 * means twenty-three levels that re-ask questions already answered.
 *
 * The assertions below are relationships, not the numbers of the day: whatever the pool is, the
 * levels it produces must not ask more questions than the pool holds, harder must not mean more
 * levels, and every level must ask at least the four questions the game requires to be a level.
 */

const difficulties = ["easy", "normal", "hard"] as const;
const pools = [8, 12, 20, 52, 53, 100];

for (const pool of pools) {
  for (const difficulty of difficulties) {
    const levels = quizLevelCountFor(difficulty, pool, 30);
    assert.ok(levels >= 1, `a pool of ${pool} must produce at least one level on ${difficulty}`);

    let asked = 0;
    for (let level = 0; level < levels; level += 1) {
      const questions = questionsForLevel(difficulty, level, pool);
      assert.ok(questions >= 4, `every level asks at least four questions (${difficulty}, level ${level + 1})`);
      assert.ok(questions <= pool, `a level cannot ask more questions than the pool holds (${difficulty})`);
      asked += questions;
    }
    assert.ok(
      asked >= pool,
      `the levels a run produces must cover the whole pool on ${difficulty}: asked ${asked} of ${pool}`,
    );

    // One level fewer must NOT already cover the pool, otherwise the count is one too many.
    if (levels > 1) {
      let askedBefore = 0;
      for (let level = 0; level < levels - 1; level += 1) {
        askedBefore += questionsForLevel(difficulty, level, pool);
      }
      assert.ok(
        askedBefore < pool,
        `the count is one too high on ${difficulty}: ${levels - 1} levels already cover ${askedBefore} of ${pool}`,
      );
    }
  }
}

// Harder must never produce more levels than easier at the same pool: the per-level goal only
// grows with difficulty, so the pool is exhausted sooner or at the same time.
for (const pool of pools) {
  const easy = quizLevelCountFor("easy", pool, 30);
  const normal = quizLevelCountFor("normal", pool, 30);
  const hard = quizLevelCountFor("hard", pool, 30);
  assert.ok(easy >= normal && normal >= hard, `levels must not grow with difficulty (pool ${pool}): ${easy}/${normal}/${hard}`);
}

// The shared cap is a cap, not a target.
assert.equal(quizLevelCountFor("normal", 10000, 30), 30, "a huge pool still stops at the shared cap");

console.log("kids-quiz-progression: the run ends where the card says it ends, across six pool sizes");
