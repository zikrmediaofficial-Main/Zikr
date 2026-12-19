import type { GameDifficulty } from "@/lib/games/registry";
import { levelCountFor } from "@/lib/games/level-counts";

/**
 * Alexandria taxi: the child drives a taxi along the Corniche, picks up
 * passengers, and every passenger asks one road-manners question. The questions
 * themselves never live here — the runtime passes the approved ones in, so no
 * religious text can enter this file.
 *
 * Everything in this module is pure: given the same rules and the same seed the
 * track is identical, which is what makes the game testable without a browser.
 */

export const TAXI_LANE_COUNT = 3;
export type TaxiLane = 0 | 1 | 2;
export type TaxiTrackKind = "passenger" | "hazard";

export type AlexandriaTaxiRules = {
  levelCount: number;
  goalDistance: number;
  speed: number;
  speedPerLevel: number;
  maxSpeed: number;
  passengerInterval: number;
  hazardInterval: number;
  farePerPassenger: number;
  starsPerPassenger: number;
  wrongAnswerPenalty: number;
  maxMistakes: number;
  /** Distance kept clear between two track objects, so every gap is drivable. */
  minGap: number;
};

const RULES: Record<GameDifficulty, AlexandriaTaxiRules> = {
  easy: {
    levelCount: levelCountFor("alexandria-taxi"),
    goalDistance: 18000,
    speed: 150,
    speedPerLevel: 6,
    maxSpeed: 240,
    passengerInterval: 900,
    hazardInterval: 1500,
    farePerPassenger: 120,
    starsPerPassenger: 1,
    wrongAnswerPenalty: 0,
    maxMistakes: 5,
    minGap: 260,
  },
  normal: {
    levelCount: levelCountFor("alexandria-taxi"),
    goalDistance: 20000,
    speed: 180,
    speedPerLevel: 8,
    maxSpeed: 300,
    passengerInterval: 800,
    hazardInterval: 1250,
    farePerPassenger: 150,
    starsPerPassenger: 1,
    wrongAnswerPenalty: 40,
    maxMistakes: 4,
    minGap: 240,
  },
  hard: {
    levelCount: levelCountFor("alexandria-taxi"),
    goalDistance: 22000,
    speed: 215,
    speedPerLevel: 10,
    maxSpeed: 360,
    passengerInterval: 720,
    hazardInterval: 1050,
    farePerPassenger: 180,
    starsPerPassenger: 1,
    wrongAnswerPenalty: 70,
    maxMistakes: 3,
    minGap: 220,
  },
};

export function getAlexandriaTaxiRules(difficulty: GameDifficulty): AlexandriaTaxiRules {
  return RULES[difficulty] ?? RULES.easy;
}

/** Lane changes stop at the kerb instead of wrapping around it. */
export function taxiLaneAfterMove(lane: TaxiLane, direction: -1 | 1): TaxiLane {
  const next = Math.max(0, Math.min(TAXI_LANE_COUNT - 1, lane + direction));
  return next as TaxiLane;
}

/** Speed climbs with the level and never passes the ceiling the rules set. */
export function taxiSpeedAt(rules: AlexandriaTaxiRules, levelIndex: number): number {
  const level = Math.max(0, Math.min(rules.levelCount - 1, Math.floor(levelIndex)));
  return Math.min(rules.maxSpeed, rules.speed + rules.speedPerLevel * level);
}

export function taxiLevelAt(distance: number, rules: AlexandriaTaxiRules): number {
  if (rules.goalDistance <= 0) return 1;
  const progress = Math.max(0, Math.min(0.999999, distance / rules.goalDistance));
  return Math.min(rules.levelCount, 1 + Math.floor(progress * rules.levelCount));
}

/** One fare: a right answer pays the fare and a star, a wrong one pays nothing. */
export function taxiFareFor(
  rules: AlexandriaTaxiRules,
  answeredCorrectly: boolean,
): { score: number; stars: number; mistakes: number } {
  if (answeredCorrectly) {
    return { score: rules.farePerPassenger, stars: rules.starsPerPassenger, mistakes: 0 };
  }
  // A gentle level sets the penalty to zero, and it must report a plain 0 rather
  // than a negative zero that reads as a deduction anywhere it is displayed.
  return { score: rules.wrongAnswerPenalty > 0 ? -rules.wrongAnswerPenalty : 0, stars: 0, mistakes: 1 };
}

export type TaxiTrackObject = {
  id: number;
  kind: TaxiTrackKind;
  lane: TaxiLane;
  /** Distance along the road where the object sits. */
  at: number;
};

/**
 * A deterministic track: passengers and hazards alternate, the gap never drops
 * below `minGap`, and two hazards never occupy the same lane in a row, so a
 * child who is watching the road always has somewhere to go.
 */
export function taxiTrackFor(rules: AlexandriaTaxiRules, seed: number, count: number): TaxiTrackObject[] {
  let state = (Math.floor(seed) % 2147483647) || 1;
  const random = () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  const track: TaxiTrackObject[] = [];
  let at = rules.passengerInterval;
  let lastHazardLane: TaxiLane | null = null;
  for (let index = 0; index < Math.max(0, Math.floor(count)); index += 1) {
    const kind: TaxiTrackKind = index % 2 === 0 ? "passenger" : "hazard";
    let lane = Math.floor(random() * TAXI_LANE_COUNT) as TaxiLane;
    if (kind === "hazard" && lastHazardLane !== null && lane === lastHazardLane) {
      lane = taxiLaneAfterMove(lane, lane === TAXI_LANE_COUNT - 1 ? -1 : 1);
    }
    if (kind === "hazard") lastHazardLane = lane;
    track.push({ id: index + 1, kind, lane, at });
    const spacing = kind === "passenger" ? rules.passengerInterval : rules.hazardInterval;
    at += Math.max(rules.minGap, spacing + Math.round(random() * spacing * 0.35));
  }
  return track;
}

/** The taxi passed this object once the distance goes beyond it. */
export function taxiObjectPassed(object: TaxiTrackObject, distance: number): boolean {
  return distance >= object.at;
}

/** A hazard in the taxi's own lane counts only while it is under the bumper. */
export function taxiHazardHit(
  object: TaxiTrackObject,
  distance: number,
  lane: TaxiLane,
  window = 90,
): boolean {
  return object.kind === "hazard" && object.lane === lane && Math.abs(distance - object.at) <= window;
}
