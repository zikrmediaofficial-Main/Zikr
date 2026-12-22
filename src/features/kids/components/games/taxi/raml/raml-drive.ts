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
  /**
   * Metres per second of impact below which a contact costs nothing.
   *
   * A car resting against a wall must not bleed damage. Without a floor, a car
   * held on the throttle at a wall billed a hit every time the bounce cleared the
   * contact and the throttle drove it back in: measured on production, 35 s of
   * held throttle with the position moving one metre, damage 12.9 -> 19.9 and
   * hits 6 -> 27. Damage is for hitting something, not for touching it.
   */
  damageImpactFloor: 1.5,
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
export function startOf(roads: ChunkRoad[], wall?: Wall): DriveState {
  const driveable = roads
    .filter((road) => road.w >= 6 && road.p.length >= 2)
    .sort((a, b) => lengthOf(b) - lengthOf(a));
  const road = driveable[0] ?? roads[0];
  if (!road) return { x: 0, z: 0, heading: 0, speed: 0 };
  const middle = Math.floor(road.p.length / 2);
  // The middle of the longest street first, then the points either side of it.
  // A car dropped inside a footprint or in a gap cannot be steered out of it:
  // grip is zero below 2.5 m/s, so a wedged spawn is a car that will not turn
  // and a player who concludes the game is broken. The spawn is validated for
  // clearance instead of assumed to be clear.
  const candidates: DriveState[] = [];
  for (let offset = 0; offset < road.p.length; offset += 1) {
    for (const index of [middle + offset, middle - offset]) {
      if (index < 0 || index >= road.p.length - 1) continue;
      const here = road.p[index];
      const next = road.p[index + 1];
      candidates.push({
        x: here[0],
        z: here[1],
        heading: Math.atan2(next[1] - here[1], next[0] - here[0]),
        speed: 0,
      });
    }
  }
  const fallback =
    candidates[0] ?? { x: road.p[0][0], z: road.p[0][1], heading: 0, speed: 0 };
  if (!wall) return fallback;
  return candidates.find((candidate) => spawnClear(candidate, wall)) ?? fallback;
}

/**
 * Whether the car can be dropped here: clear of the walls, with room to move
 * both ways. A spawn that fails this is a spawn the player cannot drive out of.
 */
export function spawnClear(state: DriveState, wall: Wall): boolean {
  if (stoppedAt(state.x, state.z, wall)) return false;
  const ahead = 4;
  if (stoppedAt(state.x + Math.cos(state.heading) * ahead, state.z + Math.sin(state.heading) * ahead, wall)) return false;
  if (stoppedAt(state.x - Math.cos(state.heading) * ahead, state.z - Math.sin(state.heading) * ahead, wall)) return false;
  return clearanceToBuildings(state.x, state.z, wall.shapes) >= wall.radius + 0.5;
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
  /** Which building this shape came from, so coverage can be counted. */
  from?: number;
};

/**
 * The side of one clipping cell, in metres.
 *
 * A footprint a street runs through is cut into cells this big and the cells
 * over the carriageway are dropped. One metre is finer than any gap the car can
 * fit through (its radius is 1.5 m), so a cell that is kept is a piece of
 * building the car can hit, and a cell that is dropped is a piece the car needs
 * to drive on.
 */
const CLIP_CELL = 1;

export function footprints(buildings: ChunkBuilding[], roads?: ChunkRoad[]): Footprint[] {
  const all: Footprint[] = buildings.map((building, index) => {
    const xs = building.p.map((point) => point[0]);
    const zs = building.p.map((point) => point[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), p: building.p, from: index };
  });
  if (!roads) return all;
  // A footprint with a street through it used to be refused a collider entirely,
  // because no collision response can make a building and a street occupy the
  // same ground. Refusing it whole kept the street drivable and let the car drive
  // through the building: measured on raml.json, 48 of 275 footprints are crossed
  // by a driveable centreline, so 17.5% of the city was pass-through.
  //
  // So it is clipped instead of dropped: the part of the building outside the
  // carriageway keeps its collider, the band the car needs does not. The street
  // stays drivable and the building stays solid, which is the only answer that
  // keeps both.
  const driveable = roads.filter((road) => road.p.length > 1 && road.w >= 5 && road.c !== "steps" && road.c !== "footway");
  const out: Footprint[] = [];
  for (const shape of all) {
    const crossing = driveable.filter((road) => containsStreet(shape, [road]));
    if (!crossing.length) {
      out.push(shape);
      continue;
    }
    out.push(...clipFootprint(shape, crossing));
  }
  return out;
}

