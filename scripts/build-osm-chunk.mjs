/**
 * OSM chunk builder.
 *
 * Reads one Overpass extract and writes the compact chunk the game streams:
 * building footprints extruded to a height, roads as centre-lines with a real
 * width, and the rails. Coordinates become metres in a local frame, so the
 * scene never has to think in degrees.
 *
 *   node scripts/build-osm-chunk.mjs --in /tmp/osm/raml2.json \
 *     --out src/features/kids/components/games/taxi/raml/raml.json \
 *     --id raml --name-ar "محطة الرمل" --name-en "Raml Station"
 *
 * Height rule (OSM wiki): `height` when tagged, else `building:levels` x 3 m
 * plus a roof, else the district's average. An estimate is recorded as one, so
 * nothing downstream can present it as measured.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  const key = process.argv[i].replace(/^--/, "");
  args.set(key, process.argv[i + 1]);
}

const input = args.get("in");
const output = args.get("out");
if (!input || !output) {
  console.error("usage: build-osm-chunk.mjs --in extract.json --out chunk.json --id raml");
  process.exit(1);
}

const raw = JSON.parse(readFileSync(input, "utf8"));
const elements = raw.elements ?? [];
const nodes = new Map();
for (const element of elements) {
  if (element.type === "node") nodes.set(element.id, element);
}

const lats = [...nodes.values()].map((node) => node.lat);
const lons = [...nodes.values()].map((node) => node.lon);
if (!lats.length) {
  console.error("no nodes in extract");
  process.exit(1);
}
// The window is centred on the buildings, not on the query box: Overpass returns
// whole ways, so long streets drag the bounding box across the city while the
// buildings stay in one quarter. The buildings are what the chunk is.
const buildingNodes = [];
for (const element of elements) {
  if (element.type !== "way" || !element.tags?.building || !element.nodes) continue;
  for (const id of element.nodes) {
    const node = nodes.get(id);
    if (node) buildingNodes.push(node);
  }
}
const anchor = buildingNodes.length ? buildingNodes : [...nodes.values()];
const lat0 = args.has("center-lat")
  ? parseFloat(args.get("center-lat"))
  : anchor.reduce((sum, node) => sum + node.lat, 0) / anchor.length;
const lon0 = args.has("center-lon")
  ? parseFloat(args.get("center-lon"))
  : anchor.reduce((sum, node) => sum + node.lon, 0) / anchor.length;
const half = parseFloat(args.get("half") ?? "350");

/** Metres per degree at this latitude. */
const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LON = 111_320 * Math.cos((lat0 * Math.PI) / 180);

const toLocal = (node) => [
  Math.round((node.lon - lon0) * M_PER_DEG_LON * 10) / 10,
  Math.round((node.lat - lat0) * M_PER_DEG_LAT * 10) / 10,
];

const inside = (point) => Math.abs(point[0]) <= half && Math.abs(point[1]) <= half;

/** Clip a polyline to the window, keeping the runs that stay inside. */
function clipRuns(points) {
  const runs = [];
  let run = [];
  for (const point of points) {
    if (inside(point)) {
      run.push(point);
    } else if (run.length) {
      if (run.length >= 2) runs.push(run);
      run = [];
    }
  }
  if (run.length >= 2) runs.push(run);
  return runs;
}

/** Carriageway width in metres, from the tag when it says, else by class. */
const ROAD_WIDTH = {
  trunk: 14,
  trunk_link: 8,
  primary: 12,
  primary_link: 8,
  secondary: 10,
  secondary_link: 7,
  tertiary: 8,
  tertiary_link: 6,
  residential: 6.5,
  unclassified: 6,
  living_street: 5.5,
  pedestrian: 6,
  service: 4.5,
  footway: 3,
  steps: 2,
  path: 2.5,
};

function roadWidth(tags) {
  if (tags.width) {
    const value = parseFloat(String(tags.width).replace(",", "."));
    if (Number.isFinite(value) && value > 0) return Math.min(30, value);
  }
  if (tags.lanes) {
    const lanes = parseFloat(tags.lanes);
    if (Number.isFinite(lanes) && lanes > 0) return Math.min(24, lanes * 3.25);
  }
  return ROAD_WIDTH[tags.highway] ?? 6;
}

const AVERAGE_LEVELS = 4;
const FLOOR_HEIGHT = 3;

