import * as THREE from "three";
import type { GameDifficulty } from "@/lib/games/registry";
import type { GameSoundEvent } from "@/lib/games/tone-feedback";
import { getAlexandriaTaxiRules, taxiFareFor, type TaxiLane } from "@/lib/games/taxi";
import {
  FARE_BASE,
  CLOSE_PASS_BONUS,
  farePayout,
  getRidePlan,
  hazardsFor,
  laneCentre,
  passengerStops,
  rideOutcome,
  rideScore,
  rideSpeed,
  rideStage,
  starsFor,
  TAXI_LANES,
  type Hazard,
  type PassengerStop,
  type RidePlan,
} from "@/lib/games/taxi-ride";
import { ROUTE_STAGES, stageAt } from "@/lib/games/taxi-ride";
import {
  createCarModel,
  createHazardModel,
  createPassengerModel,
  createShadow,
  createShadowTexture,
  createTaxiModel,
} from "@/features/kids/components/games/taxi/taxi-art";
import { createScenery, type Scenery } from "@/features/kids/components/games/taxi/taxi-scenery";
import type { WorldHud } from "@/features/kids/components/games/world-game-stage";

export type RideCallbacks = {
  onHud: (hud: WorldHud) => void;
  onFeedback: (text: string) => void;
  onFare: (fare: { seconds: number; combo: number; best: number }) => void;
  onResult: (hud: WorldHud) => void;
  onSound: (event: GameSoundEvent) => void;
  onDistrict: (label: string, index: number) => void;
  onLives: (hearts: number) => void;
  onReady: () => void;
  onError: (message: string) => void;
};

type EngineOptions = {
  canvas: HTMLCanvasElement;
  difficulty: GameDifficulty;
  isEnglish: boolean;
  callbacks: RideCallbacks;
};

type TrafficCar = { mesh: THREE.Mesh; lane: TaxiLane; route: number; speed: number; passed: boolean };

const CAR_COLOURS = [0xd9d3c4, 0x8fb7a6, 0xb8875f, 0x6f8fb0, 0xc9a6a6, 0xa8b7c9];

/**
 * The 3D ride. Everything that moves lives here; the React component only owns
 * the overlays and the copy.
 */
