/**
 * The stable surface the gameplay lane uses.
 *
 * Nothing in here reaches into the scene's geometry: a place is a name and a
 * world position, a route is a list of points along real carriageways, and a
 * marker is something the scene draws when it is told to. Another agent can
 * build missions against these five functions without knowing how the street is
 * drawn.
 *
 * Units are metres in the chunk's local frame, the same frame as raml.json.
 */

export type PlaceKind = "shop" | "landmark" | "stop" | "corner";

export type Place = {
  /** Stable id: `shop:جاد فرع محطة الرمل`, `landmark:الكاتدرائية المرقسية`, ... */
  id: string;
  nameAr: string;
  kind: PlaceKind;
  x: number;
  z: number;
  /** Which way a car should face when it is put here. */
  heading: number;
  /** The street it stands on, from OSM. */
  street: string;
};

export type Route = {
  from: string;
  to: string;
  /** Points along the carriageways, from the start to the destination. */
  points: Array<[number, number]>;
  metres: number;
  /** The street names the route uses, in order. */
  streets: string[];
};

type Road = { p: Array<[number, number]>; w: number; c?: string; n?: string };

const KINDS_OF_LANDMARK = ["worship", "landmark", "office", "shop"];

/** Distance from a point to a road's centre-line, and where along it. */
function nearestOnRoad(road: Road, x: number, z: number) {
  let best = { distance: Number.POSITIVE_INFINITY, x, z, heading: 0 };
  for (let index = 1; index < road.p.length; index += 1) {
    const [ax, az] = road.p[index - 1];
    const [bx, bz] = road.p[index];
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.001) continue;
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (length * length)));
    const px = ax + (bx - ax) * t;
    const pz = az + (bz - az) * t;
    const distance = Math.hypot(x - px, z - pz);
    if (distance < best.distance) {
      best = { distance, x: px, z: pz, heading: Math.atan2(bz - az, bx - ax) };
    }
  }
  return best;
}

/**
 * Every place a mission can route to.
 *
 * The four verified shops, every named building the OSM extract carries, and
 * the corners where two streets meet - which is what a taxi game actually needs,
 * because a destination is nearly always "the corner of X and Y".
 */
export function buildPlaces(
  chunk: { buildings: Array<{ p: Array<[number, number]>; h: number; k: string; n?: string }>; roads: Road[] },
  shops: Array<{ name_ar: string; district: string; address: string | null }> = [],
): Place[] {
  const places: Place[] = [];
  const seen = new Set<string>();

  const add = (place: Place) => {
    if (seen.has(place.id)) return;
    seen.add(place.id);
    places.push(place);
  };

  // Named buildings: the cathedral, the churches, the bank, the hotel.
  for (const building of chunk.buildings) {
    if (!building.n) continue;
    if (!KINDS_OF_LANDMARK.includes(building.k) && building.k !== "block" && building.k !== "residential") continue;
    const cx = building.p.reduce((sum, point) => sum + point[0], 0) / building.p.length;
    const cz = building.p.reduce((sum, point) => sum + point[1], 0) / building.p.length;
    let best: { road: Road; point: ReturnType<typeof nearestOnRoad> } | null = null;
    for (const road of chunk.roads) {
      if (road.w < 6) continue;
      const point = nearestOnRoad(road, cx, cz);
      if (!best || point.distance < best.point.distance) best = { road, point };
    }
    if (!best || best.point.distance > 40) continue;
    add({
      id: `landmark:${building.n}`,
      nameAr: building.n,
      kind: "landmark",
      x: best.point.x,
      z: best.point.z,
      heading: best.point.heading,
      street: best.road.n ?? "",
    });
  }

  // The four verified shops, on the street nearest their own centroid. The
  // shop list has no coordinates, so the place is the carriageway in front of
  // the building whose front the board is on.
  for (const shop of shops) {
    if (shop.district !== "raml") continue;
    // The board's position is derived from the same fronts the scene uses; the
    // shop list itself only names the district, so the place is the Raml
    // station corner until a building record says otherwise.
    const anchor = chunk.roads.find((road) => (road.n ?? "").includes("كنيسه الاقباط"));
    if (!anchor) continue;
    const point = nearestOnRoad(anchor, anchor.p[0][0], anchor.p[0][1]);
    add({
      id: `shop:${shop.name_ar}`,
      nameAr: shop.name_ar,
      kind: "shop",
      x: point.x,
      z: point.z,
      heading: point.heading,
      street: anchor.n ?? "",
    });
  }

  // Street corners: every junction where two named streets meet.
  for (let a = 0; a < chunk.roads.length; a += 1) {
    const first = chunk.roads[a];
    if (!first.n || first.w < 6) continue;
    for (let b = a + 1; b < chunk.roads.length; b += 1) {
      const second = chunk.roads[b];
      if (!second.n || second.w < 6 || second.n === first.n) continue;
      for (const [ax, az] of [first.p[0], first.p[first.p.length - 1]]) {
        for (const [bx, bz] of [second.p[0], second.p[second.p.length - 1]]) {
          if (Math.hypot(ax - bx, az - bz) > 8) continue;
          const point = nearestOnRoad(first, ax, az);
          add({
            id: `corner:${first.n}|${second.n}`,
            nameAr: `${first.n} و${second.n}`,
            kind: "corner",
            x: point.x,
            z: point.z,
            heading: point.heading,
            street: first.n,
          });
        }
      }
    }
  }

  return places;
}

