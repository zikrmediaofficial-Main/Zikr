import type { GameDifficulty } from "@/lib/games/registry";
import { KIDS_LEVEL_COUNT } from "@/lib/games/kids-level-system";
import type { TaxiLane } from "@/lib/games/taxi";

/**
 * Alexandria taxi, 3D ride.
 *
 * The rules that decide the ride are pure: the route, the stops, the hazards,
 * the stage curve and the outcome. The three.js scene reads them, so the game
 * can be tested without a browser and the visuals can change without touching
 * what makes it winnable.
 *
 * The ride is a route, not an endless road: the child drives the Corniche from
 * the first district to the last, picks up passengers at the kerb, and has to
 * reach the end with the target number of fares paid.
 */

export const TAXI_LANES = 3;
/** Metres between lane centres. */
export const TAXI_LANE_WIDTH = 3.5;
/** Half the road, from the centre line to the kerb. */
export const TAXI_ROAD_HALF_WIDTH = (TAXI_LANES * TAXI_LANE_WIDTH) / 2;

export type RidePlan = {
  /** Length of the route in metres. */
  goalDistance: number;
  baseSpeed: number;
  speedPerStage: number;
  maxSpeed: number;
  targetPassengers: number;
  hearts: number;
  /** Metres between two passenger stops. */
  passengerSpacing: number;
  /** Metres between two hazards. */
  hazardSpacing: number;
  /** Traffic on the road at each of the five stages. */
  trafficPerStage: number[];
  stageCount: number;
  /** How far off the lane centre a car may drift and still be in that lane. */
  laneTolerance: number;
};

const PLANS: Record<GameDifficulty, RidePlan> = {
  easy: {
    goalDistance: 1400,
    baseSpeed: 15,
    speedPerStage: 1.4,
    maxSpeed: 24,
    targetPassengers: 5,
    hearts: 3,
    passengerSpacing: 200,
    hazardSpacing: 140,
    trafficPerStage: [2, 3, 3, 4, 4],
    stageCount: 5,
    laneTolerance: 1.6,
  },
  normal: {
    goalDistance: 1600,
    baseSpeed: 17,
    speedPerStage: 1.8,
    maxSpeed: 28,
    targetPassengers: 5,
    hearts: 3,
    passengerSpacing: 185,
    hazardSpacing: 120,
    trafficPerStage: [2, 3, 4, 4, 5],
    stageCount: 5,
    laneTolerance: 1.5,
  },
  hard: {
    goalDistance: 1800,
    baseSpeed: 19,
    speedPerStage: 2.1,
    maxSpeed: 32,
    targetPassengers: 6,
    hearts: 3,
    passengerSpacing: 175,
    hazardSpacing: 105,
    trafficPerStage: [3, 4, 4, 5, 6],
    stageCount: 5,
    laneTolerance: 1.4,
  },
};

export function getRidePlan(difficulty: GameDifficulty): RidePlan {
  return PLANS[difficulty] ?? PLANS.easy;
}

/** Which of the five stages the ride is in, from route progress. */
export function rideStage(progress: number, plan: RidePlan): number {
  const clamped = Math.max(0, Math.min(1, progress));
  return Math.min(plan.stageCount - 1, Math.floor(clamped * plan.stageCount));
}

/** The taxi speeds up stage by stage and never passes the plan's ceiling. */
export function rideSpeed(plan: RidePlan, stage: number): number {
  const index = Math.max(0, Math.min(plan.stageCount - 1, Math.floor(stage)));
  return Math.min(plan.maxSpeed, plan.baseSpeed + plan.speedPerStage * index);
}

/**
 * The district the taxi is passing, 0..29, so the HUD can name the real
 * Alexandria stops the level system already carries for this game.
 */
export function rideDistrict(progress: number): number {
  const clamped = Math.max(0, Math.min(0.999999, progress));
  return Math.min(KIDS_LEVEL_COUNT - 1, Math.floor(clamped * KIDS_LEVEL_COUNT));
}