export class TaxiRideEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly difficulty: GameDifficulty;
  private readonly callbacks: RideCallbacks;
  private readonly plan: RidePlan;
  private readonly rules;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private scenery: Scenery;
  private taxi = new THREE.Group();
  private taxiShadow: THREE.Mesh;
  private cars: TrafficCar[] = [];
  private passengerGroups = new Map<number, THREE.Group>();
  private hazardGroups = new Map<number, THREE.Group>();
  private stops: PassengerStop[] = [];
  private hazards: Hazard[] = [];
  private readonly shadowTexture: THREE.Texture;

  private isEnglish: boolean;
  private travelled = 0;
  private taxiX = 0;
  private lane: TaxiLane = 1;
  private hearts: number;
  private delivered = 0;
  private fares = 0;
  private mistakes = 0;
  private invulnerable = 0;
  private stage = 0;
  private district = 0;
  private outcome: "driving" | "won" | "lost-hearts" | "lost-time" = "driving";
  private activeStop: PassengerStop | null = null;
  private activeDestinationAt = 0;
  private fareStartedAt = 0;
  private fareSeconds = 0;
  private combo = 0;
  private best = 0;
  private stars = 0;
  private servedStop: Set<number> = new Set();
  private missedStop: Set<number> = new Set();
  private paused = false;
  private disposed = false;
  private rafId = 0;
  private lastFrame = 0;
  private lastHud = 0;
  private time = 0;
  private frameTimes: number[] = [];
  private quality: "high" | "low" = "high";
  private pixelRatio = 1;
  private shake = 0;
  private resizeObserver: ResizeObserver | null = null;
  private started = false;

  constructor(options: EngineOptions) {
    this.canvas = options.canvas;
    this.difficulty = options.difficulty;
    this.callbacks = options.callbacks;
    this.isEnglish = options.isEnglish;
    this.plan = getRidePlan(options.difficulty);
    this.rules = getAlexandriaTaxiRules(options.difficulty);
    this.hearts = this.plan.hearts;
    try {
      this.best = Number(window.localStorage.getItem("zikr.taxi.best") ?? 0) || 0;
    } catch {
      this.best = 0;
    }

    // Multisampling is the most expensive thing a phone does for this scene and
    // it is invisible at a 390pt width once the pixel ratio is above 1, so it is
    // only asked for on a 1x screen.
    const ratio = window.devicePixelRatio || 1;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: ratio < 1.5,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.pixelRatio = Math.min(ratio, 1.75);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.3, 340);
    this.camera.position.set(0, 5.1, 11.2);
    this.camera.lookAt(0, 0.6, -20);

    this.scene.add(new THREE.HemisphereLight(0xfff3d6, 0x6b5a3e, 1.15));
    const sun = new THREE.DirectionalLight(0xfff0c8, 1.5);
    sun.position.set(12, 22, 8);
    this.scene.add(sun);

    this.shadowTexture = createShadowTexture();
    this.scenery = createScenery(this.scene, this.plan, this.quality);

    this.taxi = createTaxiModel();
    this.taxi.position.set(0, 0, 0);
    this.scene.add(this.taxi);
    this.taxiShadow = createShadow(this.shadowTexture, 3.4, 5.2);
    this.scene.add(this.taxiShadow);

    this.buildActors();
    this.resize();
    this.callbacks.onLives(this.hearts);

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas);
    }
    if (process.env.NODE_ENV !== "production") {
      // Review scaffolding: jump the ride to a stage so each landmark can be
      // photographed without driving the whole Corniche. Never in production.
      (window as unknown as { __taxiSeek?: (progress: number, lane?: number) => void }).__taxiSeek = (progress: number, lane?: number) => {
        if (typeof lane === "number") {
          this.lane = Math.max(0, Math.min(TAXI_LANES - 1, lane)) as TaxiLane;
        }
        this.travelled = Math.max(0, Math.min(0.999, progress)) * this.plan.goalDistance;
        this.district = stageAt(this.travelled, this.plan);
        this.stage = rideStage(this.travelled / this.plan.goalDistance, this.plan);
        const place = ROUTE_STAGES[this.district];
        this.callbacks.onDistrict(this.isEnglish ? place.nameEn : place.nameAr, this.district);
      };
      (window as unknown as { __taxiStats?: () => unknown }).__taxiStats = () => ({
        calls: this.renderer.info.render.calls,
        triangles: this.renderer.info.render.triangles,
        geometries: this.renderer.info.memory.geometries,
        textures: this.renderer.info.memory.textures,
        pixelRatio: this.pixelRatio,
        quality: this.quality,
      });
    }
    this.callbacks.onReady();
  }

  private say(ar: string, en: string) {
    this.callbacks.onFeedback(this.isEnglish ? en : ar);
  }

  private buildActors() {
    const seed = this.difficulty.length * 977 + 31;
    this.stops = passengerStops(this.plan, seed);
    this.hazards = hazardsFor(this.plan, seed, this.stops);

    for (const stop of this.stops) {
      const group = createPassengerModel(stop.look);
      group.visible = false;
      this.scene.add(group);
      this.passengerGroups.set(stop.id, group);
    }
    for (const hazard of this.hazards) {
      const group = createHazardModel(hazard.kind);
      group.visible = false;
      this.scene.add(group);
      this.hazardGroups.set(hazard.id, group);
    }
    for (let i = 0; i < 6; i += 1) {
      const mesh = createCarModel(CAR_COLOURS[i % CAR_COLOURS.length]);
      this.scene.add(mesh);
      this.cars.push({ mesh, lane: (i % TAXI_LANES) as TaxiLane, route: 0, speed: 10, passed: false });
    }
    this.spawnTraffic(true);
  }

  private trafficCount() {
    const base = this.plan.trafficPerStage[Math.min(this.stage, this.plan.trafficPerStage.length - 1)];
    const thickens = Math.floor((this.travelled / this.plan.goalDistance) * 2);
    return Math.min(6, base + thickens);
  }

  private spawnTraffic(initial: boolean) {
    const speed = rideSpeed(this.plan, this.stage);
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i];
      car.lane = ((i * 2 + Math.floor(Math.random() * TAXI_LANES)) % TAXI_LANES) as TaxiLane;
      car.speed = speed * (0.55 + Math.random() * 0.3);
      car.route = initial
        ? this.travelled + 70 + i * 42 + Math.random() * 20
        : this.travelled + 150 + Math.random() * 90;
      car.mesh.position.set(laneCentre(car.lane), 0, -(car.route - this.travelled));
    }
  }

  private resize() {
    const parent = this.canvas.parentElement;
    const width = parent?.clientWidth || this.canvas.clientWidth || 360;
    const height = parent?.clientHeight || this.canvas.clientHeight || 480;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.lastFrame = performance.now();
    this.say("سُق حتى تجد راكبًا واقفًا على الرصيف.", "Drive until you spot a passenger on the kerb.");
    this.loop(this.lastFrame);
  }

  /** Stars and best for the panel that shows the run's result. */
  resultSummary() {
    return { stars: this.stars, best: this.best };
  }

  /**
   * The best this account has on record, so a child on a new device starts from
   * where they left off instead of from zero.
   */
  seedBest(best: number) {
    if (!Number.isFinite(best) || best <= this.best) return;
    this.best = best;
    try {
      window.localStorage.setItem("zikr.taxi.best", String(best));
    } catch {
      // Private mode: the account's number still stands for this run.
    }
  }

  setPaused(value: boolean) {
    this.paused = value;
  }

  steer(direction: -1 | 1) {
    if (this.paused || this.outcome !== "driving") return;
    const next = Math.max(0, Math.min(TAXI_LANES - 1, this.lane + direction)) as TaxiLane;
    if (next === this.lane) return;
    this.lane = next;
    this.callbacks.onSound("move");
  }

  /** Arriving at the place the passenger named completes the fare. */
  private completeFare() {
    if (!this.activeStop) return;
    const stop = this.activeStop;
    const seconds = Math.max(0, this.time - this.fareStartedAt);
    const payout = farePayout({ seconds, combo: this.combo });
    this.fares += payout.total;
    this.delivered += 1;
    this.combo += 1;
    this.activeStop = null;
    this.activeDestinationAt = 0;
    this.fareSeconds = 0;
    this.callbacks.onSound("success");
    const place = ROUTE_STAGES[stop.destination];
    this.say(
      `وصلت ${place.nameAr}. +${payout.total} جنيه${this.combo > 1 ? ` · تركيبة ×${this.combo}` : ""}`,
      `Arrived at ${place.nameEn}. +${payout.total}${this.combo > 1 ? ` · combo x${this.combo}` : ""}`,
    );
    const running = rideScore({ fares: this.fares, travelled: this.travelled, hearts: this.hearts });
    if (running > this.best) {
      this.best = running;
      try {
        window.localStorage.setItem("zikr.taxi.best", String(running));
      } catch {
        // storage can be blocked; the run still counts for this session
      }
    }
    this.callbacks.onFare({ seconds, combo: this.combo, best: this.best });
    this.pushHud(true);
    this.checkOutcome();
  }

  private pushHud(force = false) {
    const now = performance.now();
    if (!force && now - this.lastHud < 180) return;
    this.lastHud = now;
    if (this.activeStop) {
      this.callbacks.onFare({ seconds: Math.max(0, this.time - this.fareStartedAt), combo: this.combo, best: this.best });
    }
    this.callbacks.onHud({
      score: rideScore({ fares: this.fares, travelled: this.travelled, hearts: this.hearts }),
      collectibles: this.delivered,
      distance: Math.floor(this.travelled),
      combo: this.combo,
      level: this.district + 1,
      completed: this.outcome === "won",
      mistakes: this.mistakes,
      timeSeconds: Math.floor(this.time),
    });
  }

  private checkOutcome() {
    const outcome = rideOutcome({
      delivered: this.delivered,
      hearts: this.hearts,
      travelled: this.travelled,
      plan: this.plan,
    });
    if (outcome === "driving" || this.outcome !== "driving") return;
    this.outcome = outcome;
    const hud: WorldHud = {
      score: rideScore({ fares: this.fares, travelled: this.travelled, hearts: this.hearts }),
      collectibles: this.delivered,
      distance: Math.floor(this.travelled),
      combo: this.combo,
      level: this.district + 1,
      completed: outcome === "won",
      mistakes: this.mistakes,
      timeSeconds: Math.floor(this.time),
    };
    this.stars = starsFor({ score: hud.score, plan: this.plan });
    this.callbacks.onHud(hud);
    this.callbacks.onSound(outcome === "won" ? "success" : "miss");
    this.say(
      outcome === "won"
        ? "وصلت بنهاية الكورنيش وكل الركاب في أمان."
        : outcome === "lost-hearts"
          ? "انتهت المحاولات. أعد الجولة وخذ بالك من الطريق."
          : "انتهى الطريق قبل أن تُكمل الركاب. جرّب مرة أخرى.",
      outcome === "won"
        ? "You reached the end of the Corniche with every passenger safe."
        : outcome === "lost-hearts"
          ? "No tries left. Restart and keep an eye on the road."
          : "The route ended before the passengers were done. Try again.",
    );
    this.callbacks.onResult(hud);
  }

  private loop = (now: number) => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);
    const raw = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.min(0.05, Math.max(0, raw));
    // If the device cannot hold 40fps the ride drops resolution in two steps
    // before it drops frames, because a soft frame reads better than a stutter.
    if (raw > 0 && raw < 0.5) {
      this.frameTimes.push(raw * 1000);
      if (this.frameTimes.length >= 30) {
        const average = this.frameTimes.reduce((sum, value) => sum + value, 0) / this.frameTimes.length;
        this.frameTimes = [];
        if (average > 25 && this.pixelRatio > 1) {
          this.pixelRatio = this.pixelRatio > 1.2 ? Math.max(1, this.pixelRatio - 0.4) : 1;
          this.renderer.setPixelRatio(this.pixelRatio);
          this.quality = "low";
        }
      }
    }
    if (!this.paused) this.update(dt);
    this.render();
  };

  private update(dt: number) {
    this.time += dt;
    if (this.invulnerable > 0) this.invulnerable = Math.max(0, this.invulnerable - dt);
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.4);

    if (this.outcome === "driving") {
      const stage = rideStage(this.travelled / this.plan.goalDistance, this.plan);
      if (stage !== this.stage) {
        this.stage = stage;
        this.spawnTraffic(false);
        this.say("مرحلة أسرع. خُد بالك من الطريق.", "A faster stage. Keep watching the road.");
      }
      const speed = rideSpeed(this.plan, stage);
      this.travelled += speed * dt;

      const district = stageAt(this.travelled, this.plan);
      if (district !== this.district) {
        this.district = district;
        const stage = ROUTE_STAGES[district];
        this.callbacks.onDistrict(this.isEnglish ? stage.nameEn : stage.nameAr, district);
      }
      this.checkStops();
      this.checkArrival();
      this.checkHazards();
      this.pushHud();
    }

    // Taxi eases into its lane instead of snapping between lanes.
    const target = laneCentre(this.lane);
    this.taxiX += (target - this.taxiX) * Math.min(1, dt * 9);
    this.taxi.position.x = this.taxiX;
    this.taxi.rotation.z = (target - this.taxiX) * 0.06;
    this.taxiShadow.position.x = this.taxiX;

    // Traffic keeps its own pace on the route.
    const visibleCars = this.trafficCount();
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i];
      const visible = i < visibleCars && this.outcome === "driving";
      car.mesh.visible = visible;
      if (!visible) continue;
      car.route += car.speed * dt;
      const z = -(car.route - this.travelled);
      car.mesh.position.set(laneCentre(car.lane), 0, z);
      if (z > 26) {
        car.route = this.travelled + 170 + Math.random() * 90;
        car.lane = Math.floor(Math.random() * TAXI_LANES) as TaxiLane;
        car.speed = rideSpeed(this.plan, this.stage) * (0.5 + Math.random() * 0.3);
        car.passed = false;
        car.mesh.position.set(laneCentre(car.lane), 0, -(car.route - this.travelled));
      }
      if (Math.abs(z) < 2.3 && car.lane === this.lane && this.invulnerable <= 0) this.hit("car");
      // A close pass: the car slips by in the next lane without a touch.
      if (!car.passed && z > 0 && Math.abs(car.lane - this.lane) === 1 && this.outcome === "driving") {
        car.passed = true;
        this.fares += CLOSE_PASS_BONUS;
        this.callbacks.onSound("move");
      }
    }

    for (const stop of this.stops) {
      const group = this.passengerGroups.get(stop.id);
      if (!group) continue;
      const z = -(stop.at - this.travelled);
      const gone = this.servedStop.has(stop.id);
      group.visible = !gone && z < 22 && z > -46 && this.outcome === "driving";
      if (!group.visible) continue;
      group.position.set(stop.lane === 2 ? 6.2 : -6.2, Math.sin(this.time * 2.6 + stop.id) * 0.04, z);
    }

    for (const hazard of this.hazards) {
      const group = this.hazardGroups.get(hazard.id);
      if (!group) continue;
      const z = -(hazard.at - this.travelled);
      group.visible = z < 16 && z > -34;
      if (!group.visible) continue;
      group.position.set(laneCentre(hazard.lane), 0, z);
    }

    this.scenery.update(dt, this.travelled);
    this.updateCamera(dt);
  }

  /**
   * The fare a passenger asked for ends at their landmark, not at the bumper:
   * the clock stops when the taxi reaches the place they named.
   */
  private checkArrival() {
    if (!this.activeStop) return;
    if (this.travelled < this.activeDestinationAt - 6) return;
    this.completeFare();
  }

  private checkStops() {
    for (const stop of this.stops) {
      if (this.servedStop.has(stop.id) || this.missedStop.has(stop.id)) continue;
      const gap = stop.at - this.travelled;
      if (gap < 0 && gap > -12) this.missedStop.add(stop.id);
      if (Math.abs(gap) > 2.6) continue;
      if (stop.lane !== this.lane) continue;
      this.boardPassenger(stop);
      return;
    }
  }

  private boardPassenger(stop: PassengerStop) {
    this.activeStop = stop;
    this.activeDestinationAt = stop.destinationAt;
    this.fareStartedAt = this.time;
    this.callbacks.onSound("success");
    const place = ROUTE_STAGES[stop.destination];
    this.say(
      `${place.askAr}: ${place.nameAr}`,
      `${place.askEn}: ${place.nameEn}`,
    );
  }

  private checkHazards() {
    for (const hazard of this.hazards) {
      if (Math.abs(hazard.at - this.travelled) > 1.7) continue;
      if (hazard.lane !== this.lane) continue;
      if (this.invulnerable > 0) return;
      this.hit(hazard.kind);
      return;
    }
  }

  private hit(kind: string) {
    this.hearts -= 1;
    this.combo = 0;
    this.callbacks.onLives(this.hearts);
    this.invulnerable = 1.4;
    this.shake = 1;
    this.callbacks.onSound("miss");
    this.say(
      kind === "car" ? "احترس! سيارة أمامك. غيّر المسار أبكر." : "احترس! عائق في مسارك.",
      kind === "car" ? "Careful, a car ahead. Change lanes earlier." : "Careful, an obstacle in your lane.",
    );
    this.pushHud(true);
    this.checkOutcome();
  }

  private updateCamera(dt: number) {
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.35 : 0;
    const targetX = this.taxiX * 0.8 + shakeX;
    this.camera.position.x += (targetX - this.camera.position.x) * Math.min(1, dt * 6);
    this.camera.position.y = 5.1 + Math.sin(this.time * 1.6) * 0.05;
    this.camera.position.z = 11.2;
    this.camera.lookAt(this.taxiX * 0.6, 0.7, -21);
  }

  private render() {
    this.renderer.render(this.scene, this.camera);
  }

  restart() {
    this.travelled = 0;
    this.taxiX = 0;
    this.lane = 1;
    this.hearts = this.plan.hearts;
    this.delivered = 0;
    this.fares = 0;
    this.mistakes = 0;
    this.invulnerable = 0;
    this.stage = 0;
    this.district = 0;
    this.outcome = "driving";
    this.activeStop = null;
    this.activeDestinationAt = 0;
    this.servedStop.clear();
    this.missedStop.clear();
    this.time = 0;
    this.combo = 0;
    this.fareSeconds = 0;
    this.fareStartedAt = 0;
    this.callbacks.onLives(this.hearts);
    for (const [id, group] of this.passengerGroups) {
      group.visible = false;
      if (!this.stops.some(stop => stop.id === id)) group.removeFromParent();
    }
    this.spawnTraffic(true);
    this.pushHud(true);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.scenery.dispose();
    this.taxi.traverse(object => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = mesh.material as THREE.Material | undefined;
      material?.dispose();
    });
    for (const car of this.cars) {
      car.mesh.geometry.dispose();
      (car.mesh.material as THREE.Material).dispose();
    }
    for (const group of this.passengerGroups.values()) {
      group.traverse(object => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as THREE.Material | undefined;
        material?.dispose();
      });
    }
    for (const group of this.hazardGroups.values()) {
      group.traverse(object => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        const material = mesh.material as THREE.Material | undefined;
        material?.dispose();
      });
    }
    this.shadowTexture.dispose();
    this.renderer.dispose();
  }
}
