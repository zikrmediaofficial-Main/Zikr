import {
  MISSION_FAMILIES,
  PRICES,
  deliver,
  fareFor,
  meterFor,
  startOfDay,
  type Economy,
  type Mission,
  type MissionFamily,
} from "@/lib/games/taxi-loop";
import type { ResolvedPlace } from "./places";

/**
 * The shift: passengers, fares, and what a fare is worth.
 *
 * The scene drives and draws. This file decides what the day is about: a
 * passenger hails at a named place, the player stops to take them, the meter
 * runs to their destination, and the fare settles with a tip that the clock
 * eats and a bill for whatever the kerb took. Eight to twelve fares, a target,
 * and a report at the end.
 *
 * It is pure: no three.js, no DOM, no clock of its own - `update` is handed a
 * sample and a step and returns what happened. That is what lets the rules be
 * tested without a browser, and it is why a wrong number can be found in a test
 * rather than in a screenshot.
 *
 * Money is `@/lib/games/taxi-loop`'s economy, not a second one: the same
 * `fareFor` and `deliver` the street already uses, so a fare is worth the same
 * whether it is settled here or there.
 */

export type ShiftDifficulty = "easy" | "normal" | "hard";

export type FarePhase = "hailing" | "onboard" | "settling" | "over";

export type ShiftPlan = {
  /** Fares the shift asks for: 8 to 12, as the plan says. */
  fares: number;
  /** Money the shift must take to count as a success. */
  target: number;
  /** Seconds a hailing passenger waits before giving up. */
  patience: number;
  /** Seconds the whole shift is allowed. */
  clock: number;
  /** Damage on one fare that makes the passenger ask to get out. */
  roughLimit: number;
  /** Seconds stopped away from the drop-off before the passenger quits. */
  idleLimit: number;
  /** Shortest and longest fare, in metres, so no fare is a lap of the block. */
  minLeg: number;
  maxLeg: number;
};

type PlanRules = Omit<ShiftPlan, "target"> & { targetFactor: number };

/**
 * Difficulty moves three things, and only three: how patient the passenger is,
 * how much the shift asks for, and how much rough driving a fare survives.
 * Speeds stay the car's, because a taxi that handles differently per difficulty
 * is two games.
 */
export const SHIFT_RULES: Record<ShiftDifficulty, PlanRules> = {
  easy: { fares: 8, patience: 95, clock: 9 * 60, roughLimit: 30, idleLimit: 26, minLeg: 90, maxLeg: 420, targetFactor: 0.55 },
  normal: { fares: 10, patience: 78, clock: 10 * 60, roughLimit: 24, idleLimit: 20, minLeg: 110, maxLeg: 520, targetFactor: 0.62 },
  hard: { fares: 12, patience: 62, clock: 11 * 60, roughLimit: 18, idleLimit: 15, minLeg: 130, maxLeg: 620, targetFactor: 0.7 },
};

/**
 * How close the car has to be to the kerb, slow, to take or leave a passenger.
 *
 * The rule is "inside the ring while slow", not "parked on the mark": the ring
 * is 32 m across, so a car crossing it at walking pace is inside it for eight
 * seconds. That is the intended technique - lift off, one touch of the brake,
 * roll through - and the numbers are set so it works with a held thumb on a
 * phone, not with the precision of a mouse.
 */
export const PICKUP_RADIUS = 16;
export const DROP_RADIUS = 16;
/**
 * Below this the car counts as slow: 21 km/h, about 0.83 s of throttle from
 * rest. It was 3.2 (11 km/h), which is 0.44 s of throttle - under half a second
 * of a held button, with no speed on the HUD to aim at. That was the defect:
 * not the radius, the missing cue. The HUD now shows the speed as well.
 */
export const STOP_SPEED = 6;
/** Close enough that the passenger has seen the taxi. */
const SAW_RADIUS = 28;
/** Past this, after being seen, the passenger reads it as being left behind. */
const DRIVE_AWAY = 70;
/** Seconds between one fare settling and the next passenger hailing. */
const SETTLE_SECONDS = 2.2;

export type Fare = {
  /** 1-based, the number the HUD counts. */
  index: number;
  mission: Mission;
  family: MissionFamily;
  familyAr: string;
  pickup: ResolvedPlace;
  dropoff: ResolvedPlace;
};

export type ShiftEventKind =
  | "hail"
  | "board"
  | "pay"
  | "late"
  | "lost"
  | "quit"
  | "rough"
  | "over";

export type ShiftEvent = {
  kind: ShiftEventKind;
  /** What the HUD says, in Arabic. The loop writes no English. */
  textAr: string;
  amount?: number;
};

