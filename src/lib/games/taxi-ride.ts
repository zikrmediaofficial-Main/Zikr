import type { GameDifficulty } from "@/lib/games/registry";
import { levelCountFor } from "@/lib/games/level-counts";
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


export type RouteStageId = "qaitbay" | "library" | "raml" | "stanley" | "sidi-bishr";

export type RouteStage = {
  id: RouteStageId;
  nameAr: string;
  nameEn: string;
  /** What a passenger says when they get in. */
  askAr: string;
  askEn: string;
  /** The street plates that stand in this stage, in the order they are passed. */
  streets: Array<{ ar: string; en: string }>;
};

/**
 * The route, west to east, one landmark per stage. The street names are the
 * ones the owner named; where a street belongs to downtown rather than to the
 * stage it is drawn in, it is placed with Raml Station, which is where those
 * streets actually meet.
 */
export const ROUTE_STAGES: RouteStage[] = [
  {
    id: "qaitbay",
    nameAr: "قلعة قايتباي",
    nameEn: "Qaitbay Citadel",
    askAr: "ودّيني القلعة",
    askEn: "Take me to the citadel",
    streets: [{ ar: "طريق الكورنيش", en: "The Corniche" }],
  },
  {
    id: "library",
    nameAr: "مكتبة الإسكندرية",
    nameEn: "Bibliotheca Alexandrina",
    askAr: "ودّيني المكتبة",
    askEn: "Take me to the library",
    streets: [{ ar: "صفية زغلول", en: "Safeya Zaghloul" }],
  },
  {
    id: "raml",
    nameAr: "محطة الرمل",
    nameEn: "Raml Station",
    askAr: "ودّيني محطة الرمل",
    askEn: "Take me to Raml Station",
    streets: [
      { ar: "ميدان سعد زغلول", en: "Saad Zaghloul Square" },
      { ar: "النبي دانيال", en: "Nabi Daniel" },
    ],
  },
  {
    id: "stanley",
    nameAr: "كوبري ستانلي",
    nameEn: "Stanley Bridge",
    askAr: "ودّيني ستانلي",
    askEn: "Take me to Stanley",
    streets: [{ ar: "طريق الكورنيش", en: "The Corniche" }],
  },
  {
    id: "sidi-bishr",
    nameAr: "سيدي بشر",
    nameEn: "Sidi Bishr",
    askAr: "ودّيني سيدي بشر",
    askEn: "Take me to Sidi Bishr",
    streets: [{ ar: "طريق الكورنيش", en: "The Corniche" }],
  },
];

/** The middle of a stage, where its landmark stands. */
export function stageCentre(index: number, plan: RidePlan): number {
  const stage = Math.max(0, Math.min(plan.stageCount - 1, Math.floor(index)));
  return plan.goalDistance * ((stage + 0.5) / plan.stageCount);
}

/** The stage a route position belongs to. */
export function stageAt(distance: number, plan: RidePlan): number {
  const progress = Math.max(0, Math.min(0.999999, distance / plan.goalDistance));
  return Math.min(plan.stageCount - 1, Math.floor(progress * plan.stageCount));
}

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
  const stages = levelCountFor("alexandria-taxi");
  return Math.min(stages - 1, Math.floor(clamped * stages));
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
  /** The stage whose landmark this passenger is going to. */
  destination: number;
  /** Route position of that landmark. */
  destinationAt: number;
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
/** A street's carriageway as a segment and a half-width, for point tests. */
export type Carriageway = {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfWidth: number;
};

/**
 * Whether a point on the map is inside any of these carriageways.
 *
 * A passenger stands on a pavement. A stop whose kerb spot lands inside another
 * street's carriageway puts them in the middle of the road: measured at one stop
 * on the Corniche route, the spot was 0.22 m from a crossing street's centreline
 * while the street the ride was on passed 6.1 m away, so no amount of pavement
 * or kerb geometry could have made that stop correct. The check belongs where
 * the stops are placed, and it is pure geometry so it can be tested in a second.
 */
export function pointInCarriageway(point: { x: number; z: number }, carriageways: Carriageway[]): boolean {
  for (const lane of carriageways) {
    const dx = lane.bx - lane.ax;
    const dz = lane.bz - lane.az;
    const lengthSquared = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((point.x - lane.ax) * dx + (point.z - lane.az) * dz) / lengthSquared));
    const nearestX = lane.ax + dx * t;
    const nearestZ = lane.az + dz * t;
    if (Math.hypot(point.x - nearestX, point.z - nearestZ) <= lane.halfWidth) return true;
  }
  return false;
}

export function passengerStops(plan: RidePlan, seed: number): PassengerStop[] {
  const random = seeded(seed);
  const stops: PassengerStop[] = [];
  const usable = plan.goalDistance - 120;
  let at = Math.min(90, usable / 4);
  let id = 1;
  let look = 0;
  while (at < usable && stops.length < 12) {
    const lane = (random() < 0.5 ? 2 : 0) as TaxiLane;
    // A passenger always asks for the next landmark ahead of them, so the ride
    // has somewhere to go after the pickup instead of ending at the bumper.
    let destination = plan.stageCount - 1;
    for (let index = 0; index < plan.stageCount; index += 1) {
      if (stageCentre(index, plan) > at + 25) {
        destination = index;
        break;
      }
    }
    stops.push({
      id,
      at,
      lane,
      side: lane === 2 ? "right" : "left",
      look: look % 4,
      destination,
      // A stop past the last landmark is going to the end of the Corniche.
      destinationAt: stageCentre(destination, plan) > at + 25 ? stageCentre(destination, plan) : plan.goalDistance,
    });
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

/* ------------------------------------------------------------------- fares */

/** What a fare pays before the clock and the combo touch it. */
export const FARE_BASE = 40;
/** A close pass of a car in the next lane. */
export const CLOSE_PASS_BONUS = 8;
/** Seconds a fare is expected to take; faster than this is pure bonus. */
export const FARE_PAR_SECONDS = 22;

export type FarePayout = { base: number; bonus: number; multiplier: number; total: number };

/**
 * A fare pays for speed and for a run of clean deliveries. There is nothing to
 * answer: the reward is arriving quickly and not crashing.
 */
export function farePayout(input: { seconds: number; combo: number }): FarePayout {
  const seconds = Math.max(0, input.seconds);
  // Full bonus at par or faster, nothing at twice par.
  const speed = Math.max(0, Math.min(1, 1 - (seconds - FARE_PAR_SECONDS) / FARE_PAR_SECONDS));
  const bonus = Math.round(FARE_BASE * 0.8 * speed);
  const multiplier = 1 + Math.min(4, Math.max(0, Math.floor(input.combo))) * 0.25;
  return { base: FARE_BASE, bonus, multiplier, total: Math.round((FARE_BASE + bonus) * multiplier) };
}

/** Three stars is a run that pays well, two is a clean run, one is a finish. */
export function starsFor(input: { score: number; plan: RidePlan }): number {
  const par = input.plan.targetPassengers * FARE_BASE * 1.8;
  if (input.score >= par) return 3;
  if (input.score >= par * 0.62) return 2;
  return 1;
}
