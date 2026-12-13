/**
 * The Alexandria street graph.
 *
 * The city is one drivable network, not ten strips: every district contributes
 * its own streets, and streets that meet share the same node. That is what lets
 * the taxi leave one district and keep driving into the next without a reset,
 * and it is what a fare's destination is measured against.
 *
 * Coordinates are metres: x runs east along the coast, z runs inland from the
 * waterline. Every street is two-way.
 *
 * The corniche is the one street whose shape is the city, so it is not a
 * straight row: it is a chain of straight segments that bends a few degrees at
 * each node, from الأنفوشي round the bay to المكس. The cross streets run into
 * the actual segment, so a junction is a junction on screen and in the data.
 */

/**
 * The city as the owner drives it: one corniche, west to east, with the sea
 * always on the same side, in the order he named. The inland quarters sit behind
 * the coast rather than on it, and سيدي جابر is inland because it is.
 */
export type DistrictId =
  | "anfushi"
  | "shatbi"
  | "campchezar"
  | "ibrahimiya"
  | "sporting"
  | "cleopatra"
  | "sanstefano"
  | "sidibishr"
  | "montazah"
  | "maamoura"
  | "karmouz"
  | "manshiya"
  | "raml"
  | "komeldikka"
  | "sidigaber";

/** The silhouette a district is known by, built once at its landmark. */
export type LandmarkKind =
  | "fort"
  | "casino"
  | "pavilion"
  | "tower"
  | "club"
  | "bridge"
  | "mosque"
  | "palace"
  | "beach"
  | "pillar"
  | "station"
  | "square"
  | "theatre"
  | "none";

export type StreetClass = "corniche" | "artery" | "street";

export type CityDistrict = {
  id: DistrictId;
  nameAr: string;
  nameEn: string;
  landmarkAr: string;
  landmarkEn: string;
  /** The rectangle the district owns, in metres. */
  box: { x0: number; x1: number; z0: number; z1: number };
  /** Metres between north-south streets. */
  colSpacing: number;
  /** Metres between east-west streets. */
  rowSpacing: number;
  /** What a player should be able to name the district by. */
  landmark: LandmarkKind;
};

export type CityNode = {
  id: number;
  x: number;
  z: number;
  district: DistrictId;
};

export type CityEdge = {
  id: number;
  a: number;
  b: number;
  district: DistrictId;
  street: StreetClass;
  /** Metres. */
  length: number;
  /** Degrees, 0 = east, 90 = north (towards the water). */
  heading: number;
};

export type CityGraph = {
  nodes: CityNode[];
  edges: CityEdge[];
  /** Edge ids leaving each node, in both directions. */
  adjacency: number[][];
  districts: CityDistrict[];
  /** Node ids per district, in build order. */
  districtNodes: Record<DistrictId, number[]>;
};

/**
 * The districts, in the order the owner drives them: the corniche from الأنفوشي
 * east to المعمورة with the sea on the same side the whole way, and the inland
 * quarters behind it. Each coastal district carries the landmark a player would
 * name it by, because a player who knows this city should be able to tell where
 * he is at every point of the ride.
 */