export type ShiftReport = {
  fares: number;
  delivered: number;
  missed: number;
  /** Fares collected, before the workshop. */
  taken: number;
  /** What the rough driving cost. */
  repairs: number;
  cash: number;
  target: number;
  success: boolean;
  stars: number;
  seconds: number;
};

export type ShiftSample = { x: number; z: number; speed: number; heading: number; damage: number; street?: string };

export type ShiftView = {
  phase: FarePhase;
  fareNumber: number;
  faresTotal: number;
  /** The place the player is driving to right now, or "" when the shift is over. */
  placeAr: string;
  /**
   * The street the car is on right now, or "" between streets.
   *
   * The card names the destination, which is not where the player is: a frame of
   * the running game showed «شارع النبي دانيال» while the car sat on شارع سعد زغلول,
   * and nothing on screen said which street that was. A taxi driver who cannot see
   * the street they are on cannot use the map at all.
   */
  street: string;
  /** Metres to that place. */
  distance: number;
  /** Radians to turn: 0 is straight ahead, positive is right. */
  bearing: number;
  /** Metres per second. The HUD is the only speedometer the game has. */
  speed: number;
  /** The meter as it stands: flag fall, distance and the tip the clock has left. */
  meter: number;
  tip: number;
  /** 0..1 of the passenger's patience left. */
  patience: number;
  /** 0..1 of the fare's time budget used. */
  budgetUsed: number;
  clockLeft: number;
  cash: number;
  target: number;
  taken: number;
  repairs: number;
  delivered: number;
  missed: number;
  /**
   * The damage on the car right now, on the panel and not only in the report.
   *
   * Damage accrued and persisted and surfaced nowhere until the shift ended,
   * where it appeared as a repair bill: a player who scraped a wall was told
   * nothing until the shift was over. The number the scene already carries is
   * the number the panel shows.
   */
  damage: number;
  familyAr: string;
  /**
   * The last fare that was lost, and how many have been lost.
   *
   * A fare nobody boarded used to spend its slot in silence: the shift went
   * 1/8 to 3/8 with الحصيلة at 0 and nothing on screen saying why, which reads
   * as the game skipping a fare rather than as the player missing one. The
   * toast is 2.6 s of wall clock and is gone before a driver looks up from the
   * road, so the fact lives on the panel until somebody gets in the cab.
   */
  notice: string;
  report: ShiftReport | null;
};

/** A small deterministic generator, so a shift can be replayed in a test. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const distanceBetween = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * The fares of one shift, decided up front.
 *
 * Building the list before the shift starts is what makes a target possible: the
 * target is a fraction of what these exact fares pay if they are driven at the
 * pace the passenger expects, so it scales with the map instead of being a
 * number typed for one street.
 */
export function planFares(
  places: ResolvedPlace[],
  start: { x: number; z: number },
  rules: PlanRules,
  seed: number,
  routeMetres?: (from: { x: number; z: number }, to: { x: number; z: number }) => number | null,
): Fare[] {
  if (places.length < 3) return [];
  const random = mulberry32(seed);
  const pick = <T,>(list: T[]): T => list[Math.floor(random() * list.length)];
  const fares: Fare[] = [];
  let from = start;

  for (let index = 0; index < rules.fares; index += 1) {
    // The first passenger is one of the three nearest places, so the shift opens
    // with a fare the player can see rather than a drive across the city.
    const near = [...places].sort((a, b) => distanceBetween(a, from) - distanceBetween(b, from));
    const pickup = index === 0 ? pick(near.slice(0, Math.min(3, near.length))) : pick(places);

    const options = places.filter((place) => {
      if (place.id === pickup.id) return false;
      const leg = distanceBetween(pickup, place);
      return leg >= rules.minLeg && leg <= rules.maxLeg;
    });
    const fallback = places.filter((place) => place.id !== pickup.id);
    const dropoff = pick(options.length ? options : fallback);
    if (!dropoff) break;

    const leg = distanceBetween(pickup, dropoff);
    // The passenger's budget is priced on the road, not on the crow's line: a
    // 300 m straight line is a 450 m drive on this grid, and a budget priced
    // short punishes the driver for the shape of the city.
    const driven = routeMetres?.(pickup, dropoff) ?? null;
    const family = MISSION_FAMILIES[index % MISSION_FAMILIES.length];
    fares.push({
      index: index + 1,
      family: family.id,
      familyAr: family.ar,
      pickup,
      dropoff,
      mission: {
        id: `${pickup.id}-${dropoff.id}-${index + 1}`,
        district: "raml",
        family: family.id,
        from: pickup.ar,
        to: dropoff.ar,
        distance: Math.round(leg),
        // The passenger's own expectation: seven metres a second plus the time a
        // light and a turn cost. `fareFor` takes the tip away past this.
        budget: Math.round((driven && driven > 0 ? driven : leg) / 7 + 25),
      },
    });
    from = dropoff;
  }

  return fares;
}

