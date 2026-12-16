import * as THREE from "three";
import { createTaxiModel } from "../taxi-art";
import {
  DRIVE,
  destinations,
  fareFor,
  footprints,
  hitsBuilding,
  metresBetween,
  nearestRoad,
  startOf,
  stepDrive,
  type ChunkRoad,
  type Destination,
  type DriveInput,
  type DriveState,
  type RamlChunk,
} from "./raml-drive";

/**
 * Raml, drawn from OpenStreetMap.
 *
 * Every footprint and every centre-line in here came out of `raml.json`, which
 * `scripts/build-osm-chunk.mjs` produced from an Overpass extract. Nothing is
 * invented: a building that is not in the file is not on the screen, and a
 * street the player is told to drive to is a street in the file with a name.
 *
 * The whole chunk is four draw calls: ground, roads, buildings, rails. That is
 * the budget the plan sets per chunk (60), spent almost entirely on nothing, so
 * there is room for traffic and street life later.
 */

export type RamlHud = {
  money: number;
  damage: number;
  seconds: number;
  street: string;
  destination: string;
  distance: number;
  delivered: number;
  district: string;
};

export type RamlCallbacks = {
  onHud: (hud: RamlHud) => void;
  onReady: () => void;
  onError: (message: string) => void;
  onArrived: (fare: number) => void;
};

const PALETTE = {
  ground: 0xcdc4a8,
  asphalt: 0x2f3238,
  asphaltMinor: 0x3a3d44,
  rail: 0x54575d,
  kerb: 0xbdb49a,
  buildings: {
    block: 0xd8c8a4,
    residential: 0xcdbb95,
    shop: 0xd9c08d,
    office: 0xc9bfa6,
    worship: 0xe3d2ad,
    landmark: 0xe8d8b2,
  } as Record<string, number>,
};

/** world = chunk local, with +z north. */
function worldOf(point: [number, number]): [number, number] {
  return [point[0], point[1]];
}

function buildGround(chunk: RamlChunk) {
  const [width, depth] = chunk.size;
  const geometry = new THREE.PlaneGeometry(width * 1.6, depth * 1.6);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: PALETTE.ground }));
  mesh.position.y = -0.02;
  mesh.receiveShadow = false;
  return mesh;
}

function buildRoads(roads: ChunkRoad[]) {
  const positions: number[] = [];
  const colours: number[] = [];
  const push = (x: number, y: number, z: number, colour: number) => {
    positions.push(x, y, z);
    const c = new THREE.Color(colour);
    colours.push(c.r, c.g, c.b);
  };

  for (const road of roads) {
    const colour = road.w >= 8 ? PALETTE.asphalt : PALETTE.asphaltMinor;
    const halfWidth = road.w / 2;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = worldOf(road.p[index - 1]);
      const [bx, bz] = worldOf(road.p[index]);
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.2) continue;
      const nx = (-dz / length) * halfWidth;
      const nz = (dx / length) * halfWidth;
      // Two triangles per segment, at a hair above the ground so it never z-fights.
      const y = 0.04;
      push(ax + nx, y, az + nz, colour);
      push(bx + nx, y, bz + nz, colour);
      push(bx - nx, y, bz - nz, colour);
      push(ax + nx, y, az + nz, colour);
      push(bx - nx, y, bz - nz, colour);
      push(ax - nx, y, az - nz, colour);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 1;
  return mesh;
}

