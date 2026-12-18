/**
 * Raml: the drive, as pure functions.
 *
 * The car is a bicycle model with weight: it accelerates, it rolls, it brakes
 * harder than it accelerates, and it cannot turn on the spot. Nothing here
 * touches three.js, so the feel can be tested and tuned without a browser, and
 * a frame that looks wrong can never be confused with a model that drives wrong.
 *
 * Units are metres and seconds. `heading` is radians clockwise from +x (east),
 * matching the chunk's local frame.
 */

export type ChunkRoad = {
  /** Centre-line, in metres, from the chunk origin. */
  p: Array<[number, number]>;
  /** Carriageway width in metres. */
  w: number;
  /** OSM highway class. */
  c: string;
  n?: string;
  one?: 1;
};

export type ChunkBuilding = {
  p: Array<[number, number]>;
  h: number;
  k: string;
  n?: string;
  /** 1 when the height is the district average rather than a tag. */
  e?: 1;
};

export type RamlChunk = {
  id: string;
  nameAr: string;
  nameEn: string;
  licence: string;
  attribution: string;
  origin: [number, number];
  size: [number, number];
  source: string;
  buildings: ChunkBuilding[];
  roads: ChunkRoad[];
  rails: Array<{ p: Array<[number, number]>; c: string; n?: string }>;
};

export type DriveState = {
  x: number;
  z: number;
  heading: number;
  speed: number;
};

export type DriveInput = {
  /** 0..1 */
  throttle: number;
  /** 0..1 */
  brake: number;
  /** -1..1, negative is left */
  steer: number;
  /** 0..1. The reverse gear, held: it bites from a crawl, never from speed. */
  reverse?: number;
};

/**
 * Tuned for a 504 in city traffic: it reaches 50 km/h in about five seconds and
 * stops from that in about two. The numbers are deliberately not arcade-fast -
 * a taxi that turns like a mouse is the thing that makes a driving game feel
 * cheap.
 */
export const DRIVE = {
  maxSpeed: 26,
  reverseSpeed: 6,
  accel: 7.2,
  /** Reverse pulls away about half as hard as first gear: a gear, not a shove. */
  reverseAccel: 3.4,
  /** Metres per second below which the reverse gear will bite at all. */
  reverseEngage: 0.4,
  brake: 15,
  /** Linear rolling drag, per second. Equilibrium speed is accel / drag. */
  drag: 0.3,
  /** Radians per second at full lock and full grip. */
  turnRate: 0.9,
  /** Below this speed the wheel does nothing, as on a real car. */
  gripFloor: 2.5,
  /** Sand takes half the drive and caps the speed; it does not stop the car. */
  offRoadAccel: 0.5,
  offRoadMax: 9,
} as const;

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** One physics step. `offRoad` slows the car and caps it, it never stops it dead. */
export function stepDrive(state: DriveState, input: DriveInput, dt: number, offRoad: boolean): DriveState {
  const throttle = clamp(input.throttle, 0, 1);
  const brake = clamp(input.brake, 0, 1);
  const steer = clamp(input.steer, -1, 1);
  const reverse = clamp(input.reverse ?? 0, 0, 1);

  let speed = state.speed;
  // The brake takes the speed toward zero and holds it there. It used to push
  // straight through zero, which made the brake pedal the reverse pedal: a
  // child holding it at a kerb rolled backwards into the road at 21 km/h.
  if (brake > 0) {
    const stopping = brake * DRIVE.brake * dt;
    speed = speed > 0 ? Math.max(0, speed - stopping) : Math.min(0, speed + stopping);
  }
  const accel = throttle * DRIVE.accel * (offRoad ? DRIVE.offRoadAccel : 1);
  speed += accel * dt;
  // Reverse bites from a crawl only, so the gear can never be slammed into at
  // speed, and it pulls away gently.
  if (reverse > 0 && speed <= DRIVE.reverseEngage) speed -= reverse * DRIVE.reverseAccel * dt;
  speed -= speed * DRIVE.drag * dt;
  // Sand caps the speed rather than dragging the car to a crawl: a kerb you can
  // cross at walking pace is a wall with extra steps.
  if (offRoad && Math.abs(speed) > DRIVE.offRoadMax) speed = Math.sign(speed) * DRIVE.offRoadMax;
  speed = clamp(speed, -DRIVE.reverseSpeed, DRIVE.maxSpeed);

  // A car turns because it is moving. At a standstill the wheel is not a pivot.
  const grip = Math.min(1, Math.abs(speed) / DRIVE.gripFloor);
  const direction = speed >= 0 ? 1 : -1;
  const heading = state.heading + steer * DRIVE.turnRate * grip * direction * dt;

  return {
    x: state.x + Math.cos(heading) * speed * dt,
    z: state.z + Math.sin(heading) * speed * dt,
    heading,
    speed,
  };
}

function distanceToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared === 0) return Math.hypot(px - ax, pz - az);
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / lengthSquared, 0, 1);
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

export type RoadContact = {
  /** Metres from the carriageway edge: positive is on the road. */
  clearance: number;
  road: ChunkRoad | null;
  name: string;
};

/**
 * How far the car is from the nearest carriageway, measured from its edge.
 * This is what decides grip and what the HUD calls the street you are on.
 */
export function nearestRoad(x: number, z: number, roads: ChunkRoad[]): RoadContact {
  let best = Number.POSITIVE_INFINITY;
  let road: ChunkRoad | null = null;
  for (const candidate of roads) {
    for (let index = 1; index < candidate.p.length; index += 1) {
      const [ax, az] = candidate.p[index - 1];
      const [bx, bz] = candidate.p[index];
      const distance = distanceToSegment(x, z, ax, az, bx, bz);
      if (distance < best) {
        best = distance;
        road = candidate;
      }
    }
  }
  return {
    clearance: best === Number.POSITIVE_INFINITY ? -Infinity : road ? road.w / 2 - best : -Infinity,
    road,
    name: road?.n ?? "",
  };
}

/** A place to stand the car on at the start: the middle of the longest driveable street. */
export function startOf(roads: ChunkRoad[]): DriveState {
  const driveable = roads
    .filter((road) => road.w >= 6 && road.p.length >= 2)
    .sort((a, b) => lengthOf(b) - lengthOf(a));
  const road = driveable[0] ?? roads[0];
  if (!road) return { x: 0, z: 0, heading: 0, speed: 0 };
  const middle = road.p[Math.floor(road.p.length / 2)] ?? road.p[0];
  const next = road.p[Math.floor(road.p.length / 2) + 1] ?? road.p[road.p.length - 1];
  return {
    x: middle[0],
    z: middle[1],
    heading: Math.atan2(next[1] - middle[1], next[0] - middle[0]),
    speed: 0,
  };
}

export function lengthOf(road: ChunkRoad): number {
  let total = 0;
  for (let index = 1; index < road.p.length; index += 1) {
    total += Math.hypot(road.p[index][0] - road.p[index - 1][0], road.p[index][1] - road.p[index - 1][1]);
  }
  return total;
}

/** The destination a fare asks for: a named street, at the point nearest the centre. */
export type Destination = { x: number; z: number; name: string };

export function destinations(roads: ChunkRoad[]): Destination[] {
  const byName = new Map<string, ChunkRoad>();
  for (const road of roads) {
    if (!road.n || road.w < 6) continue;
    const existing = byName.get(road.n);
    if (!existing || lengthOf(road) > lengthOf(existing)) byName.set(road.n, road);
  }
  return [...byName.entries()]
    .map(([name, road]) => {
      const point = road.p.reduce(
        (best, current) => (Math.hypot(current[0], current[1]) < Math.hypot(best[0], best[1]) ? current : best),
        road.p[0],
      );
      return { x: point[0], z: point[1], name };
    })
    .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
}

export function metresBetween(a: { x: number; z: number }, b: { x: number; z: number }) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}