/** True when the cell comes within the carriageway's half-width of a centreline. */
function cellMeetsCarriageway(cx: number, cz: number, roads: ChunkRoad[]): boolean {
  // The cell's own half-diagonal is the margin: a cell is dropped if any part of
  // it can reach the band, so the clip errs toward the street, never the wall.
  const reach = (CLIP_CELL * Math.SQRT2) / 2;
  for (const road of roads) {
    const band = road.w / 2;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      if (distanceToSegment(cx, cz, ax, az, bx, bz) < band + reach) return true;
    }
  }
  return false;
}

/**
 * The building, minus the carriageway.
 *
 * The footprint is laid over a one-metre grid; a cell is kept when its centre is
 * inside the building and clear of every crossing road's band. Kept cells are
 * merged into rectangles - a run along one row, then stacked down the rows that
 * carry the same run - so a 15x19 m block costs a handful of shapes rather than
 * three hundred.
 */
function clipFootprint(shape: Footprint, roads: ChunkRoad[]): Footprint[] {
  const columns = Math.ceil((shape.x1 - shape.x0) / CLIP_CELL);
  const rows = Math.ceil((shape.z1 - shape.z0) / CLIP_CELL);
  const kept: boolean[][] = [];
  for (let row = 0; row < rows; row += 1) {
    const line: boolean[] = [];
    for (let column = 0; column < columns; column += 1) {
      const cx = shape.x0 + (column + 0.5) * CLIP_CELL;
      const cz = shape.z0 + (row + 0.5) * CLIP_CELL;
      line.push(pointInPolygon(cx, cz, shape.p) && !cellMeetsCarriageway(cx, cz, roads));
    }
    kept.push(line);
  }

  // A run that repeats down consecutive rows is one rectangle, so a block cut in
  // two by a street costs a handful of shapes rather than three hundred cells.
  const open = new Map<string, { column: number; end: number; from: number; to: number }>();
  const out: Footprint[] = [];
  const emit = (column: number, end: number, fromRow: number, toRow: number) => {
    const x0 = shape.x0 + column * CLIP_CELL;
    const x1 = Math.min(shape.x1, shape.x0 + end * CLIP_CELL);
    const z0 = shape.z0 + fromRow * CLIP_CELL;
    const z1 = Math.min(shape.z1, shape.z0 + toRow * CLIP_CELL);
    if (x1 - x0 < 1e-6 || z1 - z0 < 1e-6) return;
    out.push({ x0, x1, z0, z1, p: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], from: shape.from });
  };
  for (let row = 0; row < rows; row += 1) {
    const seen = new Set<string>();
    let column = 0;
    while (column < columns) {
      if (!kept[row][column]) { column += 1; continue; }
      const start = column;
      while (column < columns && kept[row][column]) column += 1;
      const key = start + ':' + column;
      seen.add(key);
      const running = open.get(key);
      if (running && running.to === row - 1) running.to = row;
      else {
        if (running) emit(running.column, running.end, running.from, running.to + 1);
        open.set(key, { column: start, end: column, from: row, to: row });
      }
    }
    for (const [key, running] of Array.from(open.entries())) {
      if (!seen.has(key)) { emit(running.column, running.end, running.from, running.to + 1); open.delete(key); }
    }
  }
  for (const running of open.values()) emit(running.column, running.end, running.from, running.to + 1);
  return out;
}

/** True when a driveable centreline runs through this footprint. */
function containsStreet(shape: Footprint, roads: ChunkRoad[]): boolean {
  for (const road of roads) {
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      if (Math.max(ax, bx) < shape.x0 - 1 || Math.min(ax, bx) > shape.x1 + 1) continue;
      if (Math.max(az, bz) < shape.z0 - 1 || Math.min(az, bz) > shape.z1 + 1) continue;
      const length = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(length));
      for (let step = 0; step <= steps; step += 1) {
        const t = step / steps;
        if (pointInPolygon(ax + (bx - ax) * t, az + (bz - az) * t, shape.p)) return true;
      }
    }
  }
  return false;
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