function buildBuildings(chunk: RamlChunk) {
  const positions: number[] = [];
  const colours: number[] = [];
  let triangles = 0;

  const vertex = (x: number, y: number, z: number, colour: THREE.Color) => {
    positions.push(x, y, z);
    colours.push(colour.r, colour.g, colour.b);
  };

  let index = 0;
  for (const building of chunk.buildings) {
    index += 1;
    const base = new THREE.Color(PALETTE.buildings[building.k] ?? PALETTE.buildings.block);
    // Every building the same colour is what makes a low-poly city read as a
    // model rather than a place. The jitter is derived from the position, so the
    // same chunk always draws the same street.
    const jitter = 0.88 + (((index * 37) % 11) / 11) * 0.22;
    base.multiplyScalar(jitter);
    const roof = base.clone().multiplyScalar(1.08);
    // The ground floor is darker on most Alexandrian blocks: shops, shutters,
    // and the shadow of the arcade. It is one band of colour, not a texture.
    const plinth = base.clone().multiplyScalar(0.72);
    const points = building.p.map(worldOf);
    const height = building.h;
    const plinthHeight = Math.min(3.2, height * 0.45);

    // Walls, in two bands: the ground floor and the floors above it.
    for (let edge = 0; edge < points.length; edge += 1) {
      const [ax, az] = points[edge];
      const [bx, bz] = points[(edge + 1) % points.length];
      const shade = base.clone().multiplyScalar(0.94 + ((edge % 3) * 0.04));
      vertex(ax, 0, az, plinth);
      vertex(bx, 0, bz, plinth);
      vertex(bx, plinthHeight, bz, plinth);
      vertex(ax, 0, az, plinth);
      vertex(bx, plinthHeight, bz, plinth);
      vertex(ax, plinthHeight, az, plinth);

      vertex(ax, plinthHeight, az, shade);
      vertex(bx, plinthHeight, bz, shade);
      vertex(bx, height, bz, shade);
      vertex(ax, plinthHeight, az, shade);
      vertex(bx, height, bz, shade);
      vertex(ax, height, az, shade);
      triangles += 4;
    }

    // Roof, as a fan from the centroid: every footprint in the file is a simple
    // polygon, so a fan is enough and it keeps the whole chunk one geometry.
    let cx = 0;
    let cz = 0;
    for (const [x, z] of points) {
      cx += x;
      cz += z;
    }
    cx /= points.length;
    cz /= points.length;
    for (let index = 0; index < points.length; index += 1) {
      const [ax, az] = points[index];
      const [bx, bz] = points[(index + 1) % points.length];
      vertex(cx, height, cz, roof);
      vertex(ax, height, az, roof);
      vertex(bx, height, bz, roof);
      triangles += 1;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 2;
  mesh.userData.triangles = triangles;
  return mesh;
}

function buildRails(chunk: RamlChunk) {
  const positions: number[] = [];
  for (const rail of chunk.rails) {
    for (let index = 1; index < rail.p.length; index += 1) {
      const [ax, az] = worldOf(rail.p[index - 1]);
      const [bx, bz] = worldOf(rail.p[index]);
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.2) continue;
      const nx = (-dz / length) * 1.4;
      const nz = (dx / length) * 1.4;
      const y = 0.06;
      positions.push(ax + nx, y, az + nz, bx + nx, y, bz + nz, bx - nx, y, bz - nz);
      positions.push(ax + nx, y, az + nz, bx - nx, y, bz - nz, ax - nx, y, az - nz);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color: PALETTE.rail, side: THREE.DoubleSide }));
}


/**
 * The kerb, the centre line, and the lamps.
 *
 * A road reads as a road at speed because of its edges, not its surface: a strip
 * of asphalt on sand is a path. These three are drawn from the same centre-line
 * and width the collision and the drive already use, so the line the player sees
 * and the line the car obeys are one line.
 */
function buildKerbs(roads: ChunkRoad[]) {
  const positions: number[] = [];
  const colours: number[] = [];
  const colour = new THREE.Color(PALETTE.kerb);
  const push = (x: number, y: number, z: number) => {
    positions.push(x, y, z);
    colours.push(colour.r, colour.g, colour.b);
  };

  for (const road of roads) {
    if (road.w < 5) continue;
    const half = road.w / 2;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.5) continue;
      const ux = dx / length;
      const uz = dz / length;
      const nx = -uz;
      const nz = ux;
      const y = 0.11;
      for (const side of [1, -1]) {
        const inner = half;
        const outer = half + 0.55;
        const ax1 = ax + nx * side * inner;
        const az1 = az + nz * side * inner;
        const ax2 = ax + nx * side * outer;
        const az2 = az + nz * side * outer;
        const bx1 = bx + nx * side * inner;
        const bz1 = bz + nz * side * inner;
        const bx2 = bx + nx * side * outer;
        const bz2 = bz + nz * side * outer;
        push(ax1, y, az1); push(bx1, y, bz1); push(bx2, y, bz2);
        push(ax1, y, az1); push(bx2, y, bz2); push(ax2, y, az2);
      }
    }
  }
  return meshOf(positions, colours);
}

/** Dashed centre line, on the streets wide enough to have one. */
function buildMarkings(roads: ChunkRoad[]) {
  const positions: number[] = [];
  const colours: number[] = [];
  const colour = new THREE.Color(0xe8e2cf);
  const push = (x: number, y: number, z: number) => {
    positions.push(x, y, z);
    colours.push(colour.r, colour.g, colour.b);
  };

  for (const road of roads) {
    if (road.w < 8) continue;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 4) continue;
      const ux = dx / length;
      const uz = dz / length;
      const nx = -uz * 0.09;
      const nz = ux * 0.09;
      const y = 0.07;
      for (let along = 2; along < length - 3; along += 9) {
        const sx = ax + ux * along;
        const sz = az + uz * along;
        const ex = ax + ux * (along + 3.4);
        const ez = az + uz * (along + 3.4);
        push(sx + nx, y, sz + nz); push(ex + nx, y, ez + nz); push(ex - nx, y, ez - nz);
        push(sx + nx, y, sz + nz); push(ex - nx, y, ez - nz); push(sx - nx, y, sz - nz);
      }
    }
  }
  return meshOf(positions, colours);
}