/** Ray casting: true when the point is inside the footprint. */
export function pointInPolygon(x: number, z: number, polygon: Array<[number, number]>): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const [xi, zi] = polygon[index];
    const [xj, zj] = polygon[previous];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export type Footprint = {
  /** Bounding box, so most tests never reach the polygon. */
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  p: Array<[number, number]>;
};

export function footprints(buildings: ChunkBuilding[]): Footprint[] {
  return buildings.map((building) => {
    const xs = building.p.map((point) => point[0]);
    const zs = building.p.map((point) => point[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), p: building.p };
  });
}

/**
 * True when a car of this radius at this point is inside a wall. The radius is
 * sampled on four sides rather than as a circle: four point tests per footprint
 * is cheap enough to run every frame and it catches the corners that matter.
 */
export function hitsBuilding(x: number, z: number, shapes: Footprint[], radius: number): boolean {
  for (const shape of shapes) {
    if (x + radius < shape.x0 || x - radius > shape.x1 || z + radius < shape.z0 || z - radius > shape.z1) continue;
    if (
      pointInPolygon(x, z, shape.p) ||
      pointInPolygon(x + radius, z, shape.p) ||
      pointInPolygon(x - radius, z, shape.p) ||
      pointInPolygon(x, z + radius, shape.p) ||
      pointInPolygon(x, z - radius, shape.p)
    ) {
      return true;
    }
  }
  return false;
}

/** A wall, as the drive sees it: the footprints and the car's own radius. */
export type Wall = {
  shapes: Footprint[];
  /** Metres from the car's centre to the paint. */
  radius: number;
  /**
   * Things a car genuinely cannot cross, kept apart from the buildings so they
   * can be tuned on their own: guardrails, planters and forecourt walls.
   *
   * Pavements are deliberately not here. A real car can mount a kerb, it is just
   * bad for it, and `DRIVE.offRoadMax` already charges that price. Making every
   * kerb a wall would turn each street into a slot.
   */
  barriers?: Footprint[];
};

/**
 * The rails, as things that stop a car.
 *
 * A guardrail is a line in the map and a wall to the drive, so each segment
 * becomes a thin rectangle: the segment pushed out by half its thickness on both
 * sides. 0.5 m is the width of the rail we draw plus the paint on the car, so
 * the refusal happens where the two would touch rather than where the centres
 * meet.
 */
export function railBarriers(rails: Array<{ p: Array<[number, number]> }>, halfWidth = 0.25): Footprint[] {
  const out: Footprint[] = [];
  for (const rail of rails) {
    for (let index = 1; index < rail.p.length; index += 1) {
      const [ax, az] = rail.p[index - 1];
      const [bx, bz] = rail.p[index];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 0.01) continue;
      const nx = (-dz / length) * halfWidth;
      const nz = (dx / length) * halfWidth;
      const poly: Array<[number, number]> = [
        [ax + nx, az + nz],
        [bx + nx, bz + nz],
        [bx - nx, bz - nz],
        [ax - nx, az - nz],
      ];
      const xs = poly.map((point) => point[0]);
      const zs = poly.map((point) => point[1]);
      out.push({ x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), p: poly });
    }
  }
  return out;
}

export type DriveStep = {
  state: DriveState;
  /** True when the step was refused because it would have put the car in a wall. */
  blocked: boolean;
  /** Metres per second spent on the wall: 0 unless the step was blocked. */
  impact: number;
};

/**
 * One physics step with the buildings in the way.
 *
 * A wall refuses the move rather than taking the car: the car keeps its last
 * clear position, so it can never be pushed inside a building, and the speed it
 * arrived with is spent on the impact. That is a stop, not a hold - the next
 * step that does not lead into the wall is taken, which is what lets a driver
 * back off with the reverse gear.
 */
/** Everything that stops the car, as one test: the buildings and the barriers. */
function stoppedAt(x: number, z: number, wall: Wall): boolean {
  if (hitsBuilding(x, z, wall.shapes, wall.radius)) return true;
  return wall.barriers ? hitsBuilding(x, z, wall.barriers, wall.radius) : false;
}