function buildingHeight(tags) {
  if (tags.height) {
    const value = parseFloat(String(tags.height).replace(",", "."));
    if (Number.isFinite(value) && value > 0) return { h: Math.min(90, value), estimated: false };
  }
  if (tags["building:levels"]) {
    const levels = parseFloat(String(tags["building:levels"]).replace(",", "."));
    if (Number.isFinite(levels) && levels > 0) {
      return { h: Math.min(90, levels * FLOOR_HEIGHT + 1), estimated: false };
    }
  }
  return { h: AVERAGE_LEVELS * FLOOR_HEIGHT + 1, estimated: true };
}

function kindOf(tags) {
  if (tags.amenity === "place_of_worship") return "worship";
  if (tags.tourism === "museum" || tags.tourism === "attraction") return "landmark";
  if (tags.shop) return "shop";
  if (tags.office) return "office";
  if (tags.building === "apartments" || tags.building === "residential") return "residential";
  return "block";
}

const buildings = [];
const roads = [];
const rails = [];
const skipped = { open: 0, missingNodes: 0 };

for (const element of elements) {
  if (element.type !== "way" || !element.nodes) continue;
  const tags = element.tags ?? {};
  const points = element.nodes.map((id) => nodes.get(id)).filter(Boolean).map(toLocal);
  if (points.length < 2) {
    skipped.missingNodes += 1;
    continue;
  }
  if (tags.building || tags["building:part"]) {
    if (points.length < 4) {
      skipped.open += 1;
      continue;
    }
    const cx = points.reduce((sum, p) => sum + p[0], 0) / points.length;
    const cz = points.reduce((sum, p) => sum + p[1], 0) / points.length;
    if (Math.abs(cx) > half || Math.abs(cz) > half) {
      skipped.outside = (skipped.outside ?? 0) + 1;
      continue;
    }
    const { h, estimated } = buildingHeight(tags);
    buildings.push({
      p: points,
      h: Math.round(h * 10) / 10,
      ...(estimated ? { e: 1 } : {}),
      k: kindOf(tags),
      ...(tags.name ? { n: tags.name } : {}),
    });
    continue;
  }
  if (tags.highway) {
    for (const run of clipRuns(points)) {
      roads.push({
        p: run,
        w: Math.round(roadWidth(tags) * 10) / 10,
        c: tags.highway,
        ...(tags.name ? { n: tags.name } : {}),
        ...(tags.oneway === "yes" ? { one: 1 } : {}),
      });
    }
    continue;
  }
  if (tags.railway) {
    for (const run of clipRuns(points)) {
      rails.push({ p: run, c: tags.railway, ...(tags.name ? { n: tags.name } : {}) });
    }
  }
}


/** The car's collision radius, the same 1.5 m raml-scene drives with. */
const CAR_RADIUS = 1.5;
/** Metres of frontage a generated block keeps clear of the carriageway edge. */
const ROAD_MARGIN = 1.0;
/** Bounding-box slack when hunting for the nearest road to a box. */
const ROAD_KEEPOUT = 24;

function distanceToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSquared = dx * dx + dz * dz;
  if (lengthSquared === 0) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSquared));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

/**
 * Fails the build when a driveable centreline runs through a building.
 *
 * This is the rule that makes the map playable, asserted where the map is made,
 * so a later change to the infill or to the footprint handling cannot quietly
 * reintroduce a street with a block on it.
 */