//
// The slide tries the intended direction first and then widens the angle up to a
// right angle either way, so a wall at an angle is scraped along instead of
// stopping the car.
const SLIDE_ANGLES = [0, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75, 90, -90];

/**
 * A few centimetres toward the direction with the most room.
 *
 * A car can end up held by contact rather than by geometry: on production, full
 * lock and reverse moved the heading twelve degrees in ten seconds with the
 * throttle down, which is not a car that is out of grip, it is a car something is
 * holding. Steering cannot fix that, so when the player is asking the car to move
 * and it has not moved for half a second, the scene pushes it out of the contact a
 * little each frame, along the direction that gets it furthest from the walls.
 * Small on purpose: a nudge, not a teleport.
 */
export function pushOut(state: DriveState, wall: Wall, step = 0.06): DriveState | null {
  const here = clearanceToBuildings(state.x, state.z, wall.shapes);
  let best: DriveState | null = null;
  let bestClearance = here;
  for (let ring = 0; ring < 16; ring += 1) {
    const heading = (ring * Math.PI) / 8;
    const x = state.x + Math.cos(heading) * 0.5;
    const z = state.z + Math.sin(heading) * 0.5;
    if (stoppedAt(x, z, wall)) continue;
    const clearance = clearanceToBuildings(x, z, wall.shapes);
    if (clearance > bestClearance + 0.05) {
      bestClearance = clearance;
      best = { x, z, heading: state.heading, speed: 0 };
    }
  }
  if (!best) return null;
  const dx = best.x - state.x;
  const dz = best.z - state.z;
  const length = Math.hypot(dx, dz);
  if (length < 1e-6) return null;
  const x = state.x + (dx / length) * step;
  const z = state.z + (dz / length) * step;
  if (stoppedAt(x, z, wall)) return null;
  return { x, z, heading: state.heading, speed: 0 };
}

export function driveInto(state: DriveState, input: DriveInput, dt: number, offRoad: boolean, wall: Wall): DriveStep {
  const next = stepDrive(state, input, dt, offRoad);
  if (!stoppedAt(next.x, next.z, wall)) {
    return { state: next, blocked: false, impact: 0 };
  }
  const impact = Math.abs(state.speed);
  // A wall does not stop the car dead: it takes the component of the move that
  // goes into the wall and keeps the component along it. Without this a car in a
  // narrow street can rotate but not translate, which is the wedge that cost the
  // last four sessions: measured, 35 s of held throttle moved the car one metre.
  const dx = next.x - state.x;
  const dz = next.z - state.z;
  const travel = Math.hypot(dx, dz);
  if (travel > 1e-6) {
    const aimed = Math.atan2(dz, dx);
    for (const degrees of SLIDE_ANGLES) {
      const turn = (degrees * Math.PI) / 180;
      const share = Math.cos(turn);
      const x = state.x + Math.cos(aimed + turn) * travel * share;
      const z = state.z + Math.sin(aimed + turn) * travel * share;
      if (stoppedAt(x, z, wall)) continue;
      return { state: { x, z, heading: next.heading, speed: next.speed * share }, blocked: true, impact };
    }
  }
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
 * signal: walking pace for a second while the player is asking it to move.
 *
 * "Asking it to move" is the throttle OR reverse. It used to be the throttle
 * only, which meant the one case a player is most likely to be in - stopped
 * nose-first against something, holding reverse - was the one case that never got
 * a shove. Measured on production 91d6038d: twenty seconds of held reverse at
 * (-26.45, -98.13) moved the car by nothing at all.
 */
export function shouldShovePinned(pinnedSeconds: number, demand: number, sinceLastShoveMs: number): boolean {
  return pinnedSeconds >= PINCH_SECONDS && demand > 0 && sinceLastShoveMs >= SHOVE_INTERVAL_MS;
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
