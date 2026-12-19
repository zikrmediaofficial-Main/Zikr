import type { GameDifficulty, GameId } from "@/lib/games/registry";
import { levelCountFor } from "@/lib/games/level-counts";

/**
 * What each kids game spends.
 *
 * A game is not made different from the one next to it by its artwork. It is
 * made different by the thing the child can run out of, and by what running out
 * costs. A memory board spends chances to look, so a wrong pair is expensive.
 * The wudu station spends water, so a wrong step empties the vessel. A quiz
 * spends thinking time, so a slow answer is a wrong answer.
 *
 * Before this module the set had two shapes only: four moving games that all
 * spent lives, and nine tapping games that spent nothing at all, so no level
 * could be lost and every level felt like the one before it. This module is the
 * single place that says what a game spends, how much of it a level allows, and
 * how that allowance tightens from level 1 to level 30.
 *
 * Everything here is pure. The same game, difficulty and level always produce
 * the same numbers, so the runtimes stay deterministic and a contract test can
 * hold every curve to its bounds without a browser.
 */

export type PressureShape =
  /** A limited number of wrong turns; each one is spent for good. */
  | "peeks"
  /** A vessel that empties with every wrong step. */
  | "water"
  /** Each question must be answered before its own clock runs out. */
  | "clock"
  /** The level must be finished before the room fills up. */
  | "throughput"
  /** The answer is shown for a moment and then hidden. */
  | "glimpse"
  /** A few mistakes are forgiven, then the level restarts itself. */
  | "slack"
  /** A fixed number of moments to spend, and more deeds than moments. */
  | "daylight"
  /** A wrong answer lengthens the walk instead of ending it; spares decide how far it goes. */
  | "route"
  /** Nothing to run out of, on purpose. */
  | "calm";

export type PressureUnit = "mistakes" | "seconds" | "items" | "none";

type Ramp = { easy: number; normal: number; hard: number };

type GoalSpec = {
  /** The level's target at level 1, per difficulty. */
  start: Ramp;
  /** One more unit of work every `every` levels. */
  every: number;
  add: number;
  /** The target never grows past this, whatever the level. */
  cap: number;
};

type AllowanceSpec = {
  /** What level 1 allows, per difficulty. */
  start: Ramp;
  /** One unit less every `every` levels. */
  every: number;
  subtract: number;
  /** The allowance never drops below this, so a level is always winnable. */
  floor: Ramp;
};

type PressureSpec = {
  shape: PressureShape;
  unit: PressureUnit;
  /** Whether running out ends the level with a retry instead of only costing points. */
  endsLevel: boolean;
  goal: GoalSpec | null;
  allowance: AllowanceSpec | null;
};

/**
 * The games whose pressure lives in their own runtime rules, because their
 * scarcity is spatial (an obstacle, a gap, a lane) rather than a counter the
 * learning games share. They are listed here so the completeness contract can
 * still see every registered game.
 */
export const ACTION_GAME_RUNTIMES: readonly GameId[] = [
  "zikr-runner",
  "zikr-road",
  "zikr-jump",
  "hilal-fly",
  "alexandria-taxi",
];