/** What a shift asks for, given the fares it will actually hand out. */
export function planOf(fares: Fare[], difficulty: ShiftDifficulty): ShiftPlan {
  const rules = SHIFT_RULES[difficulty];
  const par = fares.reduce((sum, fare) => sum + fareFor(fare.mission, fare.mission.budget, fare.family).total, 0);
  const target = Math.max(60, Math.round((par * rules.targetFactor) / 10) * 10);
  return {
    fares: rules.fares,
    patience: rules.patience,
    clock: rules.clock,
    roughLimit: rules.roughLimit,
    idleLimit: rules.idleLimit,
    minLeg: rules.minLeg,
    maxLeg: rules.maxLeg,
    target,
  };
}

/**
 * One shift, from the first hail to the report.
 *
 * `update` is the only way in: the scene's numbers go in, events come out, and
 * the state machine never reads a clock of its own.
 */
export class RamlShift {
  readonly plan: ShiftPlan;
  readonly fares: Fare[];
  readonly ready: boolean;
  private readonly difficulty: ShiftDifficulty;
  private phase: FarePhase = "hailing";
  private index = 0;
  private fareSeconds = 0;
  private patienceLeft: number;
  private sawPlayer = false;
  private idleSeconds = 0;
  private metres = 0;
  private damageBase = 0;
  private fareDamage = 0;
  private settleLeft = 0;
  private clockLeft: number;
  private economy: Economy;
  private taken = 0;
  /** Damage the fares took, charged once at the end of the shift. */
  private damageTaken = 0;
  private delivered = 0;
  private missed = 0;
  /** The last lost fare, kept on the panel until the next passenger boards. */
  private missedNote = "";
  private shiftSeconds = 0;
  private report: ShiftReport | null = null;
  private routeBearing?: (from: { x: number; z: number }, to: { x: number; z: number }, heading: number) => number | null;
  private sample: ShiftSample;
  private lastX: number;
  private lastZ: number;

  constructor(options: {
    places: ResolvedPlace[];
    start: { x: number; z: number; heading?: number };
    difficulty?: ShiftDifficulty;
    seed?: number;
    /** Road metres between two points, when the map can answer. */
    routeMetres?: (from: { x: number; z: number }, to: { x: number; z: number }) => number | null;
    /**
     * Which way to point the arrow, along the roads rather than across them.
     *
     * A crow line looks like guidance and is not: measured on this map, the
     * arrow read 0.6 degrees - straight ahead - while the passenger was behind
     * the building the car was nosed into, and the player follows the arrow. The
     * map can answer this (`routeBetween`), so the arrow asks it.
     */
    routeBearing?: (from: { x: number; z: number }, to: { x: number; z: number }, heading: number) => number | null;
  }) {
    this.routeBearing = options.routeBearing;
    this.difficulty = options.difficulty ?? "normal";
    this.fares = planFares(
      options.places,
      options.start,
      SHIFT_RULES[this.difficulty],
      options.seed ?? 1,
      options.routeMetres,
    );
    this.plan = planOf(this.fares, this.difficulty);
    this.ready = this.fares.length > 0;
    this.economy = startOfDay(this.plan.fares);
    this.patienceLeft = this.plan.patience;
    this.clockLeft = this.plan.clock;
    this.sample = { x: options.start.x, z: options.start.z, speed: 0, heading: options.start.heading ?? 0, damage: 0 };
    this.lastX = options.start.x;
    this.lastZ = options.start.z;
    if (!this.ready) {
      this.phase = "over";
      this.report = this.reportOf();
    }
  }

  get over(): boolean {
    return this.phase === "over";
  }

  /** What the player is doing right now: hailing, carrying, settling, or done. */
  get stage(): FarePhase {
    return this.phase;
  }

  get current(): Fare | null {
    return this.fares[this.index] ?? null;
  }

  /** Where the car should be heading now, or null when nobody is waiting. */
  get target(): { x: number; z: number; ar: string } | null {
    const fare = this.current;
    if (!fare || this.phase === "over") return null;
    if (this.phase === "hailing") return { x: fare.pickup.x, z: fare.pickup.z, ar: fare.pickup.ar };
    if (this.phase === "onboard" || this.phase === "settling") return { x: fare.dropoff.x, z: fare.dropoff.z, ar: fare.dropoff.ar };
    return null;
  }