export const CITY_DISTRICTS: CityDistrict[] = [
  {
    id: "anfushi",
    nameAr: "بحري والأنفوشي",
    nameEn: "Bahari and Anfushi",
    landmarkAr: "قلعة قايتباي",
    landmarkEn: "Qaitbay Fort",
    box: { x0: 0, x1: 260, z0: 0, z1: 420 },
    colSpacing: 65,
    rowSpacing: 105,
    landmark: "fort",
  },
  {
    id: "shatbi",
    nameAr: "الشاطبي",
    nameEn: "Shatbi",
    landmarkAr: "كازينو الشاطبي",
    landmarkEn: "Shatbi Casino",
    box: { x0: 260, x1: 520, z0: 0, z1: 380 },
    colSpacing: 65,
    rowSpacing: 95,
    landmark: "casino",
  },
  {
    id: "campchezar",
    nameAr: "كامب شيزار",
    nameEn: "Camp Chezar",
    landmarkAr: "محطة كامب شيزار",
    landmarkEn: "Camp Chezar",
    box: { x0: 520, x1: 780, z0: 0, z1: 380 },
    colSpacing: 65,
    rowSpacing: 95,
    landmark: "pavilion",
  },
  {
    id: "ibrahimiya",
    nameAr: "الإبراهيمية",
    nameEn: "Ibrahimiya",
    landmarkAr: "حدائق الإبراهيمية",
    landmarkEn: "Ibrahimiya Gardens",
    box: { x0: 780, x1: 1040, z0: 0, z1: 380 },
    colSpacing: 65,
    rowSpacing: 95,
    landmark: "tower",
  },
  {
    id: "sporting",
    nameAr: "سبورتنج",
    nameEn: "Sporting",
    landmarkAr: "سبورتنج",
    landmarkEn: "Sporting Club",
    box: { x0: 1040, x1: 1300, z0: 0, z1: 380 },
    colSpacing: 65,
    rowSpacing: 95,
    landmark: "club",
  },
  {
    id: "cleopatra",
    nameAr: "كليوباترا",
    nameEn: "Cleopatra",
    landmarkAr: "فنار كليوباترا",
    landmarkEn: "Cleopatra Lighthouse",
    box: { x0: 1300, x1: 1560, z0: 0, z1: 380 },
    colSpacing: 65,
    rowSpacing: 95,
    landmark: "tower",
  },
  {
    id: "sanstefano",
    nameAr: "سان ستيفانو",
    nameEn: "San Stefano",
    landmarkAr: "كوبري ستانلي",
    landmarkEn: "Stanley Bridge",
    box: { x0: 1560, x1: 1820, z0: 0, z1: 420 },
    colSpacing: 65,
    rowSpacing: 105,
    landmark: "bridge",
  },
  {
    id: "sidibishr",
    nameAr: "سيدي بشر",
    nameEn: "Sidi Bishr",
    landmarkAr: "جامع سيدي بشر",
    landmarkEn: "Sidi Bishr Mosque",
    box: { x0: 1820, x1: 2080, z0: 0, z1: 420 },
    colSpacing: 65,
    rowSpacing: 105,
    landmark: "mosque",
  },
  {
    id: "montazah",
    nameAr: "المنتزه",
    nameEn: "Montazah",
    landmarkAr: "قصر المنتزه",
    landmarkEn: "Montazah Palace",
    box: { x0: 2080, x1: 2340, z0: 0, z1: 520 },
    colSpacing: 65,
    rowSpacing: 130,
    landmark: "palace",
  },
  {
    id: "maamoura",
    nameAr: "المعمورة",
    nameEn: "Maamoura",
    landmarkAr: "شاطئ المعمورة",
    landmarkEn: "Maamoura Beach",
    box: { x0: 2340, x1: 2600, z0: 0, z1: 420 },
    colSpacing: 65,
    rowSpacing: 105,
    landmark: "beach",
  },
  {
    id: "karmouz",
    nameAr: "كرموز",
    nameEn: "Karmouz",
    landmarkAr: "عمود السواري",
    landmarkEn: "Pompey's Pillar",
    box: { x0: 0, x1: 260, z0: 420, z1: 820 },
    colSpacing: 65,
    rowSpacing: 100,
    landmark: "pillar",
  },
  {
    id: "manshiya",
    nameAr: "المنشية والعطارين",
    nameEn: "Manshiya and Attarin",
    landmarkAr: "محطة مصر",
    landmarkEn: "Masr Station",
    box: { x0: 260, x1: 780, z0: 380, z1: 760 },
    colSpacing: 65,
    rowSpacing: 95,
    landmark: "station",
  },
  {
    id: "raml",
    nameAr: "الرمل",
    nameEn: "Raml",
    landmarkAr: "ميدان سعد زغلول",
    landmarkEn: "Saad Zaghloul Square",
    box: { x0: 780, x1: 1300, z0: 380, z1: 760 },
    colSpacing: 65,
    rowSpacing: 95,
    landmark: "square",
  },
  {
    id: "komeldikka",
    nameAr: "كوم الدكة",
    nameEn: "Kom El-Dikka",
    landmarkAr: "المسرح الروماني",
    landmarkEn: "Roman Theatre",
    box: { x0: 1300, x1: 1560, z0: 380, z1: 700 },
    colSpacing: 65,
    rowSpacing: 80,
    landmark: "theatre",
  },
  {
    id: "sidigaber",
    nameAr: "سيدي جابر",
    nameEn: "Sidi Gaber",
    landmarkAr: "محطة سيدي جابر",
    landmarkEn: "Sidi Gaber Station",
    box: { x0: 1560, x1: 2080, z0: 420, z1: 820 },
    colSpacing: 80,
    rowSpacing: 100,
    landmark: "station",
  },
];

