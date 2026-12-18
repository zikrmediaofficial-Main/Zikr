/**
 * Where the follower pinned: inside a footprint, or beside one?
 *
 * One query against the chunk the sim already loads. A route point inside a
 * building outline is a map defect, not a steering defect: no follower and no
 * child can drive through a wall.
 */
import chunkJson from "../src/features/kids/components/games/taxi/raml/raml.json";
import {
  footprints,
  hitsBuilding,
  nearestRoad,
  startOf,
  type ChunkRoad,
  type RamlChunk,
} from "../src/features/kids/components/games/taxi/raml/raml-drive";
import { routeBetween } from "../src/features/kids/components/games/taxi/raml/raml-places";
import { resolvePlaces } from "../src/features/kids/components/games/taxi/raml/places";
import { RamlShift } from "../src/features/kids/components/games/taxi/raml/passengers";

const chunk = chunkJson as unknown as RamlChunk;
const shapes = footprints(chunk.buildings);
const places = resolvePlaces(chunk);
const driveable = chunk.roads.filter((r: ChunkRoad) => r.p.length > 1 && r.w >= 4 && r.c !== "steps" && r.c !== "footway");
const placeOf = (p: { x: number; z: number }, id: string) =>
  ({ id, nameAr: "", kind: "corner" as const, x: p.x, z: p.z, heading: 0, street: "" });

const pin = { x: 99.3, z: 45.5 };

const insideBuilding = (x: number, z: number, radius: number) => hitsBuilding(x, z, shapes, radius);

// which footprint, if any, contains the pin point
function inPoly(px: number, pz: number, poly: Array<[number, number]>): boolean {
  let inside = false;
  for (let a = 0, c = poly.length - 1; a < poly.length; c = a++) {
    const ax = poly[a][0];
    const az = poly[a][1];
    const cx = poly[c][0];
    const cz = poly[c][1];
    if (az > pz !== cz > pz && px < ((cx - ax) * (pz - az)) / (cz - az) + ax) inside = !inside;
  }
  return inside;
}
const containing = chunk.buildings
  .map((b, i) => ({ i, b }))
  .filter(({ b }) => inPoly(pin.x, pin.z, b.p as Array<[number, number]>))
  .map(({ i, b }) => ({ index: i, name: b.n ?? null, kind: b.k, height: b.h, points: b.p.length }));

const road = nearestRoad(pin.x, pin.z, driveable);
const roadAll = nearestRoad(pin.x, pin.z, chunk.roads);

// the first fare of seed 1, and the route the follower took to it
const shift = new RamlShift({
  places,
  start: startOf(chunk.roads),
  difficulty: "easy",
  seed: 1,
  routeMetres: (from, to) => {
    const r = routeBetween(chunk, placeOf(from, "from"), placeOf(to, "to"));
    return r && r.metres > 0 ? r.metres : null;
  },
});
const first = shift.current;
const pickup = first?.pickup;
const route = pickup ? routeBetween(chunk, placeOf(startOf(chunk.roads), "from"), placeOf(pickup, "to")) : null;
let insidePts = 0;
const insideSamples: string[] = [];
if (route) {
  for (let i = 1; i < route.points.length; i += 1) {
    const [ax, az] = route.points[i - 1];
    const [bx, bz] = route.points[i];
    const steps = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az)));
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      if (insideBuilding(x, z, 0)) {
        insidePts += 1;
        if (insideSamples.length < 6) insideSamples.push(`${x.toFixed(1)},${z.toFixed(1)} clr=${nearestRoad(x, z, driveable).clearance.toFixed(2)}`);
      }
    }
  }
}

console.log(JSON.stringify({
  pin,
  pinInsideFootprint: insideBuilding(pin.x, pin.z, 0),
  pinBlockedForCarRadius1_5: insideBuilding(pin.x, pin.z, 1.5),
  pinInsideAnyBuilding: containing,
  pinNearestDriveableRoad: { street: road.name ?? road.street ?? null, clearance: Math.round(road.clearance * 100) / 100 },
  pinNearestAnyRoad: { clearance: Math.round(roadAll.clearance * 100) / 100 },
  firstPickup: pickup ? { ar: pickup.ar, x: Math.round(pickup.x * 10) / 10, z: Math.round(pickup.z * 10) / 10, insideFootprint: insideBuilding(pickup.x, pickup.z, 0) } : null,
  routeMetres: route ? Math.round(route.metres) : null,
  routePoints: route ? route.points.length : 0,
  routeSamplesInsideFootprint: insidePts,
  routeSamplesInsideSamples: insideSamples,
}, null, 2));

// does the route actually end at the marker?
if (route && pickup) {
  const first = route.points[0];
  const last = route.points[route.points.length - 1];
  console.log(JSON.stringify({
    routeStart: [Math.round(first[0] * 10) / 10, Math.round(first[1] * 10) / 10],
    routeEnd: [Math.round(last[0] * 10) / 10, Math.round(last[1] * 10) / 10],
    marker: [pickup.x, pickup.z],
    endToMarkerMetres: Math.round(Math.hypot(last[0] - pickup.x, last[1] - pickup.z) * 10) / 10,
    endClearance: Math.round(nearestRoad(last[0], last[1], driveable).clearance * 100) / 100,
    endInsideFootprint: insideBuilding(last[0], last[1], 0),
    endStreet: nearestRoad(last[0], last[1], driveable).name ?? null,
    allPoints: route.points.map((p: number[]) => [Math.round(p[0]), Math.round(p[1])]),
  }, null, 2));
}