  update(sample: ShiftSample, dt: number): ShiftEvent[] {
    this.sample = sample;
    if (this.phase === "over" || dt <= 0) return [];

    const events: ShiftEvent[] = [];
    const step = Math.min(0.25, dt);
    this.shiftSeconds += step;
    this.clockLeft = Math.max(0, this.clockLeft - step);

    // Metres driven, measured from the samples: a fare's fuel and its odometer
    // are the same number, so neither can be reported without being driven.
    const moved = Math.hypot(sample.x - this.lastX, sample.z - this.lastZ);
    this.lastX = sample.x;
    this.lastZ = sample.z;

    const fare = this.current;
    if (!fare) {
      this.end(events);
      return events;
    }

    if (this.phase === "hailing") {
      this.patienceLeft = Math.max(0, this.patienceLeft - step);
      const gap = distanceBetween(sample, fare.pickup);
      if (gap < SAW_RADIUS) this.sawPlayer = true;

      if (gap <= PICKUP_RADIUS && Math.abs(sample.speed) <= STOP_SPEED) {
        this.board(fare, sample, events);
      } else if (this.sawPlayer && gap > DRIVE_AWAY) {
        this.miss(events, "lost", `مشيت قبل ما يركب. ${fare.pickup.ar} ضاع`);
      } else if (this.patienceLeft <= 0) {
        this.miss(events, "lost", `الراكب في ${fare.pickup.ar} زهق ومشي`);
      }
      return events;
    }

    if (this.phase === "onboard") {
      this.fareSeconds += step;
      this.metres += moved;
      this.fareDamage = Math.max(0, sample.damage - this.damageBase);
      const gap = distanceBetween(sample, fare.dropoff);

      if (gap <= DROP_RADIUS && Math.abs(sample.speed) <= STOP_SPEED) {
        this.pay(fare, events);
        return events;
      }
      if (this.fareSeconds > fare.mission.budget * 2.2) {
        this.late(fare, events);
        return events;
      }
      if (this.fareDamage > this.plan.roughLimit) {
        this.miss(events, "rough", "الراكب طلب ينزل من الخبطات");
        return events;
      }
      if (Math.abs(sample.speed) < 0.5 && gap > DROP_RADIUS + 15) {
        this.idleSeconds += step;
        if (this.idleSeconds > this.plan.idleLimit) {
          this.miss(events, "quit", "الراكب نزل ومشي من غير ما يدفع");
        }
      } else {
        this.idleSeconds = 0;
      }
      return events;
    }

    if (this.phase === "settling") {
      this.settleLeft -= step;
      if (this.settleLeft <= 0) this.next(events);
    }
    return events;
  }

  view(): ShiftView {
    const fare = this.current;
    const phase = this.phase;
    const target = this.target;
    // The road route first; the crow line only when the map cannot answer.
    const alongRoads = target
      ? this.routeBearing?.({ x: this.sample.x, z: this.sample.z }, target, this.sample.heading) ?? null
      : null;
    const bearing =
      alongRoads !== null
        ? alongRoads
        : target
          ? Math.atan2(target.z - this.sample.z, target.x - this.sample.x) - this.sample.heading
          : 0;
    const normalised = Math.atan2(Math.sin(bearing), Math.cos(bearing));
    const quote = fare ? fareFor(fare.mission, this.fareSeconds, fare.family) : { base: 0, tip: 0, total: 0 };

    return {
      phase,
      fareNumber: Math.min(this.index + 1, this.plan.fares),
      faresTotal: this.plan.fares,
      placeAr: target?.ar ?? "",
      street: this.sample.street ?? "",
      distance: target ? Math.round(distanceBetween(this.sample, target)) : 0,
      bearing: normalised,
      speed: this.sample.speed,
      // The meter counts up as the car covers the trip, and the tip is settled
      // at the end rather than added to it here.
      meter: phase === "onboard" && fare ? meterFor(fare.mission, this.metres, fare.family) : 0,
      tip: phase === "onboard" ? quote.tip : 0,
      patience: this.plan.patience ? this.patienceLeft / this.plan.patience : 0,
      budgetUsed: fare && fare.mission.budget ? Math.min(1, this.fareSeconds / (fare.mission.budget * 2.2)) : 0,
      clockLeft: this.clockLeft,
      cash: this.economy.cash,
      target: this.plan.target,
      taken: this.taken,
      repairs: this.pendingRepairs(),
      delivered: this.delivered,
      missed: this.missed,
      familyAr: fare?.familyAr ?? "",
      notice: this.missedNote,
      damage: Math.round((this.sample.damage ?? 0) * 10) / 10,
      report: this.report,
    };
  }