/**
 * The corniche, west to east, as a chain of straight segments. Each node bends
 * the road a couple of degrees, and the bend is in the road, not in the camera.
 */
export const COAST_NODES: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [200, -41],
  [400, -79],
  [600, -113],
  [800, -140],
  [1000, -159],
  [1200, -169],
  [1400, -169],
  [1600, -159],
  [1800, -140],
  [2000, -113],
  [2200, -79],
  [2400, -41],
  [2600, 0],
];
/** Where the waterline stands at this x. */
export function coastZ(x: number): number {
  const pts = COAST_NODES;
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i += 1) {
    const [x0, z0] = pts[i - 1];
    const [x1, z1] = pts[i];
    if (x <= x1) return z0 + ((z1 - z0) * (x - x0)) / (x1 - x0);
  }
  return pts[pts.length - 1][1];
}

type Segment = { x0: number; x1: number; z0: number; z1: number; district: DistrictId; street: StreetClass };

const round = (v: number): number => Math.round(v * 10) / 10;

/** Evenly spaced lines across [a, b], both ends included, snapped to 10 cm. */
function lines(a: number, b: number, spacing: number): number[] {
  const span = b - a;
  const count = Math.max(1, Math.round(span / spacing));
  const out: number[] = [];
  for (let i = 0; i <= count; i += 1) out.push(round(a + (span * i) / count));
  return out;
}

/** The coast itself: one segment per pair of coast nodes, two-way throughout. */
function coastSegments(districts: CityDistrict[]): Segment[] {
  const out: Segment[] = [];
  for (let i = 1; i < COAST_NODES.length; i += 1) {
    const [xa, za] = COAST_NODES[i - 1];
    const [xb, zb] = COAST_NODES[i];
    const district = districts.find((d) => xb > d.box.x0 && xa < d.box.x1 && d.box.z0 === 0)?.id ?? districts[0].id;
    out.push({ x0: xa, x1: xb, z0: za, z1: zb, district, street: "corniche" });
  }
  return out;
}

function districtSegments(d: CityDistrict): Segment[] {
  const { x0, x1, z0, z1 } = d.box;
  const coastal = z0 === 0;
  const cols = lines(x0, x1, d.colSpacing);
  const rows = lines(z0, z1, d.rowSpacing).filter((z) => !(coastal && z === 0));
  const out: Segment[] = [];
  if (coastal) {
    // One road parallel to the coast, 60 m inland: the promenade street behind
    // the corniche. Without it the strip between the road and the built edge is
    // a comb of cross streets instead of a city block.
    for (let i = 1; i < COAST_NODES.length; i += 1) {
      const [xa, za] = COAST_NODES[i - 1];
      const [xb, zb] = COAST_NODES[i];
      if (xb <= x0 || xa >= x1) continue;
      const cx0 = Math.max(xa, x0);
      const cx1 = Math.min(xb, x1);
      const t0 = (cx0 - xa) / (xb - xa);
      const t1 = (cx1 - xa) / (xb - xa);
      out.push({
        x0: cx0,
        x1: cx1,
        z0: round(za + (zb - za) * t0 + 60),
        z1: round(za + (zb - za) * t1 + 60),
        district: d.id,
        street: "street",
      });
    }
  }
  for (const x of cols) {
    // A coastal district's north-south streets start on the coast road where
    // the coast actually is at that x, not on a straight edge.
    const top = coastal ? round(coastZ(x)) : z0;
    const stops = [top, ...rows.filter((z) => z > top)];
    for (let r = 0; r < stops.length - 1; r += 1) {
      out.push({ x0: x, x1: x, z0: stops[r], z1: stops[r + 1], district: d.id, street: "street" });
    }
  }
  for (const z of rows) {
    for (let c = 0; c < cols.length - 1; c += 1) {
      const cls: StreetClass = z === z0 + d.rowSpacing ? "artery" : "street";
      out.push({ x0: cols[c], x1: cols[c + 1], z0: z, z1: z, district: d.id, street: cls });
    }
  }
  return out;
}

