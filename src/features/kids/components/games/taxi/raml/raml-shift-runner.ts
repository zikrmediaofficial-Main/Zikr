import type { GameDifficulty } from "@/lib/games/registry";
import type { RamlChunk } from "./raml-drive";
import { resolvePlaces, type ResolvedPlace } from "./places";
import { RamlShift, type ShiftEvent, type ShiftReport, type ShiftView } from "./passengers";

/**
 * The shift, driven from outside the scene.
 *
 * This is the whole bridge between the street and the game: it reads the car,
 * it puts the two markers down through the scene's own hooks, and it owns no
 * rule about money. The scene draws the passenger and the drop-off; this file
 * only says where they are, which is why the gameplay lane adds no draw calls
 * and no triangles of its own.
 *
 * The hooks are the ones `raml-scene.ts` exposes for exactly this:
 *   snapshot()                                        the car, every frame
 *   setPassengerAt({x,z}) / setDestinationAt({x,z})   the two markers
 *   routeBetweenPoints(a,b)                           road metres, for the budget
 * The id space stays theirs: places.ts resolves its own places to a kerb point
 * and the position forms take it, so no Arabic name is string-matched here.
 */

/** One simulation step. 60 Hz is the rate the shift rules were tuned at. */
const FIXED_STEP = 1 / 60;
/** Most steps one frame may take, so a slow frame cannot spiral. */
const MAX_STEPS_PER_FRAME = 8;
/** A frame longer than this is a stall, not a frame: its time is not caught up. */
const MAX_FRAME_SECONDS = 0.25;

export type ShiftScene = {
  snapshot: () => { x: number; z: number; heading: number; speed: number; damage: number; street?: string };
  setPassengerAt: (point: { x: number; z: number }) => boolean;
  setDestinationAt: (point: { x: number; z: number }) => boolean;
  clearMarkers: () => void;
  routeBetweenPoints: (from: { x: number; z: number }, to: { x: number; z: number }) => { metres: number; points: Array<[number, number]> } | null;
};

export type ShiftRunnerCallbacks = {
  onView: (view: ShiftView) => void;
  onEvent: (event: ShiftEvent) => void;
  onOver: (report: ShiftReport) => void;
  onError: (message: string) => void;
};

export class RamlShiftRunner {
  readonly places: ResolvedPlace[];
  readonly shift: RamlShift;
  private readonly scene: ShiftScene;
  private readonly callbacks: ShiftRunnerCallbacks;
  private frame = 0;
  private last = 0;
  private accumulator = 0;
  private hudClock = 0;
  private paused = false;
  private reported = false;
  /** The last point each marker was put at, so a still marker costs no call. */
  private passengerAt: { x: number; z: number } | null = null;
  private destinationAt: { x: number; z: number } | null = null;
  private cleared = true;

  constructor(options: {
    scene: ShiftScene;
    chunk: RamlChunk;
    difficulty: GameDifficulty;
    seed?: number;
    callbacks: ShiftRunnerCallbacks;
  }) {
    this.scene = options.scene;
    this.callbacks = options.callbacks;
    this.places = resolvePlaces(options.chunk);
    const start = options.scene.snapshot();
    this.shift = new RamlShift({
      places: this.places,
      start: { x: start.x, z: start.z, heading: start.heading },
      difficulty: options.difficulty,
      seed: options.seed,
      routeMetres: (from, to) => options.scene.routeBetweenPoints(from, to)?.metres ?? null,
      // The arrow follows the roads, not the crow line: see passengers.ts.
      routeBearing: (from, to, heading) => {
        const route = options.scene.routeBetweenPoints(from, to);
        if (!route || route.points.length === 0) return null;
        // The first waypoint far enough away to be a direction rather than noise.
        const next = route.points.find(([x, z]) => Math.hypot(x - from.x, z - from.z) >= 12) ?? route.points[route.points.length - 1];
        const turn = Math.atan2(next[1] - from.z, next[0] - from.x) - heading;
        return Math.atan2(Math.sin(turn), Math.cos(turn));
      },
    });
    if (!this.shift.ready) {
      this.callbacks.onError("الخريطة دي مفيهاش أماكن كفاية للمشاوير.");
    }
  }

  /** The props are the scene's, so the gameplay lane adds nothing to the frame. */
  cost() {
    return { calls: 0, triangles: 0, places: this.places.length, fares: this.shift.fares.length };
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    this.last = performance.now();
  }

  start() {
    if (!this.shift.ready || this.frame) return;
    this.last = performance.now();
    this.callbacks.onView(this.shift.view());
    // The same fixed step as the scene, so the passenger's patience and the
    // meter's clock keep real time on a phone that cannot hold 60 fps.
    const loop = (now: number) => {
      const frame = Math.min(MAX_FRAME_SECONDS, (now - this.last) / 1000);
      this.last = now;
      if (!this.paused) {
        this.accumulator += frame;
        let steps = 0;
        while (this.accumulator >= FIXED_STEP && steps < MAX_STEPS_PER_FRAME) {
          this.step(FIXED_STEP);
          this.accumulator -= FIXED_STEP;
          steps += 1;
        }
        if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;
      }
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  dispose() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private step(dt: number) {
    const snapshot = this.scene.snapshot();
    const events = this.shift.update(
      { x: snapshot.x, z: snapshot.z, speed: snapshot.speed, heading: snapshot.heading, damage: snapshot.damage, street: snapshot.street },
      dt,
    );
    for (const event of events) this.callbacks.onEvent(event);

    this.place();

    this.hudClock += dt;
    if (this.hudClock >= 0.1 || this.shift.over) {
      this.hudClock = 0;
      this.callbacks.onView(this.shift.view());
    }

    if (this.shift.over && !this.reported) {
      this.reported = true;
      const report = this.shift.view().report;
      if (report) this.callbacks.onOver(report);
    }
  }

  /**
   * The two markers follow the shift, not the car: the passenger stands at the
   * kerb until they are picked up, and the drop-off only appears once somebody
   * is in the cab with somewhere to be. Each is put down once per place, not
   * once per frame.
   */
  private place() {
    const stage = this.shift.stage;
    const target = this.shift.target;

    // Between fares the street carries no mark: a passenger who has been set
    // down is not still standing at the kerb waving, and the drop-off ring has
    // been reached. One call per fare, not one per frame.
    if (stage === "settling" || stage === "over") {
      if (!this.cleared) {
        this.scene.clearMarkers();
        this.passengerAt = null;
        this.destinationAt = null;
        this.cleared = true;
      }
      return;
    }
    this.cleared = false;
    if (!target) return;

    if (stage === "hailing" && !samePoint(this.passengerAt, target)) {
      this.scene.setPassengerAt({ x: target.x, z: target.z });
      this.passengerAt = { x: target.x, z: target.z };
    }
    if (stage === "onboard" && !samePoint(this.destinationAt, target)) {
      this.scene.setDestinationAt({ x: target.x, z: target.z });
      this.destinationAt = { x: target.x, z: target.z };
    }
  }
}

function samePoint(a: { x: number; z: number } | null, b: { x: number; z: number }) {
  return Boolean(a) && Math.abs(a!.x - b.x) < 0.01 && Math.abs(a!.z - b.z) < 0.01;
}