/** Lamp posts along the main streets: the thing that says "city" at dusk. */
function buildLamps(roads: ChunkRoad[]) {
  const positions: number[] = [];
  const colours: number[] = [];
  const post = new THREE.Color(0x3c4148);
  const bulb = new THREE.Color(0xf2e3b6);

  const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, colour: THREE.Color) => {
    const corners: Array<[number, number, number]> = [
      [-sx / 2, -sy / 2, -sz / 2], [sx / 2, -sy / 2, -sz / 2], [sx / 2, sy / 2, -sz / 2], [-sx / 2, sy / 2, -sz / 2],
      [-sx / 2, -sy / 2, sz / 2], [sx / 2, -sy / 2, sz / 2], [sx / 2, sy / 2, sz / 2], [-sx / 2, sy / 2, sz / 2],
    ];
    const faces = [
      [0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 4, 5], [0, 5, 1],
      [1, 5, 6], [1, 6, 2], [2, 6, 7], [2, 7, 3], [3, 7, 4], [3, 4, 0],
    ];
    for (const face of faces) {
      for (const index of face) {
        const [ox, oy, oz] = corners[index];
        positions.push(cx + ox, cy + oy, cz + oz);
        colours.push(colour.r, colour.g, colour.b);
      }
    }
  };

  for (const road of roads) {
    if (road.w < 9) continue;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 30) continue;
      const ux = dx / length;
      const uz = dz / length;
      const nx = -uz;
      const nz = ux;
      for (let along = 20; along < length - 10; along += 42) {
        const px = ax + ux * along + nx * (road.w / 2 + 0.9);
        const pz = az + uz * along + nz * (road.w / 2 + 0.9);
        box(px, 2.6, pz, 0.16, 5.2, 0.16, post);
        box(px, 5.1, pz, 0.5, 0.12, 0.5, bulb);
      }
    }
  }
  return meshOf(positions, colours);
}

function meshOf(positions: number[], colours: number[]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}