/**
 * Where two straight segments cross, if they do. The tolerance is half a metre
 * of real ground, because a cross street that ends on the slanted coast road
 * can miss it by a centimetre once coordinates are snapped to 10 cm.
 */
function crossPoint(a: Segment, b: Segment): { x: number; z: number } | null {
  const d = (a.x1 - a.x0) * (b.z1 - b.z0) - (a.z1 - a.z0) * (b.x1 - b.x0);
  if (Math.abs(d) < 1e-9) return null;
  const lenA = Math.hypot(a.x1 - a.x0, a.z1 - a.z0) || 1;
  const lenB = Math.hypot(b.x1 - b.x0, b.z1 - b.z0) || 1;
  const tolA = 0.6 / lenA;
  const tolB = 0.6 / lenB;
  const t = ((b.x0 - a.x0) * (b.z1 - b.z0) - (b.z0 - a.z0) * (b.x1 - b.x0)) / d;
  const u = ((b.x0 - a.x0) * (a.z1 - a.z0) - (b.z0 - a.z0) * (a.x1 - a.x0)) / d;
  if (t < -tolA || t > 1 + tolA || u < -tolB || u > 1 + tolB) return null;
  const tc = Math.min(1, Math.max(0, t));
  // Read the point off this segment, so both streets snap to the same node.
  return { x: a.x0 + tc * (a.x1 - a.x0), z: a.z0 + tc * (a.z1 - a.z0) };
}

/** How far along a segment a point sits, 0 at the start and 1 at the end. */
function paramOf(s: Segment, x: number, z: number): number {
  const dx = s.x1 - s.x0;
  const dz = s.z1 - s.z0;
  const len2 = dx * dx + dz * dz;
  if (len2 < 1e-9) return 0;
  return ((x - s.x0) * dx + (z - s.z0) * dz) / len2;
}

/** True when two segments lie on the same straight line. */
function collinear(a: Segment, b: Segment): boolean {
  const d = (a.x1 - a.x0) * (b.z1 - b.z0) - (a.z1 - a.z0) * (b.x1 - b.x0);
  if (Math.abs(d) > 1e-6) return false;
  return Math.abs((b.x0 - a.x0) * (a.z1 - a.z0) - (b.z0 - a.z0) * (a.x1 - a.x0)) < 1e-6;
}

/**
 * Split every street at its crossings and merge coincident points. Two streets
 * that touch on a district border, or a cross street that runs into a slanted
 * stretch of the corniche, end up sharing one node.
 */