/** How far the car rocks out of a gap. A nudge, not a teleport. */
export const ESCAPE_STEP = 0.3;

/**
 * The way out of a gap.
 *
 * A wall stops a car honestly: it cannot go forward, so it stops, and reverse
 * takes it back. A gap between two buildings is different - measured on this
 * chunk, 60 of 90,103 free points have a heading where neither a forward nor a
 * reverse 0.5 m step is accepted, and 290 of 1,441,648 (position, heading) pairs
 * are deadlocked. A player who reaches one is stuck for the rest of the shift
 * with no input that helps, which is worse than a wall because nothing on screen
 * says why.
 *
 * So when both directions are refused, the car rocks out instead: the nearest
 * free line behind it, 0.3 m, at the heading it already has. The heading is kept
 * on purpose - this is the car shuffling back, not the game turning it.
 */
/**
 * Metres from a point to the nearest building, 0 when it is inside one.
 *
 * The escape needs this and not just "is the step free": in a forecourt there is
 * always a free direction, and some of them are deeper in. The direction that
 * matters is the one that gets farther from the walls.
 */
export function clearanceToBuildings(x: number, z: number, shapes: Footprint[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const shape of shapes) {
    if (x < shape.x0 - 8 || x > shape.x1 + 8 || z < shape.z0 - 8 || z > shape.z1 + 8) continue;
    if (pointInPolygon(x, z, shape.p)) return 0;
    for (let index = 1; index < shape.p.length; index += 1) {
      const distance = distanceToSegment(x, z, shape.p[index - 1][0], shape.p[index - 1][1], shape.p[index][0], shape.p[index][1]);
      if (distance < best) best = distance;
    }
  }
  return best;
}

export function escapeFrom(state: DriveState, wall: Wall, distance = ESCAPE_STEP): DriveState | null {
  const here = clearanceToBuildings(state.x, state.z, wall.shapes);

  // A car whose own position is blocked is not in a gap, it is inside something -
  // a spawn, a teleport or a bad chunk can put one there, and then every 0.3 m
  // nudge is still inside the walls: measured, a car at the centroid of a
  // footprint never left it in 20 seconds of held throttle. So when the car is
  // blocked where it stands, the search reaches further until it is clear.
  if (stoppedAt(state.x, state.z, wall)) {
    for (const reach of [0.5, 1, 2, 4, 8, 16, 24]) {
      let furthest: { state: DriveState; clearance: number } | null = null;
      for (let ring = 0; ring < 16; ring += 1) {
        const heading = (ring * Math.PI) / 8;
        const x = state.x + Math.cos(heading) * reach;
        const z = state.z + Math.sin(heading) * reach;
        if (stoppedAt(x, z, wall)) continue;
        const clearance = clearanceToBuildings(x, z, wall.shapes);
        if (!furthest || clearance > furthest.clearance) {
          furthest = { state: { x, z, heading: state.heading, speed: 0 }, clearance };
        }
      }
      if (furthest) return furthest.state;
    }
    return null;
  }

  const back = state.heading + Math.PI;
  let best: { state: DriveState; clearance: number } | null = null;
  let straightBack: DriveState | null = null;
  // Sixteen directions, tried from straight back outwards, so the fallback is the
  // way the car came in.
  for (let ring = 0; ring < 16; ring += 1) {
    const heading = back + (ring * Math.PI) / 8;
    const x = state.x + Math.cos(heading) * distance;
    const z = state.z + Math.sin(heading) * distance;
    if (stoppedAt(x, z, wall)) continue;
    const candidate: DriveState = { x, z, heading: state.heading, speed: 0 };
    if (!straightBack) straightBack = candidate;
    // Free is not the same as out: prefer a step that gets farther from the walls.
    const clearance = clearanceToBuildings(x, z, wall.shapes);
    if (clearance > here + 0.01 && (!best || clearance > best.clearance)) best = { state: candidate, clearance };
  }
  return best ? best.state : straightBack;
}