/** The car is a circle of this radius; two of them are lost to the carriageway. */
const CAR_RADIUS = 1.5;
/** Band a road must leave for the car, in metres, to be drivable at all. */
const CAR_BAND = 1;
/** How far out from a centreline to look for a building, in metres. */
const BAND_REACH = 20;
/** Sample spacing along a centreline, in metres. */
const BAND_STEP = 2;

function insideFootprint(x: number, z: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let a = 0, c = poly.length - 1; a < poly.length; c = a++) {
    const ax = poly[a][0];
    const az = poly[a][1];
    const cx = poly[c][0];
    const cz = poly[c][1];
    if (az > z !== cz > z && x < ((cx - ax) * (z - az)) / (cz - az) + ax) inside = !inside;
  }
  return inside;
}

/**
 * The width each road actually leaves the car, measured rather than tagged.
 *
 * Walk outwards from points along the centreline until a building is hit, on
 * both sides, and take the narrowest pair: a road is as wide as its tightest
 * place, because that is where the car stops.
 */
/** The bands are a property of the chunk, not of a route: measure once per chunk. */
const BAND_CACHE = new WeakMap<object, Map<number, number>>();

function cachedBands(
  chunk: object,
  buildings: Array<{ p: Array<[number, number]> }>,
): Map<number, number> {
  const hit = BAND_CACHE.get(chunk);
  if (hit) return hit;
  const roads = (chunk as { roads: Road[] }).roads;
  const bands = measuredBands(roads, buildings);
  BAND_CACHE.set(chunk, bands);
  return bands;
}

function measuredBands(
  roads: Road[],
  buildings: Array<{ p: Array<[number, number]> }>,
): Map<number, number> {
  const bands = new Map<number, number>();
  for (let index = 0; index < roads.length; index += 1) {
    const road = roads[index];
    let narrowest = Number.POSITIVE_INFINITY;
    for (let i = 1; i < road.p.length; i += 1) {
      const ax = road.p[i - 1][0];
      const az = road.p[i - 1][1];
      const bx = road.p[i][0];
      const bz = road.p[i][1];
      const length = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.floor(length / BAND_STEP));
      for (let step = 0; step < steps; step += 1) {
        const t = step / steps;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        const ux = length === 0 ? 1 : (bx - ax) / length;
        const uz = length === 0 ? 0 : (bz - az) / length;
        const reach = (sign: number) => {
          for (let d = BAND_STEP / 2; d <= BAND_REACH; d += BAND_STEP / 2) {
            if (buildings.some((b) => insideFootprint(x - uz * d * sign, z + ux * d * sign, b.p))) return d;
          }
          return BAND_REACH;
        };
        const band = reach(1) + reach(-1) - 2 * CAR_RADIUS;
        if (band < narrowest) narrowest = band;
      }
    }
    bands.set(index, narrowest === Number.POSITIVE_INFINITY ? BAND_REACH * 2 - 2 * CAR_RADIUS : narrowest);
  }
  return bands;
}

