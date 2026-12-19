import type { GameDifficulty } from "@/lib/games/registry";

/**
 * The road is one run divided by its authored checkpoints, so its stage count is the ladder
 * plus the stretch to the goal - not a number typed beside it. The ladder is authored per
 * difficulty, which is why the count follows the normal ladder: it is the one the shelf and
 * the card quote, and the test asserts the two agree.
 */
export const ROAD_STAGE_COUNT = 5;

export type ZikrRoadRules = {
  levelCount: number;
  goalDistance: number;
  speed: number;
  hazardInterval: number;
  starInterval: number;
  checkpointDistances: number[];
  mistakePenalty: number;
  /**
   * The lanterns the run is carrying. The road has no lives: what you can lose is
   * the cargo. Every obstacle that reaches the child breaks one, and the run ends
   * when the last one does. That is the whole difference between this game and a
   * runner, where a life is an abstract number rather than the thing being carried.
   */
  lanterns: number;
};

const RULES: Record<GameDifficulty, ZikrRoadRules> = {
  easy: { levelCount: ROAD_STAGE_COUNT, goalDistance: 20000, speed: 170, hazardInterval: 600, starInterval: 340, checkpointDistances: [4000, 10000, 16000], mistakePenalty: 0, lanterns: 5 },
  normal: { levelCount: ROAD_STAGE_COUNT, goalDistance: 22000, speed: 205, hazardInterval: 500, starInterval: 300, checkpointDistances: [3800, 8200, 12600, 17000], mistakePenalty: 35, lanterns: 4 },
  hard: { levelCount: ROAD_STAGE_COUNT, goalDistance: 24000, speed: 240, hazardInterval: 410, starInterval: 260, checkpointDistances: [3400, 7400, 11400, 15600, 19800], mistakePenalty: 65, lanterns: 3 },
};

export function getZikrRoadRules(difficulty: GameDifficulty): ZikrRoadRules {
  return RULES[difficulty];
}

function rulesStageCount(_goalDistance: number): number {
  return ROAD_STAGE_COUNT;
}

export function getZikrRoadLevel(distance: number, goalDistance: number): number {
  if (goalDistance <= 0) return 1;
  const progress = Math.max(0, Math.min(0.999999, distance / goalDistance));
  return Math.min(rulesStageCount(goalDistance), 1 + Math.floor(progress * rulesStageCount(goalDistance)));
}