export class RamlScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly taxi: THREE.Group;
  private readonly callbacks: RamlCallbacks;
  private readonly chunk: RamlChunk;
  private readonly destinations: Destination[];
  private state: DriveState;
  private shapes: ReturnType<typeof footprints>;
  private input: DriveInput = { throttle: 0, brake: 0, steer: 0 };
  private destination: Destination | null = null;
  private seconds = 0;
  private money = 0;
  private damage = 0;
  private delivered = 0;
  private lastFrame = 0;
  private frame = 0;
  private running = false;
  private hudClock = 0;
  private drawCalls = 0;
  private triangles = 0;
  private hits = 0;
  private blocked = false;

  constructor(options: {
    canvas: HTMLCanvasElement;
    chunk: RamlChunk;
    callbacks: RamlCallbacks;
  }) {
    this.chunk = options.chunk;
    this.callbacks = options.callbacks;
    this.destinations = destinations(options.chunk.roads);
    this.shapes = footprints(options.chunk.buildings);
    this.state = startOf(options.chunk.roads);

    this.renderer = new THREE.WebGLRenderer({
      canvas: options.canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    // A phone at 390 does not need 3x pixels; the plan's budget assumes this cap.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xdfe6e4);
    this.scene.fog = new THREE.Fog(0xdfe6e4, 120, 340);

    this.camera = new THREE.PerspectiveCamera(62, 1, 0.5, 420);
    this.camera.position.set(0, 6, 12);

    this.scene.add(new THREE.HemisphereLight(0xf4f0e2, 0x8d8468, 1.15));
    const sun = new THREE.DirectionalLight(0xfff3d6, 1.5);
    sun.position.set(-90, 120, 60);
    this.scene.add(sun);

    this.scene.add(buildGround(options.chunk));
    this.scene.add(buildRoads(options.chunk.roads));
    this.scene.add(buildKerbs(options.chunk.roads));
    this.scene.add(buildMarkings(options.chunk.roads));
    this.scene.add(buildLamps(options.chunk.roads));
    const buildings = buildBuildings(options.chunk);
    this.scene.add(buildings);
    this.scene.add(buildRails(options.chunk));

    this.taxi = createTaxiModel();
    this.taxi.scale.setScalar(0.9);
    this.scene.add(this.taxi);

    this.pickDestination();
    this.resize();
    this.applyCamera();
  }

  /**
   * The scene's state, for verification rather than for the game. A claim about
   * collision that is only a screenshot is a claim that passes when nothing
   * happened at all, so the tests read the numbers instead.
   */
  snapshot() {
    const contact = nearestRoad(this.state.x, this.state.z, this.chunk.roads);
    return {
      x: Math.round(this.state.x * 100) / 100,
      z: Math.round(this.state.z * 100) / 100,
      heading: this.state.heading,
      speed: Math.round(this.state.speed * 100) / 100,
      damage: Math.round(this.damage * 100) / 100,
      hits: this.hits,
      clearance: Math.round(contact.clearance * 100) / 100,
      street: contact.name,
    };
  }

  /** Is this point inside a wall? The tests ask the scene, not a copy of it. */
  probe(x: number, z: number) {
    return hitsBuilding(x, z, this.shapes, 0);
  }

  /** Clear the damage counters so each test starts from zero. */
  resetStats() {
    this.damage = 0;
    this.hits = 0;
    this.blocked = false;
  }

  /** Put the car somewhere on purpose. Used by the collision tests. */
  place(next: Partial<DriveState>) {
    this.state = { ...this.state, speed: 0, ...next };
    this.applyCamera();
  }

  /** What the frame cost: draw calls and triangles, read off the renderer. */
  cost() {
    return { calls: this.drawCalls, triangles: this.triangles, buildings: this.chunk.buildings.length, roads: this.chunk.roads.length };
  }

  setInput(input: Partial<DriveInput>) {
    this.input = { ...this.input, ...input };
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    this.callbacks.onReady();
    const loop = (now: number) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
      this.lastFrame = now;
      this.tick(dt);
      this.frame = requestAnimationFrame(loop);
    };
    this.frame = requestAnimationFrame(loop);
  }

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.renderer.dispose();
  }

  private pickDestination() {
    const options = this.destinations.filter((candidate) => metresBetween(candidate, this.state) > 60);
    this.destination = options[Math.floor(Math.random() * options.length)] ?? this.destinations[0] ?? null;
  }

  private tick(dt: number) {
    const contact = nearestRoad(this.state.x, this.state.z, this.chunk.roads);
    const offRoad = contact.clearance < -0.6;
    const next = stepDrive(this.state, this.input, dt, offRoad);
    // A wall stops the car. It costs damage and it costs the speed, which is
    // the whole reason the kerb and the building line matter on a real street.
    if (hitsBuilding(next.x, next.z, this.shapes, 1.5)) {
      // One impact, not one per frame: a car held against a wall must not bill
      // the player sixty times a second for standing still.
      if (!this.blocked) {
        this.hits += 1;
        this.damage += Math.min(12, Math.abs(this.state.speed) * 0.5);
        this.blocked = true;
      }
      this.state = { ...this.state, speed: -this.state.speed * 0.12 };
    } else {
      this.blocked = false;
      this.state = next;
    }
    this.seconds += dt;

    if (this.destination) {
      const distance = metresBetween(this.state, this.destination);
      if (distance < 18) {
        const fare = fareFor(distance, this.seconds);
        this.money += fare.total;
        this.delivered += 1;
        this.callbacks.onArrived(fare.total);
        this.seconds = 0;
        this.pickDestination();
      }
    }

    this.applyCamera();
    this.renderer.render(this.scene, this.camera);
    this.drawCalls = this.renderer.info.render.calls;
    this.triangles = this.renderer.info.render.triangles;

    this.hudClock += dt;
    if (this.hudClock > 0.1) {
      this.hudClock = 0;
      this.callbacks.onHud({
        money: this.money,
        damage: Math.round(this.damage),
        seconds: Math.round(this.seconds),
        street: contact.name,
        destination: this.destination?.name ?? "",
        distance: this.destination ? Math.round(metresBetween(this.state, this.destination)) : 0,
        delivered: this.delivered,
        district: this.chunk.nameAr,
      });
    }
  }

  private applyCamera() {
    const forwardX = Math.cos(this.state.heading);
    const forwardZ = Math.sin(this.state.heading);
    this.taxi.position.set(this.state.x, 0, this.state.z);
    // The model's nose points at -z, so a heading of 0 (east) is a quarter turn back.
    this.taxi.rotation.y = -(this.state.heading + Math.PI / 2);

    const back = 8.4;
    const height = 3.1;
    this.camera.position.set(
      this.state.x - forwardX * back,
      height,
      this.state.z - forwardZ * back,
    );
    this.camera.lookAt(this.state.x + forwardX * 16, 1.9, this.state.z + forwardZ * 16);
  }

  resize() {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth || 390;
    const height = canvas.clientHeight || 520;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
}

export { DRIVE };