export function buildCityGraph(districts: CityDistrict[] = CITY_DISTRICTS): CityGraph {
  const segments = [...coastSegments(districts), ...districts.flatMap(districtSegments)];

  const nodeKey = new Map<string, number>();
  const nodes: CityNode[] = [];
  const key = (x: number, z: number): string => `${round(x)}|${round(z)}`;

  const nodeAt = (x: number, z: number, district: DistrictId): number => {
    const k = key(x, z);
    const found = nodeKey.get(k);
    if (found !== undefined) return found;
    const id = nodes.length;
    nodes.push({ id, x: round(x), z: round(z), district });
    nodeKey.set(k, id);
    return id;
  };

  const districtOf = (x: number, z: number, fallback: DistrictId): DistrictId => {
    for (const d of districts) {
      const b = d.box;
      if (x >= b.x0 - 0.05 && x <= b.x1 + 0.05 && z >= b.z0 - 0.05 && z <= b.z1 + 0.05) return d.id;
    }
    // The coast road runs seaward of every box; it belongs to the district it
    // is passing, which is the one that gave it to us.
    return fallback;
  };

  const edges: CityEdge[] = [];
  const seen = new Set<string>();

  for (const s of segments) {
    const stops: number[] = [0, 1];
    for (const o of segments) {
      if (o === s) continue;
      if (collinear(s, o)) {
        for (const [px, pz] of [
          [o.x0, o.z0],
          [o.x1, o.z1],
        ]) {
          const t = paramOf(s, px, pz);
          if (t > 1e-6 && t < 1 - 1e-6) stops.push(t);
        }
        continue;
      }
      const hit = crossPoint(s, o);
      if (!hit) continue;
      const t = paramOf(s, hit.x, hit.z);
      if (t > 1e-6 && t < 1 - 1e-6) stops.push(t);
    }
    const sorted = Array.from(new Set(stops.map((t) => Math.round(t * 1e5) / 1e5))).sort((p, q) => p - q);
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const t0 = sorted[i];
      const t1 = sorted[i + 1];
      const x = s.x0 + (s.x1 - s.x0) * t0;
      const z = s.z0 + (s.z1 - s.z0) * t0;
      const x2 = s.x0 + (s.x1 - s.x0) * t1;
      const z2 = s.z0 + (s.z1 - s.z0) * t1;
      const a = nodeAt(x, z, districtOf(x, z, s.district));
      const b = nodeAt(x2, z2, districtOf(x2, z2, s.district));
      if (a === b) continue;
      const pair = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (seen.has(pair)) continue;
      seen.add(pair);
      const length = Math.hypot(x2 - x, z2 - z);
      edges.push({
        id: edges.length,
        a,
        b,
        district: s.district,
        street: s.street,
        length,
        heading: (Math.atan2(z2 - z, x2 - x) * 180) / Math.PI,
      });
    }
  }

  const adjacency: number[][] = nodes.map(() => []);
  for (const e of edges) {
    adjacency[e.a].push(e.id);
    adjacency[e.b].push(e.id);
  }

  const districtNodes = Object.fromEntries(districts.map((d) => [d.id, [] as number[]])) as Record<DistrictId, number[]>;
  for (const n of nodes) districtNodes[n.district].push(n.id);

  return { nodes, edges, adjacency, districts, districtNodes };
}

/** The other end of an edge from where the taxi is standing. */
export function farEnd(edge: CityEdge, from: number): number {
  return edge.a === from ? edge.b : edge.a;
}

export function nodeOf(graph: CityGraph, id: number): CityNode {
  return graph.nodes[id];
}

export type Route = { nodes: number[]; edges: number[]; metres: number };

/**
 * Shortest driving route between two nodes. Every street is two-way, so the
 * search runs along both directions of every edge it meets.
 */
export function routeBetween(graph: CityGraph, from: number, to: number): Route | null {
  if (from === to) return { nodes: [from], edges: [], metres: 0 };
  const dist = new Float64Array(graph.nodes.length).fill(Number.POSITIVE_INFINITY);
  const prevNode = new Int32Array(graph.nodes.length).fill(-1);
  const prevEdge = new Int32Array(graph.nodes.length).fill(-1);
  const done = new Uint8Array(graph.nodes.length);
  dist[from] = 0;
  // Small graph: a linear scan is faster than a heap and much easier to trust.
  for (;;) {
    let best = -1;
    let bestD = Number.POSITIVE_INFINITY;
    for (let i = 0; i < dist.length; i += 1) {
      if (!done[i] && dist[i] < bestD) {
        bestD = dist[i];
        best = i;
      }
    }
    if (best === -1 || best === to) break;
    done[best] = 1;
    for (const edgeId of graph.adjacency[best]) {
      const e = graph.edges[edgeId];
      const next = farEnd(e, best);
      if (done[next]) continue;
      const cand = bestD + e.length;
      if (cand < dist[next]) {
        dist[next] = cand;
        prevNode[next] = best;
        prevEdge[next] = edgeId;
      }
    }
  }
  if (!Number.isFinite(dist[to])) return null;
  const nodes: number[] = [to];
  const edges: number[] = [];
  let cur = to;
  while (cur !== from) {
    const e = prevEdge[cur];
    if (e < 0) return null;
    edges.push(e);
    cur = prevNode[cur];
    nodes.push(cur);
  }
  nodes.reverse();
  edges.reverse();
  return { nodes, edges, metres: dist[to] };
}