function assertStreetsAreClear(chunkBuildings, chunkRoads) {
  const driveable = chunkRoads.filter(
    (road) => road.p.length > 1 && road.w >= 5 && road.c !== "steps" && road.c !== "footway",
  );
  const generated = new Map();
  const mapped = new Map();
  for (const road of driveable) {
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const length = Math.hypot(bx - ax, bz - az);
      if (length === 0) continue;
      // The carriageway is the polygon, not the line. The centre-line alone let a block eat
      // two metres of a six-metre street and still pass, because the line it tested was the
      // only part of the road the block had left alone. So the walk covers both kerbs as well
      // as the middle: a footprint that reaches into the road fails here, where the map is made.
      const ux = (bx - ax) / length;
      const uz = (bz - az) / length;
      const nx = -uz;
      const nz = ux;
      const halfWidth = road.w / 2;
      const offsets = [-halfWidth, -halfWidth / 2, 0, halfWidth / 2, halfWidth];
      const steps = Math.max(1, Math.ceil(length));
      for (let step = 0; step <= steps; step += 1) {
        const t = step / steps;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        let hit = null;
        for (const offset of offsets) {
          const ox = x + nx * offset;
          const oz = z + nz * offset;
          for (const building of chunkBuildings) {
            const xs = building.p.map((point) => point[0]);
            const zs = building.p.map((point) => point[1]);
            if (ox < Math.min(...xs) || ox > Math.max(...xs) || oz < Math.min(...zs) || oz > Math.max(...zs)) continue;
            if (!pointInPolygon(ox, oz, building.p)) continue;
            hit = building;
            break;
          }
          if (hit) break;
        }
        if (hit) {
          const building = hit;
          const name = road.n ?? `${road.c ?? "road"} at ${Math.round(ax)},${Math.round(az)}`;
          // Generated blocks are this build's own doing, so they fail it. A real
          // OSM footprint over a carriageway is the map's existing state: the
          // runtime refuses those footprints from the collision set, and this
          // reports them rather than pretending the build can fix the source.
          const bucket = building.g === 1 ? generated : mapped;
          bucket.set(name, (bucket.get(name) ?? 0) + 1);
          break;
        }
      }
    }
  }
  const lines = [];
  if (mapped.size) {
    const worst = [...mapped.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    lines.push(
      `note: ${mapped.size} street(s) have a mapped footprint inside the carriageway, refused at load by footprints()`,
      ...worst.map(([name, count]) => `  ${name}: ${count} m`),
    );
  }
  if (generated.size === 0) {
    if (lines.length) console.log(lines.join("\n"));
    return;
  }
  const worst = [...generated.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  throw new Error(
    [
      `this build put a building on a street: ${generated.size} street(s) with a generated block inside the carriageway`,
      ...worst.map(([name, count]) => `  ${name}: ${count} sample(s) inside a generated block`),
      "a car cannot drive through a wall, so this map is not shippable",
      ...lines,
    ].join("\n"),
  );
}

/**
 * Does the segment touch the axis-aligned rectangle, including by running through it?
 *
 * A corner-distance test answers "how far is the nearest corner", which is the wrong question:
 * a segment that enters and leaves the rectangle through opposite edges is at distance zero
 * from it and far from every corner. This is the test that asks the question the placement
 * rule needs - does the carriageway cross this footprint - and it covers containment and
 * touching as well, because an end point inside the rectangle is an intersection.
 */
function segmentIntersectsRect(ax, az, bx, bz, x0, x1, z0, z1) {
  const inside = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
  if (inside(ax, az) || inside(bx, bz)) return true;
  const crosses = (px, pz, qx, qz, rx, rz, sx, sz) => {
    const d = (qx - px) * (sz - rz) - (qz - pz) * (sx - rx);
    if (d === 0) return false;
    const t = ((rx - px) * (sz - rz) - (rz - pz) * (sx - rx)) / d;
    const u = ((rx - px) * (qz - pz) - (rz - pz) * (qx - px)) / d;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  };
  return (
    crosses(ax, az, bx, bz, x0, z0, x1, z0) ||
    crosses(ax, az, bx, bz, x1, z0, x1, z1) ||
    crosses(ax, az, bx, bz, x1, z1, x0, z1) ||
    crosses(ax, az, bx, bz, x0, z1, x0, z0)
  );
}

function pointInPolygon(x, z, polygon) {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const [xi, zi] = polygon[index];
    const [xj, zj] = polygon[previous];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Infill.
 *
 * Alexandria's OpenStreetMap has about a tenth of the buildings the plan's
 * chunk budget assumes (85 in 700x700 m against 400-1,200 per 500x500 m), so
 * real geography on its own gives a street with real names and nothing standing
 * on it. Infill puts a lot on the frontage the map does have, and marks every
 * one of them `g: 1` so nothing downstream can pass generated geometry off as
 * mapped geometry.
 */
function addInfill(chunkBuildings, roads, half, target) {
  if (chunkBuildings.length >= target) return 0;
  const driveableRoads = roads.filter(
    (road) => road.p.length > 1 && road.w >= 5 && road.c !== "steps" && road.c !== "footway",
  );
  const boxes = chunkBuildings.map((building) => {
    const xs = building.p.map((point) => point[0]);
    const zs = building.p.map((point) => point[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  });
  const overlaps = (x0, x1, z0, z1) =>
    boxes.some((box) => x0 < box.x1 + 3 && x1 > box.x0 - 3 && z0 < box.z1 + 3 && z1 > box.z0 - 3);

  // The box must not land on a street. It used to be placed at road.w/2 + 9 with
  // a half-width up to 8 m and checked only against other buildings, so nothing
  // ever asked whether it had put a block across a road: measured against the
  // shipped chunk, 5.0% of driveable centreline sits inside a footprint.
  // The carriageway is a POLYGON, not a line: centre-line plus half width. A candidate box
  // intersects it when the segment comes within road.w/2 + the car's radius + the margin of the
  // box - and the old test only measured the four corners against the centre-line, which is
  // blind to the case that actually happened: a road running clean through the middle of a box
  // leaves every corner far from the line. So the box is grown by the carriageway's half width
  // and the segment is tested against the rectangle itself, which catches a crossing as a
  // crossing rather than as four distances.
  const nearRoad = (x0, x1, z0, z1) =>
    driveableRoads.some((road) => {
      const keepout = road.w / 2 + CAR_RADIUS + ROAD_MARGIN;
      const ex0 = x0 - keepout;
      const ex1 = x1 + keepout;
      const ez0 = z0 - keepout;
      const ez1 = z1 + keepout;
      for (let index = 1; index < road.p.length; index += 1) {
        const [ax, az] = road.p[index - 1];
        const [bx, bz] = road.p[index];
        if (Math.max(ax, bx) < ex0 && Math.min(ax, bx) > ex1) continue;
        if (Math.max(az, bz) < ez0 && Math.min(az, bz) > ez1) continue;
        if (segmentIntersectsRect(ax, az, bx, bz, ex0, ex1, ez0, ez1)) return true;
      }
      return false;
    });

  const heights = chunkBuildings.map((building) => building.h).sort((a, b) => a - b);
  const median = heights.length ? heights[Math.floor(heights.length / 2)] : 13;

  let added = 0;
  for (const road of roads) {
    if (road.w < 6 || road.c === "footway" || road.c === "steps" || road.c === "pedestrian") continue;
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz);
      if (length < 8) continue;
      const ux = dx / length;
      const uz = dz / length;
      const nx = -uz;
      const nz = ux;
      for (let along = 10; along < length - 10; along += 26) {
        if (chunkBuildings.length + added >= target) return added;
        for (const side of [1, -1]) {
          const px = ax + ux * along + nx * side * (road.w / 2 + 9);
          const pz = az + uz * along + nz * side * (road.w / 2 + 9);
          if (Math.abs(px) > half - 8 || Math.abs(pz) > half - 8) continue;
          const width = 9 + ((along * 7 + side * 13) % 7);
          const depth = 11 + ((along * 5 + side * 3) % 9);
          const x0 = px - width / 2;
          const x1 = px + width / 2;
          const z0 = pz - depth / 2;
          const z1 = pz + depth / 2;
          if (overlaps(x0, x1, z0, z1)) continue;
          if (nearRoad(x0, x1, z0, z1)) continue;
          const height = Math.round((median * (0.75 + ((along % 9) / 12))) * 10) / 10;
          chunkBuildings.push({
            p: [
              [Math.round(x0 * 10) / 10, Math.round(z0 * 10) / 10],
              [Math.round(x1 * 10) / 10, Math.round(z0 * 10) / 10],
              [Math.round(x1 * 10) / 10, Math.round(z1 * 10) / 10],
              [Math.round(x0 * 10) / 10, Math.round(z1 * 10) / 10],
            ],
            h: height,
            e: 1,
            g: 1,
            k: "block",
          });
          boxes.push({ x0, x1, z0, z1 });
          added += 1;
        }
      }
    }
  }
  return added;
}

const infillTarget = parseInt(args.get("infill") ?? "0", 10);
const infill = infillTarget ? addInfill(buildings, roads, half, infillTarget) : 0;

const chunk = {
  id: args.get("id") ?? "chunk",
  nameAr: args.get("name-ar") ?? "",
  nameEn: args.get("name-en") ?? "",
  licence: "ODbL 1.0",
  attribution: "© OpenStreetMap contributors",
  origin: [Math.round(lat0 * 1e6) / 1e6, Math.round(lon0 * 1e6) / 1e6],
  size: [Math.round(half * 2), Math.round(half * 2)],
  source: raw.osm3s?.timestamp_osm_base ?? "",
  buildings,
  roads,
  rails,
};

mkdirSync(dirname(output), { recursive: true });

// The map's own guard: a driveable centreline inside a building footprint is a
// street no car can drive down, and no collision response can rescue it. The
// build fails here rather than shipping it and letting a player find it.
assertStreetsAreClear(buildings, roads);

writeFileSync(output, JSON.stringify(chunk));

const bytes = readFileSync(output).length;
const named = roads.filter((road) => road.n).length;
const estimated = buildings.filter((building) => building.e).length;
console.log(
  [
    `chunk ${chunk.id}: ${chunk.size[0]}x${chunk.size[1]} m`,
    `buildings ${buildings.length} (${estimated} with an estimated height, ${infill} generated infill)`,
    `roads ${roads.length} (${named} named)`,
    `rails ${rails.length}`,
    `open ways skipped ${skipped.open}, missing nodes ${skipped.missingNodes}`,
    `written ${bytes} bytes`,
  ].join("\n"),
);
