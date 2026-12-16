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
  passengerStops,
  pointInCarriageway,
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
import { stageAt } from "@/lib/games/taxi-ride";
import { issueTicket, payFare, type Ticket } from "@/lib/games/taxi-consequences";

/** A fare can come out negative when a ticket is bigger than the ride, and "+-528" is not a number anyone reads. */
function signed(amount: number): string {
  return amount >= 0 ? `+${amount}` : `${amount}`;
}
import {
  createCarModel,
  createHazardModel,
  createPassengerModel,
  createShadow,
  createShadowTexture,
  createTaxiModel,
} from "@/features/kids/components/games/taxi/taxi-art";
import { TaxiAudio } from "@/features/kids/components/games/taxi/taxi-audio";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { SSAOPass } from "three/examples/jsm/postprocessing/SSAOPass.js";
import {
  buildCityGraph,
  CITY_DISTRICTS,
  routeBetween,
  type CityGraph,
  type DistrictId,
  type Route,
} from "@/features/kids/components/games/taxi/city-graph";
import { createCityScenery, ROAD_WIDTH, type CityScenery } from "@/features/kids/components/games/taxi/city-scene";
import { RoutePath } from "@/features/kids/components/games/taxi/taxi-drive";
import type { WorldHud } from "@/features/kids/components/games/world-game-stage";