/** Districts the network can reach from this one within a driving distance. */
export function districtsWithin(graph: CityGraph, from: DistrictId, maxMetres: number): DistrictId[] {
  const startNode = graph.districtNodes[from][0];
  const best = new Map<DistrictId, number>();
  const dist = new Float64Array(graph.nodes.length).fill(Number.POSITIVE_INFINITY);
  const done = new Uint8Array(graph.nodes.length);
  dist[startNode] = 0;
  for (;;) {
    let bestNode = -1;
    let bestD = Number.POSITIVE_INFINITY;
    for (let i = 0; i < dist.length; i += 1) {
      if (!done[i] && dist[i] < bestD) {
        bestD = dist[i];
        bestNode = i;
      }
    }
    if (bestNode === -1 || bestD > maxMetres) break;
    done[bestNode] = 1;
    const district = graph.nodes[bestNode].district;
    if (!best.has(district) || (best.get(district) ?? 0) > bestD) best.set(district, bestD);
    for (const edgeId of graph.adjacency[bestNode]) {
      const e = graph.edges[edgeId];
      const next = farEnd(e, bestNode);
      const cand = bestD + e.length;
      if (cand < dist[next]) dist[next] = cand;
    }
  }
  return Array.from(best.keys());
}

/** The nearest node to a point, for snapping a spawned car or a passenger. */
export function nearestNode(graph: CityGraph, x: number, z: number): { node: number; metres: number } {
  let best = 0;
  let bestD = Number.POSITIVE_INFINITY;
  for (const n of graph.nodes) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < bestD) {
      bestD = d;
      best = n.id;
    }
  }
  return { node: best, metres: bestD };
}

/**
 * Which district a point stands in. The coast road runs a little seaward of
 * every box, so a point just off the coast still belongs to the district it is
 * passing.
 */
export function districtAt(graph: CityGraph, x: number, z: number): DistrictId | null {
  let best: DistrictId | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const d of graph.districts) {
    const b = d.box;
    const dx = x < b.x0 ? b.x0 - x : x > b.x1 ? x - b.x1 : 0;
    const dz = z < b.z0 ? b.z0 - z : z > b.z1 ? z - b.z1 : 0;
    const metres = Math.hypot(dx, dz);
    // A coastal district owns the promenade and the road out to the waterline,
    // which sits well seaward of its built edge.
    const tolerance = b.z0 === 0 ? 220 : 60;
    if (metres <= tolerance && metres < bestD) {
      bestD = metres;
      best = d.id;
    }
  }
  return best;
}

/**
 * A place to stand on the kerb: a point part-way along a street, offset to one
 * side so the passenger is not in the traffic.
 */
export function kerbSpot(
  graph: CityGraph,
  edgeId: number,
  along: number,
  side: -1 | 1,
  offset = 4.6,
): { x: number; z: number; heading: number } {
  const e = graph.edges[edgeId];
  const a = graph.nodes[e.a];
  const b = graph.nodes[e.b];
  const t = Math.min(1, Math.max(0, along));
  const x = a.x + (b.x - a.x) * t;
  const z = a.z + (b.z - a.z) * t;
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const nx = -(b.z - a.z) / len;
  const nz = (b.x - a.x) / len;
  let px = round(x + nx * offset * side);
  let pz = round(z + nz * offset * side);
  if (districtAt(graph, px, pz) === null) {
    // The kerb on that side is off the city; stand on the other one.
    const flipX = round(x - nx * offset * side);
    const flipZ = round(z - nz * offset * side);
    if (districtAt(graph, flipX, flipZ) !== null) {
      px = flipX;
      pz = flipZ;
    }
  }
  return { x: px, z: pz, heading: e.heading };
}

/** Every node of the network is reachable from every other one. */
export function isFullyConnected(graph: CityGraph): boolean {
  const seen = new Uint8Array(graph.nodes.length);
  const stack = [0];
  seen[0] = 1;
  let count = 1;
  while (stack.length) {
    const cur = stack.pop() as number;
    for (const edgeId of graph.adjacency[cur]) {
      const next = farEnd(graph.edges[edgeId], cur);
      if (!seen[next]) {
        seen[next] = 1;
        count += 1;
        stack.push(next);
      }
    }
  }
  return count === graph.nodes.length;
}
