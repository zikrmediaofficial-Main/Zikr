import assert from "node:assert/strict";
import { GAME_REGISTRY, type GameDifficulty, type GameId } from "../../src/lib/games/registry";
import { KIDS_LEVEL_COUNT } from "../../src/lib/games/kids-level-system";
import { getGameLevelCount } from "../../src/lib/games/level-counts";
import {
  ACTION_GAME_RUNTIMES,
  PRESSURE_SPECS,
  getLevelPressure,
  hasPressureSpec,
} from "../../src/lib/games/level-pressure";

/**
 * The set's distinctness is a rule, not a matter of taste, so it is checked here
 * rather than described in a document nobody runs.
 *
 * What this holds:
 *   - every registered game says what it spends, or is named as an action game
 *     whose scarcity is spatial and lives in its own rules;
 *   - no two learning games spend the same thing in the same shape;
 *   - every curve is monotonic and clamped, so level 30 asks for more than
 *     level 1 and no level is impossible;
 *   - a game that can end a level always allows at least one mistake, because a
 *     child who cannot make a single mistake is being tested, not taught.
 */

const difficulties: GameDifficulty[] = ["easy", "normal", "hard"];
const registeredIds = Object.keys(GAME_REGISTRY) as GameId[];

// 1. Completeness: nothing is silently missing a declared scarcity.
for (const gameId of registeredIds) {
  assert.ok(
    hasPressureSpec(gameId) || ACTION_GAME_RUNTIMES.includes(gameId),
    gameId + " must declare a pressure shape or be listed as an action runtime"
  );
}
for (const gameId of ACTION_GAME_RUNTIMES) {
  assert.ok(registeredIds.includes(gameId), gameId + " is not a registered game");
  assert.ok(!hasPressureSpec(gameId), gameId + " keeps its scarcity in its own rules and must not also declare one here");
}

// 2. No two learning games spend the same thing in the same shape.
const shapeOwners = new Map<string, string>();
for (const gameId of Object.keys(PRESSURE_SPECS) as GameId[]) {
  const shape = getLevelPressure(gameId, "normal", 0).shape;
  const owner = shapeOwners.get(shape);
  assert.equal(
    owner,
    undefined,
    "shape " + shape + " is used by both " + owner + " and " + gameId + ", so those two games play the same way"
  );
  shapeOwners.set(shape, gameId);
}

// 3. Every curve is monotonic, clamped, and survivable.
for (const gameId of Object.keys(PRESSURE_SPECS) as GameId[]) {
  // Each game's curve is checked over the levels it actually has. It used to be checked over the
  // shared thirty, which meant most of the loop asked about levels the content cannot produce and
  // the clamp answered for them.
  const levelTotal = getGameLevelCount(gameId) ?? 1;
  for (const difficulty of difficulties) {
    let previousGoal = -Infinity;
    let previousAllowance = Infinity;
    for (let levelIndex = 0; levelIndex < levelTotal; levelIndex += 1) {
      const pressure = getLevelPressure(gameId, difficulty, levelIndex);
      assert.equal(pressure.levelNumber, levelIndex + 1);

      if (pressure.goal !== null) {
        assert.ok(pressure.goal >= previousGoal, gameId + "/" + difficulty + ": the goal may never shrink with the level");
        assert.ok(Number.isInteger(pressure.goal) && pressure.goal > 0, gameId + "/" + difficulty + ": the goal must be a positive whole number");
        previousGoal = pressure.goal;
      }

      if (pressure.allowance !== null) {
        assert.ok(
          pressure.allowance <= previousAllowance,
          gameId + "/" + difficulty + ": the allowance may never grow with the level"
        );
        assert.ok(pressure.allowance > 0, gameId + "/" + difficulty + ": an allowance of zero would make the level impossible");
        if (pressure.endsLevel && pressure.unit === "mistakes") {
          assert.ok(
            pressure.allowance >= 2,
            gameId + "/" + difficulty + " level " + (levelIndex + 1) + ": a level that can be lost must allow at least one mistake"
          );
        }
        previousAllowance = pressure.allowance;
      }
    }
  }

  // 4. Harder difficulty is never more generous than the one below it.
  // A "daylight" allowance is a budget of choices that grows with the goal, so it
  // is not a penalty allowance and the ordering does not apply to it.
  const penaltyShapes = new Set(["peeks", "water", "clock", "throughput", "glimpse", "slack", "route"]);
  const isPenaltyAllowance = penaltyShapes.has(getLevelPressure(gameId, "normal", 0).shape);
  for (let levelIndex = 0; levelIndex < levelTotal && isPenaltyAllowance; levelIndex += 1) {
    const easy = getLevelPressure(gameId, "easy", levelIndex);
    const normal = getLevelPressure(gameId, "normal", levelIndex);
    const hard = getLevelPressure(gameId, "hard", levelIndex);
    if (easy.allowance !== null && normal.allowance !== null && hard.allowance !== null) {
      assert.ok(normal.allowance <= easy.allowance, gameId + ": normal must not allow more than easy");
      assert.ok(hard.allowance <= normal.allowance, gameId + ": hard must not allow more than normal");
    }
    if (easy.goal !== null && normal.goal !== null && hard.goal !== null) {
      assert.ok(normal.goal >= easy.goal, gameId + ": normal must not ask for less than easy");
      assert.ok(hard.goal >= normal.goal, gameId + ": hard must not ask for less than normal");
    }
  }
}

// 5. Same input, same numbers; out-of-range levels clamp instead of throwing.
const sample = getLevelPressure("zikr-memory", "normal", 7);
assert.deepEqual(getLevelPressure("zikr-memory", "normal", 7), sample);
assert.equal(getLevelPressure("zikr-memory", "normal", -3).levelIndex, 0);
assert.equal(getLevelPressure("zikr-memory", "normal", 999).levelIndex, getGameLevelCount("zikr-memory")! - 1, "the pressure clamp is the game's authored count");
assert.equal(getLevelPressure("zikr-memory", "normal", Number.NaN).levelIndex, 0);

// 6. The set keeps at least one game with nothing to run out of, on purpose.
assert.equal(
  Object.keys(PRESSURE_SPECS).filter(gameId => getLevelPressure(gameId as GameId, "normal", 0).shape === "calm").length,
  1,
  "exactly one game should be the calm, unlosable one"
);

// 7. The two games wired to the retry card must be losable.
for (const gameId of ["zikr-memory", "wudu-challenge"] as GameId[]) {
  assert.equal(getLevelPressure(gameId, "normal", 0).endsLevel, true, gameId + " must be able to end a level");
}

console.log(
  "Kids game pressure check passed: " +
    Object.keys(PRESSURE_SPECS).length +
    " learning curves and " +
    ACTION_GAME_RUNTIMES.length +
    " action runtimes cover all " +
    registeredIds.length +
    " registered games."
);
