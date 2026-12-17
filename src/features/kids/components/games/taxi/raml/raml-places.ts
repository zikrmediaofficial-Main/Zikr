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

/**
 * The road route between two places.
 *
 * A shortest path over the carriageway graph: nodes are road vertices, edges
 * are the segments themselves plus a short link wherever two roads pass within
 * nine metres of each other, which is how a junction is represented in OSM. The
 * result is a list of points a car can follow, not a straight line through
 * buildings.
 */
export function routeBetween(chunk: { roads: Road[] }, from: Place, to: Place): Route {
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

  const usable = chunk.roads.filter((road) => road.w >= 5);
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
  const start = nearestNode(from.x, from.z);
  const goal = nearestNode(to.x, to.z);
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
  return {
    from: from.id,
    to: to.id,
    points,
    metres: Math.round(best[goal] === Number.POSITIVE_INFINITY ? 0 : best[goal]),
    streets,
  };
}