export type RideCallbacks = {
  onHud: (hud: WorldHud) => void;
  onFeedback: (text: string) => void;
  onFare: (fare: { seconds: number; combo: number; best: number; lastNet: number | null }) => void;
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

/** Carriageway width in metres, by the class of street the point is on. */
function widthOfStreet(street: string): number {
  return street === "corniche" ? 14 : street === "artery" ? 14 : 9;
}

/**
 * The shift's route: a drive through the real city, not down one straight
 * road. Each leg ends at the node of the next district that is furthest from
 * where the taxi stands, so the drive crosses districts and turns at their
 * junctions instead of running along one street forever.
 */
const TOUR: DistrictId[] = [
  "anfushi",
  "shatbi",
  "campchezar",
  "ibrahimiya",
  "sporting",
  "cleopatra",
  "sanstefano",
  "sidibishr",
  "montazah",
  "maamoura",
  "sidigaber",
  "raml",
  "komeldikka",
];

/**
 * The two ends of a district's sea front, west first, or nothing when the
 * district has no Corniche edge.
 */
function coastEnds(graph: CityGraph, district: DistrictId): number[] {
  const ids = graph.edges
    .filter((e) => e.street === "corniche" && e.district === district)
    .flatMap((e) => [e.a, e.b]);
  if (!ids.length) return [];
  const unique = [...new Set(ids)].map((id) => ({ id, x: graph.nodes[id].x }));
  unique.sort((left, right) => left.x - right.x);
  const west = unique[0].id;
  const east = unique[unique.length - 1].id;
  return west === east ? [] : [west, east];
}

/**
 * Districts the tour drives along the sea front. A tour that never touches the
 * Corniche throws away the one thing that says Alexandria rather than any city
 * with yellow taxis, so the route takes the coast road end to end through
 * Manshiya before turning inland again.
 */
const SEA_LEG: DistrictId[] = ["shatbi", "sanstefano"];

export function tourRoute(graph: CityGraph, metres: number): Route {
  let from = graph.districtNodes[TOUR[0]][0];
  const nodes: number[] = [from];
  const edges: number[] = [];
  let total = 0;
  let leg = 1;
  let guard = 0;
  // A leg is either a district, where the far node is chosen, or an explicit
  // node on the sea front.
  const stops: Array<DistrictId | number> = [];
  for (const district of TOUR) {
    const ends = SEA_LEG.includes(district) ? coastEnds(graph, district) : [];
    if (ends.length === 2) stops.push(ends[0], ends[1]);
    else stops.push(district);
  }
  while (total < metres && guard < 80) {
    guard += 1;
    const stop = stops[leg % stops.length];
    if (typeof stop === "number") {
      const found = stop === from ? null : routeBetween(graph, from, stop);
      if (found && found.metres >= 20) {
        nodes.pop();
        nodes.push(...found.nodes);
        edges.push(...found.edges);
        total += found.metres;
        from = nodes[nodes.length - 1];
      }
      leg += 1;
      continue;
    }
    const target = stop;
    const candidates = graph.districtNodes[target];
    const here = graph.nodes[from];
    let best = candidates[0];
    let bestGap = -1;
    for (const id of candidates) {
      const node = graph.nodes[id];
      const gap = Math.hypot(node.x - here.x, node.z - here.z);
      if (gap > bestGap) {
        bestGap = gap;
        best = id;
      }
    }
    const found = best === from ? null : routeBetween(graph, from, best);
    if (!found || found.metres < 20) {
      leg += 1;
      continue;
    }
    nodes.pop();
    nodes.push(...found.nodes);
    edges.push(...found.edges);
    total += found.metres;
    from = nodes[nodes.length - 1];
    leg += 1;
  }
  return { nodes, edges, metres: total };
}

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
  private readonly graph: CityGraph;
  private readonly route: RoutePath;
  private city: CityScenery;
  private taxi = new THREE.Group();
  private taxiShadow: THREE.Mesh;
  private cars: TrafficCar[] = [];
  private passengerGroups = new Map<number, THREE.Group>();
  private hazardGroups = new Map<number, THREE.Group>();
  private stops: PassengerStop[] = [];
  private readonly audio = new TaxiAudio();
  private markerPool: THREE.Mesh | null = null;
  private markerGlow: THREE.Sprite | null = null;
  private markerStem: THREE.Sprite | null = null;
  private markerParts: Array<THREE.Mesh | THREE.Sprite> = [];
  private eyeBias = 0;
  private composer: EffectComposer | null = null;
  private grade: ShaderPass | null = null;
  private ssao: SSAOPass | null = null;
  private hazards: Hazard[] = [];
  private readonly shadowTexture: THREE.Texture;

  private isEnglish: boolean;
  private travelled = 0;
  private taxiX = 0;
  private lane: TaxiLane = 1;
  private hearts: number;
  private delivered = 0;
  private fares = 0;
  private lastNetFare: number | null = null;
  private mistakes = 0;
  /** Tickets taken during this shift, settled out of the next fare. */
  private tickets: Ticket[] = [];
  private invulnerable = 0;
  private stage = 0;
  private district = 0;
  private outcome: "driving" | "won" | "lost-hearts" | "lost-time" = "driving";
  private activeStop: PassengerStop | null = null;
  /** When the car came to rest at the current stop, for the arrival-then-boarding shot. */
  private dwellStart = 0;
  /** Smoothed ground speed in m/s, so the stop camera can tell rest from driving. */
  private restSpeed = 99;
  private prevTravelled = 0;
  /** Seconds left holding at a kerb while the passenger gets in. */
  private stopHold = 0;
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
    // Far enough to take in the sea: the water runs 460 m out from the
    // Corniche, and a far plane at 340 cut it off against the sky.
    // A real frame, not a model viewer: shadows that put objects on the ground,
    // a filmic curve so the sky does not clip to white, and a post chain for the
    // grade. Tone mapping lives in the OutputPass at the end of the chain.
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.3, 760);
    this.camera.position.set(0, 5.1, 11.2);
    this.camera.lookAt(0, 0.6, -20);

    // The city brings its own sky and its own two lights, tuned to the street:
    // a warm sun, a cool fill and a bounce off the sea. Lighting the scene
    // twice here is what turned the asphalt pale and flattened the facades.
    this.renderer.setClearColor(0xdad2bf, 1);

    this.shadowTexture = createShadowTexture();
    // The world is the city: the streets the player sees are the streets the
    // taxi drives, so the route is walked on the same graph the scenery is
    // built from.
    this.graph = buildCityGraph();
    this.route = new RoutePath(this.graph, tourRoute(this.graph, this.plan.goalDistance + 120));
    this.city = createCityScenery(this.scene, this.graph);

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
        // A jump is not speed. Without this the rest estimate carries the jump
        // for seconds of frames and the stop camera refuses to engage.
        this.prevTravelled = this.travelled;
        this.restSpeed = 0;
        this.district = stageAt(this.travelled, this.plan);
        this.stage = rideStage(this.travelled / this.plan.goalDistance, this.plan);
        const place = this.districtName(this.travelled);
        this.callbacks.onDistrict(this.isEnglish ? place.en : place.ar, this.district);
      };
      (window as unknown as { __taxiSnap?: () => void }).__taxiSnap = () => {
        // The camera eases toward the taxi at seven per second, which is right
        // for driving and wrong for a jump: after a seek it would photograph the
        // street it was in a moment ago. Snap it, then let it ease as normal.
        const behind = this.route.at(this.travelled - 8.5, this.taxiX * 0.45);
        this.camera.position.set(behind.x, 2.3, behind.z);
        const heading = this.route.at(this.travelled).heading;
        this.camera.lookAt(
          this.taxi.position.x + Math.sin(heading) * 10,
          1.15,
          this.taxi.position.z + Math.cos(heading) * 10,
        );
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
    // A passenger stands on a pavement. Measured on this route, one stop's kerb
    // spot sat 0.22 m from a crossing street's centreline while the street the
    // ride was on passed 6.1 m away, so that stop put a person in the middle of
    // a road and no kerb or pavement geometry could have made it right. Stops
    // that land in another carriageway walk forward until they are clear.
    const carriageways = this.graph.edges.map((edge) => {
      const a = this.graph.nodes[edge.a];
      const b = this.graph.nodes[edge.b];
      return { ax: a.x, az: a.z, bx: b.x, bz: b.z, halfWidth: ROAD_WIDTH[edge.street] / 2 };
    });
    this.stops = this.stops.map((stop) => {
      let at = stop.at;
      for (let guard = 0; guard < 16; guard += 1) {
        const own = this.route.at(at).edge;
        const spot = this.route.at(at, this.kerbOffset(stop.lane, at));
        const others = carriageways.filter((_, index) => index !== own);
        if (!pointInCarriageway({ x: spot.x, z: spot.z }, others)) break;
        at += 2.5;
      }
      return at === stop.at ? stop : { ...stop, at };
    });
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
    this.buildMarker();
    this.spawnTraffic(true);
  }

  /**
   * The stop marker: a pool of light on the kerb and a soft glow above the
   * passenger's head.
   *
   * Two parts, because they answer two moments. The pool makes a stop a place
   * you can see coming from forty metres. The glow sits high enough to clear the
   * taxi roof, so when the car is alongside and its own body is between the
   * camera and the kerb you still know where the passenger is. Both are soft and
   * additive, in the gold the fare clock and the combo already use, with no
   * outline and no bobbing: a videogame arrow in a city trying to look like
   * Alexandria would undo the street.
   */
  private buildMarker() {
    const pool = document.createElement("canvas");
    pool.width = 128;
    pool.height = 128;
    const poolContext = pool.getContext("2d") as CanvasRenderingContext2D;
    const poolGradient = poolContext.createRadialGradient(64, 64, 4, 64, 64, 62);
    poolGradient.addColorStop(0, "rgba(199,168,107,0.55)");
    poolGradient.addColorStop(0.55, "rgba(199,168,107,0.22)");
    poolGradient.addColorStop(1, "rgba(199,168,107,0)");
    poolContext.fillStyle = poolGradient;
    poolContext.fillRect(0, 0, 128, 128);
    const poolTexture = new THREE.CanvasTexture(pool);
    poolTexture.colorSpace = THREE.SRGBColorSpace;

    const glow = document.createElement("canvas");
    glow.width = 128;
    glow.height = 128;
    const glowContext = glow.getContext("2d") as CanvasRenderingContext2D;
    // A glow is a light, and a light needs something dark to land on. Additive
    // gold vanished over pale pavement, so the chevron carries its own contrast:
    // a soft dark rim under a bright core, drawn with ordinary alpha. It still
    // reads as a soft glow rather than an icon, because the rim is blurred and
    // there is no hard outline anywhere.
    const halo = glowContext.createRadialGradient(64, 64, 2, 64, 64, 60);
    halo.addColorStop(0, "rgba(58,46,26,0.20)");
    halo.addColorStop(0.62, "rgba(58,46,26,0.07)");
    halo.addColorStop(1, "rgba(58,46,26,0)");
    glowContext.fillStyle = halo;
    glowContext.fillRect(0, 0, 128, 128);
    glowContext.lineCap = "round";
    glowContext.lineJoin = "round";
    const chevron = () => {
      glowContext.beginPath();
      glowContext.moveTo(34, 44);
      glowContext.lineTo(64, 74);
      glowContext.lineTo(94, 44);
      glowContext.stroke();
    };
    glowContext.shadowColor = "rgba(30,24,14,0.55)";
    glowContext.shadowBlur = 16;
    glowContext.strokeStyle = "rgba(38,29,16,0.88)";
    glowContext.lineWidth = 26;
    chevron();
    glowContext.shadowColor = "rgba(199,168,107,0.85)";
    glowContext.shadowBlur = 10;
    glowContext.strokeStyle = "rgba(255,250,236,1)";
    glowContext.lineWidth = 12;
    chevron();
    const glowTexture = new THREE.CanvasTexture(glow);
    glowTexture.colorSpace = THREE.SRGBColorSpace;

    const poolMaterial = new THREE.MeshBasicMaterial({
      map: poolTexture,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const poolMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), poolMaterial);
    poolMesh.rotation.x = -Math.PI / 2;
    poolMesh.position.y = 0.2;
    poolMesh.renderOrder = 2;
    this.scene.add(poolMesh);

    const glowMaterial = new THREE.SpriteMaterial({
      map: glowTexture,
      transparent: true,
      depthWrite: false,
      fog: false,
    });
    const glowSprite = new THREE.Sprite(glowMaterial);
    glowSprite.scale.set(1.5, 1.5, 1);
    glowSprite.renderOrder = 3;
    this.scene.add(glowSprite);

    // A thin stem from the kerb up to the chevron. Without it the glow floats:
    // seen from a hundred metres it is a pale shape hanging in the sky with
    // nothing under it, and the one thing a marker must never look like is a
    // lantern in the air. A sprite always faces the camera, so a narrow tall one
    // reads as a post from any angle.
    const stem = document.createElement("canvas");
    stem.width = 8;
    stem.height = 128;
    const stemContext = stem.getContext("2d") as CanvasRenderingContext2D;
    const stemGradient = stemContext.createLinearGradient(0, 0, 0, 128);
    stemGradient.addColorStop(0, "rgba(255,250,236,0)");
    stemGradient.addColorStop(0.15, "rgba(255,250,236,0.75)");
    stemGradient.addColorStop(0.9, "rgba(255,250,236,0.45)");
    stemGradient.addColorStop(1, "rgba(255,250,236,0)");
    stemContext.fillStyle = stemGradient;
    stemContext.fillRect(2, 0, 4, 128);
    const stemTexture = new THREE.CanvasTexture(stem);
    stemTexture.colorSpace = THREE.SRGBColorSpace;
    const stemSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: stemTexture, transparent: true, depthWrite: false, fog: false }),
    );
    stemSprite.scale.set(0.45, 2.7, 1);
    stemSprite.renderOrder = 3;
    this.scene.add(stemSprite);

    this.markerPool = poolMesh;
    this.markerGlow = glowSprite;
    this.markerStem = stemSprite;
    this.markerParts = [poolMesh, glowSprite, stemSprite];
  }

  /** Put the marker on the next stop the player can still pick up. */
  private updateMarker() {
    if (!this.markerPool || !this.markerGlow) return;
    let next: PassengerStop | null = null;
    let bestGap = Number.POSITIVE_INFINITY;
    for (const stop of this.stops) {
      if (this.servedStop.has(stop.id) || this.missedStop.has(stop.id)) continue;
      const gap = stop.at - this.travelled;
      if (gap < -4 || gap > 140) continue;
      if (gap < bestGap) {
        bestGap = gap;
        next = stop;
      }
    }
    if (!next) {
      this.markerPool.visible = false;
      this.markerGlow.visible = false;
      if (this.markerStem) this.markerStem.visible = false;
      return;
    }
    const spot = this.route.at(next.at, this.kerbOffset(next.lane, next.at));
    // Gone the moment they are aboard: a marker over an empty kerb is worse
    // than no marker at all.
    const aboard = this.activeStop && this.activeStop.id === next.id;
    const metres = Math.max(0, bestGap);
    // The pool is the approach cue, so it comes up as the stop gets nearer.
    const approach = Math.max(0, Math.min(1, (140 - metres) / 45));
    // The glow is the alongside cue: it fades back in the last few metres,
    // where the passenger is already plain to see and a marker over them would
    // only be in the way.
    const close = metres < 4 ? 0.5 + 0.5 * Math.max(0, metres / 4) : 1;
    // The chevron only comes up inside seventy metres. Beyond that it is a few
    // pixels over the horizon with nothing to attach it to.
    const reveal = Math.max(0, Math.min(1, (28 - metres) / 8));
    const glowOpacity = aboard ? 0 : approach * close * reveal;
    this.markerPool.visible = !aboard && approach > 0.02;
    this.markerGlow.visible = glowOpacity > 0.02;
    if (this.markerPool.visible) {
      this.markerPool.position.set(spot.x, 0.2, spot.z);
      (this.markerPool.material as THREE.MeshBasicMaterial).opacity = 0.55 + approach * 0.45;
    }
    if (!this.markerGlow.visible) {
      if (this.markerStem) this.markerStem.visible = false;
      return;
    }
    this.markerGlow.position.set(spot.x, 2.6, spot.z);
    if (this.markerStem) {
      this.markerStem.visible = true;
      this.markerStem.position.set(spot.x, 1.3, spot.z);
      (this.markerStem.material as THREE.SpriteMaterial).opacity = glowOpacity;
    }
    const glowMaterial = this.markerGlow.material as THREE.SpriteMaterial;
    glowMaterial.opacity = glowOpacity;
    // Through the world inside thirty metres. A marker that hides behind a
    // parked car has failed at the only moment it exists for, and a soft
    // additive glow drawn through a wall does not read as an icon punched
    // through it. The pool stays depth tested: light on the ground shining
    // through a car would look wrong.
    glowMaterial.depthTest = metres >= 30;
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
      const spot = this.route.at(car.route, this.laneOffset(car.lane, car.route));
      car.mesh.position.set(spot.x, 0, spot.z);
      car.mesh.rotation.y = spot.heading + Math.PI;
    }
  }

  private resize() {
    const parent = this.canvas.parentElement;
    const width = parent?.clientWidth || this.canvas.clientWidth || 360;
    const height = parent?.clientHeight || this.canvas.clientHeight || 480;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.composer?.setSize(width, height);
    this.ssao?.setSize(width, height);
  }

  start() {
    this.audio.resume();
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
    this.audio.setPaused(value);
  }

  steer(direction: -1 | 1) {
    if (this.paused || this.outcome !== "driving") return;
    const next = Math.max(0, Math.min(TAXI_LANES - 1, this.lane + direction)) as TaxiLane;
    if (next === this.lane) return;
    this.lane = next;
    this.audio.horn();
    this.callbacks.onSound("move");
  }

  /** Arriving at the place the passenger named completes the fare. */
  private completeFare() {
    if (!this.activeStop) return;
    const stop = this.activeStop;
    const seconds = Math.max(0, this.time - this.fareStartedAt);
    const payout = farePayout({ seconds, combo: this.combo });
    const settled = payFare(payout.total, this.tickets.map((ticket) => ticket.fine));
    this.fares += settled.net;
    this.lastNetFare = settled.net;
    const fined = settled.tickets;
    this.delivered += 1;
    this.combo += 1;
    this.tickets = [];
    this.activeStop = null;
    this.activeDestinationAt = 0;
    this.fareSeconds = 0;
    this.audio.door();
    this.callbacks.onSound("success");
    const place = this.districtName(stop.destinationAt);
    this.say(
      fined > 0
        ? `وصلت ${place.ar}. ${signed(settled.net)} جنيه بعد ${fined} جنيه مخالفات`
        : `وصلت ${place.ar}. ${signed(settled.net)} جنيه${this.combo > 1 ? ` · تركيبة ×${this.combo}` : ""}`,
      fined > 0
        ? `Arrived at ${place.en}. ${signed(settled.net)} after ${fined} in tickets`
        : `Arrived at ${place.en}. ${signed(settled.net)}${this.combo > 1 ? ` · combo x${this.combo}` : ""}`,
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
    this.callbacks.onFare({ seconds, combo: this.combo, best: this.best, lastNet: this.lastNetFare });
    this.pushHud(true);
    this.checkOutcome();
  }

  private pushHud(force = false) {
    const now = performance.now();
    if (!force && now - this.lastHud < 180) return;
    this.lastHud = now;
    if (this.activeStop) {
      this.callbacks.onFare({ seconds: Math.max(0, this.time - this.fareStartedAt), combo: this.combo, best: this.best, lastNet: this.lastNetFare });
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
      this.audio.setSpeed(speed / Math.max(1, this.plan.maxSpeed));
      // A taxi that never slows down cannot pick anyone up, and every frame of
      // the pickup was being shot at 18 m/s with the camera blamed for moving.
      // The ride now eases into the next stop on this lane, stands at the kerb
      // while they get in, and pulls away again.
      const nextStop = this.stops.find(
        (s) => !this.servedStop.has(s.id) && !this.missedStop.has(s.id) && s.lane === this.lane && s.at > this.travelled - 1,
      );
      let step = speed * dt;
      if (this.stopHold > 0) {
        this.stopHold = Math.max(0, this.stopHold - dt);
        step = 0;
      } else if (nextStop && nextStop.at - this.travelled < 45) {
        const remaining = Math.max(0, nextStop.at - this.travelled);
        step = Math.min(step, remaining * 1.6 * dt + 0.02 * dt);
        if (remaining < 0.35) {
          this.travelled = nextStop.at;
          step = 0;
          if (this.activeStop?.id === nextStop.id) {
            // 3.0 s: the walk takes 2.4 and the car must not pull away in the same
            // frame he disappears, or it reads as a glitch rather than as a pickup.
            this.stopHold = 3.0;
            // Retire the stop as it is served, or it stays the next one for ever
            // and the car parks at the kerb with nowhere to go.
            this.servedStop.add(nextStop.id);
          }
        }
      }
      this.travelled += step;

      const district = stageAt(this.travelled, this.plan);
      if (district !== this.district) {
        this.district = district;
        const place = this.districtName(this.travelled);
        this.callbacks.onDistrict(this.isEnglish ? place.en : place.ar, district);
      }
      this.checkStops();
      this.checkArrival();
      this.checkHazards();
      this.pushHud();
    }

    // The taxi eases across to its lane, and the lane is an offset from the
    // centre of the street it is on, so a nine-metre downtown street and the
    // twenty-one metre Corniche both keep the car between the kerbs.
    const here = this.route.at(this.travelled);
    const width = widthOfStreet(this.graph.edges[here.edge]?.street ?? "street");
    const target = (this.lane - 1) * Math.min(3.4, width / 2 - 2.2);
    this.taxiX += (target - this.taxiX) * Math.min(1, dt * 9);
    this.updateMarker();
    const cursor = this.route.at(this.travelled, this.taxiX);
    this.taxi.position.set(cursor.x, 0, cursor.z);
    this.taxi.rotation.y = cursor.heading + Math.PI;
    this.taxi.rotation.z = (target - this.taxiX) * 0.06;
    this.taxiShadow.position.set(cursor.x, 0.02, cursor.z);
    this.taxiShadow.rotation.y = cursor.heading;

    // Traffic keeps its own pace on the route.
    const visibleCars = this.trafficCount();
    for (let i = 0; i < this.cars.length; i += 1) {
      const car = this.cars[i];
      const visible = i < visibleCars && this.outcome === "driving";
      car.mesh.visible = visible;
      if (!visible) continue;
      car.route += car.speed * dt;
      const gap = car.route - this.travelled;
      const spot = this.route.at(car.route, this.laneOffset(car.lane, car.route));
      car.mesh.position.set(spot.x, 0, spot.z);
      car.mesh.rotation.y = spot.heading + Math.PI;
      if (gap < -26) {
        car.route = this.travelled + 170 + Math.random() * 90;
        car.lane = Math.floor(Math.random() * TAXI_LANES) as TaxiLane;
        car.speed = rideSpeed(this.plan, this.stage) * (0.5 + Math.random() * 0.3);
        car.passed = false;
        const again = this.route.at(car.route, this.laneOffset(car.lane, car.route));
        car.mesh.position.set(again.x, 0, again.z);
        car.mesh.rotation.y = again.heading + Math.PI;
      }
      if (Math.abs(gap) < 2.6 && car.lane === this.lane && this.invulnerable <= 0) this.hit("car");
      // A close pass: the car slips by in the next lane without a touch.
      if (!car.passed && gap < 0 && gap > -9 && Math.abs(car.lane - this.lane) === 1 && this.outcome === "driving") {
        car.passed = true;
        this.fares += CLOSE_PASS_BONUS;
        this.callbacks.onSound("move");
      }
    }

    for (const stop of this.stops) {
      const group = this.passengerGroups.get(stop.id);
      if (!group) continue;
      const gap = stop.at - this.travelled;
      const gone = this.servedStop.has(stop.id);
      const aboard = this.activeStop?.id === stop.id;
      // A stop is retired from the route the moment the car halts at it, but the
      // person is still standing there and still has to get in. Retiring the stop
      // must not delete him from the picture at the one moment he matters.
      group.visible = (!gone || aboard) && gap < 22 && gap > -46 && this.outcome === "driving";
      if (!group.visible) continue;
      const spot = this.route.at(stop.at, this.kerbOffset(stop.lane, stop.at));
      if (aboard && this.stopHold > 0) {
        // The walk. From the kerb to the open door, over the first 1.6 s of the
        // hold, then he is inside and out of the picture. Without this the stop
        // is a car standing at a pavement next to a man who never moves.
        const age = this.time - this.dwellStart;
        // 2.4 s, not 1.6: the push-in starts at 1.5 s and a walk that ends at 1.6
        // leaves a tenth of a second in which he is at the door and the close
        // camera is on him. Measured: the push-in frame at 1.75 s had nobody in it.
        const t = Math.min(1, Math.max(0, age / 2.4));
        let dx = spot.x - this.taxi.position.x;
        let dz = spot.z - this.taxi.position.z;
        const len = Math.hypot(dx, dz) || 1;
        dx /= len;
        dz /= len;
        // Stand in the opening, not at the front edge of it: the door swings out
        // behind him and reads as an open door instead of a sliver at his hip.
        const doorX = this.taxi.position.x + dx * 1.05 + Math.sin(this.taxi.rotation.y) * 0.38;
        const doorZ = this.taxi.position.z + dz * 1.05 + Math.cos(this.taxi.rotation.y) * 0.38;
        const ease = t * t * (3 - 2 * t);
        // Then one step in past the sill before he goes. Measured either side of
        // the old cut, he stood at the door at 2.35 s and was gone at 2.55 with
        // nothing in between: a person deleted, not a person getting in. Now he
        // keeps moving into the doorway for another 0.3 s and the closing door
        // is what takes him out of the picture.
        const into = Math.min(1, Math.max(0, (age - 2.4) / 0.3));
        const seatX = this.taxi.position.x + dx * 0.42;
        const seatZ = this.taxi.position.z + dz * 0.42;
        group.position.set(
          spot.x + (doorX - spot.x) * ease + (seatX - doorX) * into,
          Math.abs(Math.sin(ease * Math.PI)) * 0.06,
          spot.z + (doorZ - spot.z) * ease + (seatZ - doorZ) * into,
        );
        group.rotation.y = Math.atan2(this.taxi.position.x - group.position.x, this.taxi.position.z - group.position.z);
        if (into >= 1) group.visible = false;
        continue;
      }
      group.position.set(spot.x, Math.sin(this.time * 2.6 + stop.id) * 0.04, spot.z);
      group.rotation.y = spot.heading;
    }

    for (const hazard of this.hazards) {
      const group = this.hazardGroups.get(hazard.id);
      if (!group) continue;
      const gap = hazard.at - this.travelled;
      group.visible = gap < 16 && gap > -34;
      if (!group.visible) continue;
      const spot = this.route.at(hazard.at, this.laneOffset(hazard.lane, hazard.at));
      group.position.set(spot.x, 0, spot.z);
      group.rotation.y = spot.heading + Math.PI;
    }

    this.updateDoors();
    this.city.update(cursor.x, cursor.z);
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
    this.dwellStart = this.time;
    this.activeDestinationAt = stop.destinationAt;
    this.fareStartedAt = this.time;
    this.audio.door();
    this.callbacks.onSound("success");
    const place = this.districtName(stop.destinationAt);
    this.say(
      `ودّيني ${place.ar}`,
      `Take me to ${place.en}`,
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
    // A mistake has to cost something. The ride for children ends in money and
    // time, never in anyone getting hurt: a knock is a ticket, the ticket comes
    // off the next fare, and the line says so when it is paid.
    this.tickets.push(issueTicket(kind === "car" ? "collision" : "kerb", this.time));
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

  /**
   * The camera is a car behind the taxi, on the route rather than behind it in
   * a straight line: on a turn it swings round the corner with the taxi, so the
   * street ahead is always the street the taxi is about to drive.
   */
  /**
   * The post chain: shadows and ambient occlusion first, because they are what
   * put objects on the ground; then bloom on the sun and the signage; then the
   * grade; then anti-aliasing that actually resolves a balcony rail; and the
   * output pass that tone maps and converts to sRGB.
   *
   * Order matters and so does cost. If a pass does not earn its milliseconds it
   * comes out, not the frame rate.
   */
  private buildComposer() {
    const size = this.renderer.getSize(new THREE.Vector2());
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.camera));

    // Ambient occlusion off for now: at this scale its kernel painted blotches on
    // the road rather than darkening the corners where the shopfront band meets
    // the pavement, and a pass that costs milliseconds and looks wrong comes out
    // until it is tuned against a real frame.
    this.ssao = null;

    const bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.32, 0.7, 0.92);
    composer.addPass(bloom);

    // Grade: cool the shadows toward the sea, warm the highlights toward the
    // sun, lift the contrast a little, and darken the corners. This is the
    // cheapest step from "demo" to "game" that exists.
    const grade = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        strength: { value: 1.0 },
        vignette: { value: 0.55 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float strength;
        uniform float vignette;
        varying vec2 vUv;
        void main() {
          vec4 texel = texture2D(tDiffuse, vUv);
          vec3 colour = texel.rgb;
          float luma = dot(colour, vec3(0.299, 0.587, 0.114));
          // Teal in the shadows, warm in the highlights.
          vec3 shadowTint = vec3(0.92, 1.0, 1.06);
          vec3 lightTint = vec3(1.06, 1.01, 0.94);
          vec3 tint = mix(shadowTint, lightTint, smoothstep(0.15, 0.85, luma));
          colour = mix(colour, colour * tint, strength);
          // A little contrast and saturation.
          colour = (colour - 0.5) * 1.07 + 0.5;
          float grey = dot(colour, vec3(0.299, 0.587, 0.114));
          colour = mix(vec3(grey), colour, 1.08);
          // Vignette.
          vec2 d = vUv - 0.5;
          float vig = smoothstep(0.9, 0.25, length(d) * 1.35);
          colour *= mix(1.0, vig, vignette);
          gl_FragColor = vec4(colour, texel.a);
        }
      `,
    });
    composer.addPass(grade);
    this.grade = grade;

    composer.addPass(new SMAAPass());
    composer.addPass(new OutputPass());
    this.composer = composer;
  }

  /**
   * The door opens as he walks, and it is already open by the time he reaches
   * the sill. A passenger who arrives at a door that is still swinging reads as
   * a bug; a door that is open when he gets there reads as him opening it.
   */
  private updateDoors() {
    const doors = (this.taxi.userData as { doors?: { right: THREE.Object3D; left: THREE.Object3D } }).doors;
    if (!doors) return;
    let target = 0;
    let side = 0;
    if (this.activeStop && this.stopHold > 0) {
      const age = this.time - this.dwellStart;
      const open = Math.min(1, Math.max(0, (age - 1) / 0.8));
      // Shut again before the car moves: a taxi pulling away with its door
      // standing proud of the flank is the one thing a player notices.
      const shut = Math.min(1, Math.max(0, (age - 2.5) / 0.4));
      const swing = open * open * (3 - 2 * open) * (1 - shut * shut * (3 - 2 * shut));
      target = swing * (75 * Math.PI) / 180;
      const spot = this.route.at(this.activeStop.at, this.kerbOffset(this.activeStop.lane, this.activeStop.at));
      const heading = this.taxi.rotation.y;
      const dx = spot.x - this.taxi.position.x;
      const dz = spot.z - this.taxi.position.z;
      side = dx * Math.cos(heading) - dz * Math.sin(heading) >= 0 ? 1 : -1;
    }
    doors.right.rotation.y = side === 1 ? target : 0;
    doors.left.rotation.y = side === -1 ? -target : 0;
  }

  private updateCamera(dt: number) {
    const moved = (this.travelled - this.prevTravelled) / Math.max(dt, 1e-4);
    this.prevTravelled = this.travelled;
    this.restSpeed += (Math.abs(moved) - this.restSpeed) * 0.25;
    const shake = this.shake > 0 ? (Math.random() - 0.5) * this.shake * 0.3 : 0;
    // Behind on the route, so the camera stays in the street instead of cutting
    // the corner through a wall; aimed past the taxi rather than down the route,
    // so the taxi is in frame through the turn as well.
    const behind = this.route.at(this.travelled - 5.5, this.taxiX * 0.45 + shake);
    const heading = this.route.at(this.travelled).heading;
    const targetX = this.taxi.position.x + Math.sin(heading) * 10;
    const targetZ = this.taxi.position.z + Math.cos(heading) * 10;
    this.camera.position.x += (behind.x - this.camera.position.x) * Math.min(1, dt * 7);
    this.camera.position.z += (behind.z - this.camera.position.z) * Math.min(1, dt * 7);
    // Eye height, not bus-roof height: 4.7 m turned the frame into a drone shot
    // with two thirds of it tarmac and the city squeezed into the top third.
    this.camera.position.y = 2.3 + Math.sin(this.time * 1.6) * 0.04;
    // A driver picking someone up turns their head to look at them. The camera
    // does the same on the approach to a stop, and eases back once they are
    // aboard, so the passenger stays on the kerb where they belong and stays in
    // the picture at the moment the car draws level. It never applies through a
    // turn: a yaw bias fighting the player's own steering is worse than a marker
    // out of shot.
    // At rest at a stop the camera looks at the person getting in. A yaw bias
    // cannot do this job: the passenger stands beside the car by then, sixty
    // degrees off the axis, and no clamp that still reads as driving can hold
    // him. Measured with the bias alone he sat at screen x 519 on a 390 frame
    // at the moment the taxi came to rest, which is the one moment a game about
    // picking people up cannot afford to lose.
    // Carrying a passenger is not the same as being at a stop. activeStop stays
    // set for the whole ride to their destination, so keying the stop camera on
    // it alone kept the camera pulled back and re-aimed for minutes of driving,
    // which is why a frame taken "at the stop" showed the car 16 m further on.
    // The stop camera now needs both: a passenger aboard and the car not moving.
    const boarding = this.activeStop ? this.passengerGroups.get(this.activeStop.id) : null;
    if (boarding && this.restSpeed < 0.6) {
      const age = this.time - this.dwellStart;
      if (age < 1.5) {
        // Arrival: far enough back that the taxi and the person on the kerb are
        // both inside the central 60 per cent. At 8.4 m back they are 32 degrees
        // apart against a 30 degree frame; at 18 m, 21.7 against the 18 degree
        // band; at 24 m the pair fits with room either side. Distance is the only
        // lever, because it shrinks the angle without moving either of them.
        const backX = this.taxi.position.x - Math.sin(heading) * 24;
        const backZ = this.taxi.position.z - Math.cos(heading) * 24;
        this.camera.position.set(backX, 6.0, backZ);
        this.camera.lookAt(
          boarding.position.x * 0.5 + this.taxi.position.x * 0.5,
          1.3,
          boarding.position.z * 0.5 + this.taxi.position.z * 0.5,
        );
        return;
      }
      // Boarding: the passenger is the subject now, at the open door, with the
      // flank and name board carrying which car this is. The camera sits out on
      // the pavement side of him rather than in the carriageway.
      let dx = boarding.position.x - this.taxi.position.x;
      let dz = boarding.position.z - this.taxi.position.z;
      const len = Math.hypot(dx, dz) || 1;
      dx /= len;
      dz /= len;
      // Distance from the floor, not from a guess about what looks close. The
      // passenger measures 6.0 per cent of the frame height at 24 m, so height
      // goes as one over distance: 8.4 m reads about 17 per cent, which leaves
      // the door, the flank and the name board in frame around him.
      // Behind the rear quarter on his side, not out on the pavement looking at
      // his back: the flank, the open door and the roof sign have to be in the
      // frame with him, and a camera on his own side of the car puts him between
      // the lens and the taxi. Distance to him comes out about 8 m, which holds
      // him near the 17 per cent the floor and the framing agree on.
      this.camera.position.set(
        this.taxi.position.x - Math.sin(heading) * 6.5 + dx * 5.5,
        // 2.9 m up, not 2.2: the camera sits out over the pavement, and at eye
        // height a passing pedestrian walks through the lens as a ghost across
        // the bottom of the frame.
        2.9,
        this.taxi.position.z - Math.cos(heading) * 6.5 + dz * 5.5,
      );
      this.camera.lookAt(
        boarding.position.x * 0.65 + this.taxi.position.x * 0.35,
        1.05,
        boarding.position.z * 0.65 + this.taxi.position.z * 0.35,
      );
      return;
    }
    const bias = this.eyeBiasFor(dt);
    if (Math.abs(bias) > 0.001) {
      const dx = targetX - this.camera.position.x;
      const dz = targetZ - this.camera.position.z;
      const turned = Math.atan2(dx, dz) + bias;
      this.camera.lookAt(
        this.camera.position.x + Math.sin(turned) * 10,
        1.55,
        this.camera.position.z + Math.cos(turned) * 10,
      );
    } else {
      this.camera.lookAt(targetX, 1.15, targetZ);
    }
  }

  /**
   * How far the camera turns its head toward the next passenger, in radians.
   *
   * Peak about thirteen degrees, easing in from forty metres, released over
   * about a second once they are aboard. Clamped, so the street never stops
   * being the direction the taxi is going.
   */
  private eyeBiasFor(dt: number): number {
    // 13 degrees held the stop at the edge of the frame, not in it: the kerb is
    // 28 degrees off the axis at 15 m and the frame half width is 15. 24 degrees
    // is a driver turning his head to the person getting in.
    const MAX = 0.42;
    let desired = 0;
    const next = this.activeStop ?? this.nextStop();
    if (next) {
      const aboard = this.activeStop !== null && this.activeStop.id === next.id;
      const gap = next.at - this.travelled;
      const approaching = gap > -6 && gap < 40;
      // A stop sits on a bend more often than not, and suppressing the turn
      // there meant the head came back round exactly when the passenger was at
      // the kerb: measured, he sat at screen x 565 at 15.6 m and was gone by the
      // time the car stopped. A bias that fights the steering is wrong while the
      // car is moving; with the car at rest there is nothing to fight, so the
      // turn is held whenever the taxi is nearly stopped.
      const settled = gap < 10;
      if (approaching && !aboard && (settled || !this.inTurn())) {
        const spot = this.route.at(next.at, this.kerbOffset(next.lane, next.at));
        const toStop = Math.atan2(
          spot.x - this.camera.position.x,
          spot.z - this.camera.position.z,
        );
        const facing = this.route.at(this.travelled).heading;
        let delta = toStop - facing;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        const near = Math.max(0, Math.min(1, (40 - Math.max(0, gap)) / 14));
        desired = Math.max(-MAX, Math.min(MAX, delta)) * near;
      }
    }
    // Ease out faster than in, so the head comes back round promptly once the
    // passenger is in the car.
    const rate = Math.abs(desired) < Math.abs(this.eyeBias) ? 4.5 : 2.2;
    this.eyeBias += (desired - this.eyeBias) * Math.min(1, dt * rate);
    return this.eyeBias;
  }

  /** The next stop the player can still pick up, if it is close enough to matter. */
  private nextStop(): PassengerStop | null {
    let best: PassengerStop | null = null;
    let bestGap = Number.POSITIVE_INFINITY;
    for (const stop of this.stops) {
      if (this.servedStop.has(stop.id) || this.missedStop.has(stop.id)) continue;
      const gap = stop.at - this.travelled;
      if (gap < -6) continue;
      if (gap < bestGap) {
        bestGap = gap;
        best = stop;
      }
    }
    return best;
  }

  /** True when the road ahead bends hard enough that the player's aim should win. */
  private inTurn(): boolean {
    const here = this.route.at(this.travelled).heading;
    const ahead = this.route.at(this.travelled + 14).heading;
    let delta = ahead - here;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    return Math.abs(delta) > 0.25;
  }

  /** Metres right of the street's centre line, for a lane on that street. */
  private laneOffset(lane: number, at: number): number {
    const width = this.widthAt(at);
    return (Math.max(0, Math.min(TAXI_LANES - 1, lane)) - 1) * Math.min(3.4, width / 2 - 2.2);
  }

  private widthAt(at: number): number {
    const point = this.route.at(at);
    const edge = point.edge >= 0 ? this.graph.edges[point.edge] : undefined;
    return widthOfStreet(edge?.street ?? "street");
  }

  /** A passenger stands on the pavement, on the side they were put on. */
  private kerbOffset(lane: number, at: number): number {
    return (lane >= 2 ? 1 : -1) * (this.widthAt(at) / 2 + 1.6);
  }

  /** The district the route is in at a distance, which is where a fare ends. */
  private districtName(at: number): { ar: string; en: string } {
    const point = this.route.at(at);
    const edge = point.edge >= 0 ? this.graph.edges[point.edge] : undefined;
    const found = CITY_DISTRICTS.find((district) => district.id === edge?.district);
    return { ar: found?.nameAr ?? "", en: found?.nameEn ?? "" };
  }

  private render() {
    if (!this.composer) this.buildComposer();
    if (this.composer) this.composer.render(1 / 60);
    else this.renderer.render(this.scene, this.camera);
  }

  restart() {
    this.travelled = 0;
    this.taxiX = 0;
    this.lane = 1;
    this.hearts = this.plan.hearts;
    this.delivered = 0;
    this.fares = 0;
    this.lastNetFare = null;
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
    this.callbacks.onFare({ seconds: 0, combo: 0, best: this.best, lastNet: null });
    const place = this.districtName(0);
    this.callbacks.onDistrict(this.isEnglish ? place.en : place.ar, 0);
    for (const [id, group] of this.passengerGroups) {
      group.visible = false;
      if (!this.stops.some(stop => stop.id === id)) group.removeFromParent();
    }
    this.spawnTraffic(true);
    this.pushHud(true);
  }

  dispose() {
    this.audio.dispose();
    this.composer?.dispose();
    this.composer = null;
    for (const part of this.markerParts) {
      const mesh = part as THREE.Mesh;
      mesh.geometry?.dispose();
      const material = (part as THREE.Mesh).material as THREE.Material | undefined;
      if (material) material.dispose();
    }
    this.markerParts = [];
    this.markerPool = null;
    this.markerGlow = null;
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    this.city.dispose();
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
