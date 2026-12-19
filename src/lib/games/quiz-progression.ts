/**
 * How many levels a quiz run can ask before it repeats a question.
 *
 * The card says a number and the game has to end at it. That number is not a constant: it is
 * the pool divided by what each level asks for, walking the same curve the levels use, so a
 * pool of 52 gives nine levels on easy, seven on normal and six on hard. Declaring seven in
 * one place and running thirty in another is how the card and the game drifted apart.
 */
import { getLevelPressure } from "./level-pressure";
import type { GameDifficulty } from "./registry";

export function questionsForLevel(difficulty: GameDifficulty, level: number, poolSize: number): number {
  const goal = getLevelPressure("zikr-quiz", difficulty, level).goal ?? 5;
  return Math.max(4, Math.min(poolSize, goal));
}

export function quizLevelCountFor(difficulty: GameDifficulty, poolSize: number, cap: number): number {
  if (poolSize <= 0) return 1;
  let used = 0;
  let level = 0;
  while (used < poolSize && level < cap) {
    used += questionsForLevel(difficulty, level, poolSize);
    level += 1;
  }
  return Math.max(1, level);
}