export type PassengerStop = {
  id: number;
  /** Route position in metres. */
  at: number;
  /** The lane the taxi must be in to reach the kerb. 0 is the left kerb, 2 the sea side. */
  lane: TaxiLane;
  /** Kerb side, for placing the figure. */
  side: "left" | "right";
  /** Palette index, so two stops in a row never look the same. */
  look: number;
};

export type Hazard = {
  id: number;
  at: number;
  lane: TaxiLane;
  kind: "pothole" | "cone" | "cart";
};

function seeded(seed: number) {
  let state = (Math.floor(seed) % 2147483647) || 1;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/**
 * Passenger stops along the route. The first is close to the start so the child
 * meets the mechanic in the first seconds, the rest are spaced so the route
 * always holds more stops than the target, which is what makes missing one a
 * recoverable mistake rather than a lost ride.
 */
export function passengerStops(plan: RidePlan, seed: number): PassengerStop[] {
  const random = seeded(seed);
  const stops: PassengerStop[] = [];
  const usable = plan.goalDistance - 120;
  let at = Math.min(90, usable / 4);
  let id = 1;
  let look = 0;
  while (at < usable && stops.length < 12) {
    const lane = (random() < 0.5 ? 2 : 0) as TaxiLane;
    stops.push({ id, at, lane, side: lane === 2 ? "right" : "left", look: look % 4 });
    id += 1;
    look += 1;
    at += plan.passengerSpacing * (0.85 + random() * 0.3);
  }
  return stops;
}

/**
 * Hazards sit between the stops and never in the lane a stop is waiting in at
 * the same moment, so arriving at a passenger is never a trap.
 */
export function hazardsFor(plan: RidePlan, seed: number, stops: PassengerStop[]): Hazard[] {
  const random = seeded(seed + 17);
  const kinds: Hazard["kind"][] = ["pothole", "cone", "cart"];
  const hazards: Hazard[] = [];
  let at = plan.hazardSpacing;
  let id = 1;
  while (at < plan.goalDistance - 60) {
    const lane = Math.floor(random() * TAXI_LANES) as TaxiLane;
    const nearStop = stops.some(stop => Math.abs(stop.at - at) < 30 && stop.lane === lane);
    if (!nearStop) {
      hazards.push({ id, at, lane, kind: kinds[Math.floor(random() * kinds.length)] });
      id += 1;
    }
    at += plan.hazardSpacing * (0.8 + random() * 0.5);
  }
  return hazards;
}

export type RideOutcome = "driving" | "won" | "lost-hearts" | "lost-time";

/** A ride ends at the last metre of the route, so running out of road is a loss. */
export function rideOutcome(input: {
  delivered: number;
  hearts: number;
  travelled: number;
  plan: RidePlan;
}): RideOutcome {
  if (input.hearts <= 0) return "lost-hearts";
  if (input.delivered >= input.plan.targetPassengers) return "won";
  if (input.travelled >= input.plan.goalDistance) return "lost-time";
  return "driving";
}

/** Distance is paid by the metre and the fares are the real score. */
export function rideScore(input: { fares: number; travelled: number; hearts: number }): number {
  const metres = Math.max(0, Math.floor(input.travelled)) * 2;
  const bonus = Math.max(0, input.hearts) * 25;
  return Math.max(0, Math.floor(input.fares + metres + bonus));
}

/** The lane centre in metres, from the centre line. Lane 0 is the left kerb. */
export function laneCentre(lane: number): number {
  const index = Math.max(0, Math.min(TAXI_LANES - 1, lane));
  return (index - (TAXI_LANES - 1) / 2) * TAXI_LANE_WIDTH;
}

/** Which lane a lateral position belongs to. */
export function laneForX(x: number): TaxiLane {
  const raw = Math.round(x / TAXI_LANE_WIDTH + (TAXI_LANES - 1) / 2);
  return Math.max(0, Math.min(TAXI_LANES - 1, raw)) as TaxiLane;
}