export const PRESSURE_SPECS: Partial<Record<GameId, PressureSpec>> = {
  "zikr-memory": {
    shape: "peeks",
    unit: "mistakes",
    endsLevel: true,
    // The board grows to six pairs and stops: the verified pool is eleven pairs
    // and two cards may never carry the same dhikr text. It steps every level, not every
    // fourth: the game has three authored boards, so a curve that grew every four levels left
    // all three at the same size, and "levels that get harder" was a claim with nothing behind
    // it. Three, four and five pairs on easy is a ramp a child can feel.
    goal: { start: { easy: 3, normal: 4, hard: 5 }, every: 1, add: 1, cap: 6 },
    // Ten wrong pairs on easy, down to four; three on hard, down to two - one fewer each level.
    allowance: {
      start: { easy: 10, normal: 8, hard: 6 },
      every: 1,
      subtract: 1,
      floor: { easy: 5, normal: 4, hard: 3 },
    },
  },
  "wudu-challenge": {
    shape: "water",
    unit: "mistakes",
    endsLevel: true,
    goal: { start: { easy: 5, normal: 7, hard: 9 }, every: 6, add: 1, cap: 9 },
    allowance: {
      start: { easy: 5, normal: 4, hard: 3 },
      every: 4,
      subtract: 1,
      floor: { easy: 3, normal: 2, hard: 2 },
    },
  },
  "zikr-quiz": {
    shape: "clock",
    unit: "seconds",
    endsLevel: false,
    goal: { start: { easy: 5, normal: 7, hard: 10 }, every: 3, add: 1, cap: 10 },
    // Seconds per question, not per level.
    allowance: {
      start: { easy: 26, normal: 22, hard: 18 },
      every: 2,
      subtract: 1,
      floor: { easy: 16, normal: 13, hard: 10 },
    },
  },
  "mosque-cleanup": {
    shape: "throughput",
    unit: "seconds",
    endsLevel: true,
    goal: { start: { easy: 5, normal: 8, hard: 10 }, every: 4, add: 2, cap: 16 },
    // Seconds for the whole level, so the pace is set by the child, not the clock.
    allowance: {
      start: { easy: 80, normal: 65, hard: 50 },
      every: 3,
      subtract: 3,
      floor: { easy: 55, normal: 45, hard: 40 },
    },
  },
  "letter-lab": {
    shape: "glimpse",
    unit: "seconds",
    endsLevel: false,
    goal: { start: { easy: 6, normal: 8, hard: 10 }, every: 4, add: 1, cap: 12 },
    // How long the letter stays visible before it is hidden.
    allowance: {
      start: { easy: 2.4, normal: 1.9, hard: 1.5 },
      every: 3,
      subtract: 0.2,
      floor: { easy: 1.4, normal: 1.1, hard: 0.8 },
    },
  },
  "verse-puzzle": {
    shape: "slack",
    unit: "mistakes",
    endsLevel: false,
    // The verse decides how many words there are; the level does not own that number.
    goal: null,
    allowance: {
      start: { easy: 4, normal: 3, hard: 2 },
      every: 5,
      subtract: 1,
      floor: { easy: 3, normal: 2, hard: 2 },
    },
  },
  "mosque-adventure": {
    shape: "route",
    unit: "items",
    endsLevel: false,
    goal: { start: { easy: 5, normal: 6, hard: 7 }, every: 8, add: 1, cap: 7 },
    // Spare steps, not lives: a wrong checkpoint answer spends one, and the walk
    // ends where it is once they are gone.
    allowance: {
      start: { easy: 3, normal: 2, hard: 1 },
      every: 10,
      subtract: 0,
      floor: { easy: 3, normal: 2, hard: 1 },
    },
  },
  "good-deeds": {
    shape: "daylight",
    unit: "items",
    endsLevel: false,
    goal: { start: { easy: 3, normal: 4, hard: 5 }, every: 5, add: 1, cap: 7 },
    // More deeds are offered than moments to spend, so the level is a choice.
    allowance: {
      start: { easy: 5, normal: 6, hard: 7 },
      every: 1,
      subtract: 0,
      floor: { easy: 5, normal: 6, hard: 7 },
    },
  },
  "zikr-coloring": {
    shape: "calm",
    unit: "none",
    endsLevel: false,
    goal: null,
    allowance: null,
  },
};

export type LevelPressure = {
  gameId: GameId;
  difficulty: GameDifficulty;
  levelIndex: number;
  levelNumber: number;
  shape: PressureShape;
  unit: PressureUnit;
  endsLevel: boolean;
  /** What the level asks for, or null when the content decides it. */
  goal: number | null;
  /** How much of the scarce resource the level allows, or null when nothing is scarce. */
  allowance: number | null;
};

function safeLevelIndex(levelIndex: number, gameId: GameId) {
  if (!Number.isFinite(levelIndex)) return 0;
  // The bound is the game's own authored count. It used to be the shared thirty-level
  // constant, which let a game with five levels be asked for its twenty-second.
  return Math.max(0, Math.min(levelCountFor(gameId) - 1, Math.floor(levelIndex)));
}

function rampUp(spec: GoalSpec, difficulty: GameDifficulty, levelIndex: number) {
  const steps = Math.floor(levelIndex / Math.max(1, spec.every));
  return Math.min(spec.cap, spec.start[difficulty] + steps * spec.add);
}

function rampDown(spec: AllowanceSpec, difficulty: GameDifficulty, levelIndex: number) {
  const steps = Math.floor(levelIndex / Math.max(1, spec.every));
  const value = spec.start[difficulty] - steps * spec.subtract;
  const floored = Math.max(spec.floor[difficulty], value);
  // Keep one decimal place for fractional allowances such as the glimpse window.
  return Math.round(floored * 10) / 10;
}

export function hasPressureSpec(gameId: GameId) {
  return Object.prototype.hasOwnProperty.call(PRESSURE_SPECS, gameId);
}

export function getLevelPressure(
  gameId: GameId,
  difficulty: GameDifficulty,
  levelIndex = 0
): LevelPressure {
  const index = safeLevelIndex(levelIndex, gameId);
  const spec = PRESSURE_SPECS[gameId];
  if (!spec) {
    // Action games keep their scarcity in their own rules; nothing to declare here.
    return {
      gameId,
      difficulty,
      levelIndex: index,
      levelNumber: index + 1,
      shape: "calm",
      unit: "none",
      endsLevel: false,
      goal: null,
      allowance: null,
    };
  }
  return {
    gameId,
    difficulty,
    levelIndex: index,
    levelNumber: index + 1,
    shape: spec.shape,
    unit: spec.unit,
    endsLevel: spec.endsLevel,
    goal: spec.goal ? rampUp(spec.goal, difficulty, index) : null,
    allowance: spec.allowance ? rampDown(spec.allowance, difficulty, index) : null,
  };
}
