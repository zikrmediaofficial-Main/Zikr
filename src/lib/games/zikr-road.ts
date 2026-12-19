import type { GameDifficulty } from "@/lib/games/registry";
import { levelCountFor } from "@/lib/games/level-counts";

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
  easy: { levelCount: levelCountFor("zikr-road"), goalDistance: 20000, speed: 170, hazardInterval: 600, starInterval: 340, checkpointDistances: [4000, 10000, 16000], mistakePenalty: 0, lanterns: 5 },
  normal: { levelCount: levelCountFor("zikr-road"), goalDistance: 22000, speed: 205, hazardInterval: 500, starInterval: 300, checkpointDistances: [3800, 8200, 12600, 17000], mistakePenalty: 35, lanterns: 4 },
  hard: { levelCount: levelCountFor("zikr-road"), goalDistance: 24000, speed: 240, hazardInterval: 410, starInterval: 260, checkpointDistances: [3400, 7400, 11400, 15600, 19800], mistakePenalty: 65, lanterns: 3 },
};

export function getZikrRoadRules(difficulty: GameDifficulty): ZikrRoadRules {
  return RULES[difficulty];
}

export function getZikrRoadLevel(distance: number, goalDistance: number): number {
  if (goalDistance <= 0) return 1;
  const progress = Math.max(0, Math.min(0.999999, distance / goalDistance));
  return Math.min(levelCountFor("zikr-road"), 1 + Math.floor(progress * levelCountFor("zikr-road")));
}