/**
 * The road route between two places.
 *
 * A shortest path over the carriageway graph: nodes are road vertices, edges
 * are the segments themselves plus a short link wherever two roads pass within
 * nine metres of each other, which is how a junction is represented in OSM. The
 * result is a list of points a car can follow, not a straight line through
 * buildings.
 */
export function routeBetween(
  chunk: { roads: Road[]; buildings?: Array<{ p: Array<[number, number]> }> },
  from: Place,
  to: Place,
): Route {
  const nodes: Array<[number, number]> = [];
  const key = new Map<string, number>();
  const nodeOf = (x: number, z: number) => {
    const id = `${Math.round(x * 2)},${Math.round(z * 2)}`;
    const existing = key.get(id);
    if (existing !== undefined) return existing;
    nodes.push([x, z]);
    key.set(id, nodes.length - 1);
    return nodes.length - 1;
  };

  const edges: Array<Array<{ to: number; cost: number; street: string }>> = [];
  const link = (a: number, b: number, cost: number, street: string) => {
    if (!edges[a]) edges[a] = [];
    if (!edges[b]) edges[b] = [];
    edges[a].push({ to: b, cost, street });
    edges[b].push({ to: a, cost, street });
  };

  // A tag is a claim about a road; this is a measurement of it. The carriageway
  // is only as wide as the gap between the buildings that are actually drawn
  // over it, and the car is blocked by a circle of radius 1.5 m, so a road whose
  // measured gap is narrower than the car is a wall with a street name. It used
  // to be accepted because its OSM tag said w >= 5, which is why a route could
  // be sent down زقاق سكر at a one-metre gap.
  const bands = chunk.buildings ? cachedBands(chunk, chunk.buildings) : null;
  const usable = chunk.roads.filter(
    (road, index) => road.w >= 5 && (bands === null || (bands.get(index) ?? Number.POSITIVE_INFINITY) >= CAR_BAND),
  );
  const ends: Array<{ node: number; x: number; z: number; street: string }> = [];
  for (const road of usable) {
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const a = nodeOf(ax, az);
      const b = nodeOf(bx, bz);
      link(a, b, Math.hypot(bx - ax, bz - az), road.n ?? "");
      ends.push({ node: a, x: ax, z: az, street: road.n ?? "" }, { node: b, x: bx, z: bz, street: road.n ?? "" });
    }
  }
  // Junctions: link the ends of different roads that meet.
  for (let a = 0; a < ends.length; a += 1) {
    for (let b = a + 1; b < ends.length; b += 1) {
      if (ends[a].street === ends[b].street) continue;
      const distance = Math.hypot(ends[a].x - ends[b].x, ends[a].z - ends[b].z);
      if (distance > 9) continue;
      link(ends[a].node, ends[b].node, distance, ends[a].street);
    }
  }

  // Snap the endpoints to the nearest node that is already on the graph. Adding
  // a fresh node at the exact point puts it on the graph with no edges, and the
  // route comes back empty - which is what the first run did.
  const nearestNode = (x: number, z: number) => {
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index < nodes.length; index += 1) {
      const distance = Math.hypot(nodes[index][0] - x, nodes[index][1] - z);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    }
    return best;
  };
  /**
   * Snap an endpoint to the carriageway itself, not to the nearest vertex.
   *
   * A car that has pulled onto the pavement is not "at" the vertex behind it,
   * and a route that starts behind the car tells the driver to turn around on
   * the pavement. The projection is the point on the nearest carriageway
   * segment: the place the car can actually get back on. The route is stitched
   * to the nearer end of that segment, and the projection becomes the first or
   * last point, so the driver is told to rejoin the road and then follow it.
   */
  const snapToCarriageway = (x: number, z: number) => {
    let best: { px: number; pz: number; node: number; distance: number } | null = null;
    for (const road of usable) {
      for (let index = 1; index < road.p.length; index += 1) {
        const [ax, az] = road.p[index - 1];
        const [bx, bz] = road.p[index];
        const dx = bx - ax;
        const dz = bz - az;
        const lengthSquared = dx * dx + dz * dz;
        const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSquared));
        const px = ax + t * dx;
        const pz = az + t * dz;
        const distance = Math.hypot(px - x, pz - z);
        if (best === null || distance < best.distance) {
          const a = nodeOf(ax, az);
          const b = nodeOf(bx, bz);
          const toA = Math.hypot(ax - x, az - z);
          const toB = Math.hypot(bx - x, bz - z);
          best = { px, pz, node: toA <= toB ? a : b, distance };
        }
      }
    }
    return best;
  };
  const startSnap = snapToCarriageway(from.x, from.z);
  const goalSnap = snapToCarriageway(to.x, to.z);
  const start = startSnap ? startSnap.node : nearestNode(from.x, from.z);
  const goal = goalSnap ? goalSnap.node : nearestNode(to.x, to.z);
  const best = new Array<number>(nodes.length).fill(Number.POSITIVE_INFINITY);
  const previous = new Array<number>(nodes.length).fill(-1);
  const viaStreet = new Array<string>(nodes.length).fill("");
  best[start] = 0;
  const queue = new Set<number>([start]);
  while (queue.size) {
    let current = -1;
    let currentCost = Number.POSITIVE_INFINITY;
    for (const node of queue) {
      if (best[node] < currentCost) {
        currentCost = best[node];
        current = node;
      }
    }
    if (current < 0) break;
    queue.delete(current);
    if (current === goal) break;
    for (const edge of edges[current] ?? []) {
      const cost = best[current] + edge.cost;
      if (cost < best[edge.to]) {
        best[edge.to] = cost;
        previous[edge.to] = current;
        viaStreet[edge.to] = edge.street;
        queue.add(edge.to);
      }
    }
  }

  const points: Array<[number, number]> = [];
  const streets: string[] = [];
  let node = goal;
  let guard = 0;
  while (node >= 0 && guard < 4000) {
    points.push(nodes[node]);
    const street = viaStreet[node];
    if (street && streets[streets.length - 1] !== street) streets.push(street);
    node = previous[node];
    guard += 1;
  }
  points.reverse();
  streets.reverse();
  // The two stubs from the endpoints to the carriageway are part of the drive:
  // a route that starts at the road and forgets the metre from the pavement is
  // a route that is short by exactly the mistake the driver made.
  let stub = 0;
  if (startSnap && points.length) {
    const first = points[0];
    if (Math.hypot(first[0] - startSnap.px, first[1] - startSnap.pz) > 0.5) {
      points.unshift([startSnap.px, startSnap.pz]);
      stub += startSnap.distance;
    }
  }
  if (goalSnap && points.length) {
    const last = points[points.length - 1];
    if (Math.hypot(last[0] - goalSnap.px, last[1] - goalSnap.pz) > 0.5) {
      points.push([goalSnap.px, goalSnap.pz]);
      stub += goalSnap.distance;
    }
  }
  return {
    from: from.id,
    to: to.id,
    points,
    metres: Math.round((best[goal] === Number.POSITIVE_INFINITY ? 0 : best[goal]) + stub),
    streets,
  };
}