  private board(fare: Fare, sample: ShiftSample, events: ShiftEvent[]) {
    // Somebody is in the cab: the notice has done its job and the panel goes
    // back to the fare in hand.
    this.missedNote = "";
    this.phase = "onboard";
    this.fareSeconds = 0;
    this.metres = 0;
    this.idleSeconds = 0;
    this.fareDamage = 0;
    this.damageBase = sample.damage;
    events.push({ kind: "board", textAr: `الراكب ركب. ودّيه ${fare.dropoff.ar}` });
  }

  private pay(fare: Fare, events: ShiftEvent[]) {
    // The fare is paid at the kerb; the workshop bill is not. Charging repairs
    // per fare is what put الحصيلة at -121 on a player's first trip, from three
    // hard knocks: the same money, but it read as a broken game rather than a
    // hard one. The bill is charged once, at the end of the shift, and shown
    // there as its own line.
    const settled = deliver(this.economy, fare.mission, this.fareSeconds, this.metres, 0);
    this.economy = settled.economy;
    this.taken += settled.fare;
    this.damageTaken += this.fareDamage;
    this.delivered += 1;
    events.push({ kind: "pay", textAr: `وصلت. الأجرة ${settled.fare} ج.م`, amount: settled.fare });
    this.phase = "settling";
    this.settleLeft = SETTLE_SECONDS;
  }

  /** What the shift's damage will cost at the workshop, at the game's own rate. */
  private pendingRepairs(): number {
    return this.damageTaken > 0 ? Math.round(this.damageTaken * PRICES.repairPerPoint) : 0;
  }

  /** The clock ran out on a fare: half the meter, no tip, and it counts as missed. */
  private late(fare: Fare, events: ShiftEvent[]) {
    const quote = fareFor(fare.mission, fare.mission.budget, fare.family);
    const half = Math.round(quote.base / 2);
    this.economy = { ...this.economy, cash: this.economy.cash + half, taken: this.economy.taken + half };
    this.taken += half;
    this.missed += 1;
    this.missedNote = `اتأخرت كتير. الراكب دفع ${half} ج.م ونزل · ضايع ${this.missed}`;
    events.push({ kind: "late", textAr: `اتأخرت كتير. الراكب دفع ${half} ج.م ونزل`, amount: half });
    this.phase = "settling";
    this.settleLeft = SETTLE_SECONDS;
  }

  /** A fare that pays nothing: patience, a drive-away, an idle, or a wall. */
  private miss(events: ShiftEvent[], kind: ShiftEventKind, textAr: string) {
    this.missed += 1;
    this.missedNote = this.missed > 1 ? `${textAr} · ضايع ${this.missed}` : textAr;
    events.push({ kind, textAr });
    this.phase = "settling";
    this.settleLeft = SETTLE_SECONDS;
  }

  private next(events: ShiftEvent[]) {
    this.index += 1;
    this.patienceLeft = this.plan.patience;
    this.sawPlayer = false;
    this.fareSeconds = 0;
    this.metres = 0;
    this.fareDamage = 0;
    this.idleSeconds = 0;
    const fare = this.current;
    if (!fare || this.clockLeft <= 0) {
      this.end(events);
      return;
    }
    this.phase = "hailing";
    events.push({ kind: "hail", textAr: `راكب في ${fare.pickup.ar}` });
  }

  private end(events: ShiftEvent[]) {
    if (this.phase === "over") return;
    this.phase = "over";
    this.report = this.reportOf();
    events.push({ kind: "over", textAr: this.report.success ? "خلص الشيفت. نجحت" : "خلص الشيفت. الهدف ما جاش" });
  }

  private reportOf(): ShiftReport {
    // The shift settles once: what the fares earned, what the repairs cost, and
    // what is left. Success is judged on what is left, not on the takings.
    const repairs = this.pendingRepairs();
    const taken = this.economy.taken;
    const cash = taken - repairs;
    const target = this.plan.target;
    const success = cash >= target;
    const stars = !success ? (cash >= target * 0.8 ? 1 : 0) : cash >= target * 1.3 ? 3 : 2;
    return {
      fares: this.plan.fares,
      delivered: this.delivered,
      missed: this.missed,
      taken,
      repairs,
      cash,
      target,
      success,
      stars,
      seconds: Math.round(this.shiftSeconds),
    };
  }
}