export function driveInto(state: DriveState, input: DriveInput, dt: number, offRoad: boolean, wall: Wall): DriveStep {
  const next = stepDrive(state, input, dt, offRoad);
  if (!stoppedAt(next.x, next.z, wall)) {
    return { state: next, blocked: false, impact: 0 };
  }
  const impact = Math.abs(state.speed);
  // Forward is refused. If reverse is refused too this is a gap, not a wall, and
  // the car rocks out; otherwise it is an honest wall and it just stops.
  const backX = state.x - Math.cos(state.heading) * 0.5;
  const backZ = state.z - Math.sin(state.heading) * 0.5;
  if (stoppedAt(backX, backZ, wall)) {
    const out = escapeFrom(state, wall);
    if (out) return { state: out, blocked: true, impact };
  }
  return {
    state: { ...state, speed: -state.speed * 0.12 },
    blocked: true,
    impact,
  };
}

/**
 * A traffic car may not hold the player still.
 *
 * Measured on production: a taxi that left the road at 90.86, 35.16 sat at 0 to
 * 3 كم/س for four minutes with 21 carHits. The scene cuts the taxi's speed to 30
 * per cent on every contact, billed once per half second, so a traffic car on one
 * side and a building on the other made the player immovable - and the thing
 * cutting the speed was not a wall, so nothing in the collision geometry could
 * explain it.
 *
 * The rule here is narrow on purpose: this does NOT soften traffic speed or the
 * cost of a collision for a moving car, and the player still takes the damage for
 * every contact. It only says that once the taxi has been at walking pace or
 * slower for a second while touching traffic, the contact stops taking the speed
 * and the other car is pushed aside instead. A rule against softening traffic
 * should not be read as a licence for a parked car to make the player immovable.
 */
export const PINCH_SPEED = 1.4; // m/s, about 5 km/h
export const PINCH_SECONDS = 1;

/**
 * What a contact costs, and why the two numbers differ.
 *
 * They are different events: a car is a tonne of metal that should hurt, and a
 * person is someone the player must not squash, so the pedestrian contact is the
 * gentler one on the speed and the louder one on the horn. Both were undocumented
 * numbers in raml-scene.ts before this, and the next person to touch the traffic
 * pass would have found one and not the other.
 */
export const CAR_CONTACT_SLOW = 0.3;
export const WALKER_CONTACT_SLOW = 0.55;

/** How long after one shove before the next, so a pinned car creeps out rather than jumping. */
export const SHOVE_INTERVAL_MS = 800;

/**
 * Whether a pinned car should be shoved out, independent of what is in front of it.
 *
 * The first escape asked "can I move?" - forward and reverse both refused. On
 * production the car sat at 0 km/h five metres off the road with free directions
 * and no speed, because what was taking its speed was a pedestrian, not a wall.
 * The question that matters is "am I moving?", so this uses the pinch rule's own
 * signal: walking pace for a second with the throttle held.
 */
export function shouldShovePinned(pinnedSeconds: number, throttle: number, sinceLastShoveMs: number): boolean {
  return pinnedSeconds >= PINCH_SECONDS && throttle > 0 && sinceLastShoveMs >= SHOVE_INTERVAL_MS;
}

/** Whether a contact still takes the player's speed, given how long they have been pinned. */
export function contactTakesSpeed(speed: number, pinnedSeconds: number): boolean {
  if (Math.abs(speed) >= PINCH_SPEED) return true;
  return pinnedSeconds < PINCH_SECONDS;
}

/** The fare: distance priced by the metre, plus a tip that shrinks with time. */
export function fareFor(distance: number, seconds: number): { base: number; tip: number; total: number } {
  const base = Math.round(distance * 0.45 + 8);
  const tip = Math.max(0, Math.round(12 - seconds * 0.08));
  return { base, tip, total: base + tip };
}
