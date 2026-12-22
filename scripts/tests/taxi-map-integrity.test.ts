/**
 * The map has to be drivable: no street may have a building on it.
 *
 * Measured on the shipped chunk before this test existed: 592 of 11,875
 * driveable centreline samples (5.0%) sat inside a building footprint, and the
 * car could not be driven down those streets at all - it could rotate on the
 * spot and nothing else. The rule is simple and it belongs in the suite, so a
 * chunk that breaks it fails here instead of in a child's hands.
 */
import test from "node:test";
import assert from "node:assert/strict";
import chunkJson from "../../src/features/kids/components/games/taxi/raml/raml.json" with { type: "json" };
import {
  footprints,
  hitsBuilding,
  type ChunkRoad,
  type RamlChunk,
} from "../../src/features/kids/components/games/taxi/raml/raml-drive";

const chunk = chunkJson as unknown as RamlChunk;
const CAR_RADIUS = 1.5;
const driveable = chunk.roads.filter(
  (road: ChunkRoad) => road.p.length > 1 && road.w >= 5 && road.c !== "steps" && road.c !== "footway",
);

function centrelineSamples(step = 1) {
  const points: Array<{ x: number; z: number; street: string }> = [];
  for (const road of driveable) {
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const length = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(length / step));
      for (let s = 0; s < steps; s += 1) {
        const t = s / steps;
        points.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, street: road.n ?? "(unnamed)" });
      }
    }
  }
  return points;
}

test("every driveable street leaves a band the car fits through", () => {
  // The car is a circle of CAR_RADIUS around its centre, so it is blocked when a
  // footprint comes within that radius. What matters is not whether the exact
  // centreline is clear - a car does not have to drive on the paint - but whether
  // some lateral offset within the carriageway is clear at every station. That is
  // the usable band, and a street with no band is a street nobody can drive.
  const shapes = footprints(chunk.buildings, chunk.roads);
  const blocked: string[] = [];
  for (const road of driveable) {
    const reach = Math.max(0, road.w / 2 - CAR_RADIUS);
    for (let index = 1; index < road.p.length; index += 1) {
      const [ax, az] = road.p[index - 1];
      const [bx, bz] = road.p[index];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 1e-6) continue;
      const ux = (bx - ax) / length;
      const uz = (bz - az) / length;
      const nx = -uz;
      const nz = ux;
      const stations = Math.max(1, Math.ceil(length));
      for (let s = 0; s < stations; s += 1) {
        const t = s / stations;
        const px = ax + (bx - ax) * t;
        const pz = az + (bz - az) * t;
        let free = false;
        for (let offset = -reach; offset <= reach + 1e-9; offset += 0.25) {
          if (!hitsBuilding(px + nx * offset, pz + nz * offset, shapes, CAR_RADIUS)) {
            free = true;
            break;
          }
        }
        if (!free) {
          blocked.push(`${road.n ?? "(unnamed)"} at (${Math.round(px)}, ${Math.round(pz)})`);
          break;
        }
      }
    }
  }
  assert.deepEqual(blocked.length, 0, `streets with no band a car can drive in: ${blocked.slice(0, 6).join(", ")}`);
});

test("a footprint with a street through it keeps its collider, clipped clear of the carriageway", () => {
  // It used to be refused a collider entirely, which kept the street drivable and
  // let the car drive through the building: 48 of 275 on the shipped chunk. Now
  // the building keeps the ground outside the carriageway and loses the band the
  // car needs, so both halves hold.
  const withRoads = footprints(chunk.buildings, chunk.roads);
  const withoutRoads = footprints(chunk.buildings);
  const covered = new Set(withRoads.map((shape) => shape.from));
  assert.equal(covered.size, withoutRoads.length, "every building in the chunk keeps at least one collider");
  assert.ok(withRoads.length > withoutRoads.length, "a crossed footprint is cut into pieces, not dropped");

  // And the street it stands on is still clear: no driveable centreline sample
  // is inside any shape, tested with a zero radius so the clip is measured and
  // not the car's size.
  const inside = centrelineSamples().filter((point) => hitsBuilding(point.x, point.z, withRoads, 0));
  assert.equal(
    inside.length,
    0,
    `centreline samples inside a building after the clip: ${inside.slice(0, 4).map((point) => `${point.street} (${Math.round(point.x)}, ${Math.round(point.z)})`).join(", ")}`,
  );
});

test("the spawn is clear of the walls", () => {
  const shapes = footprints(chunk.buildings, chunk.roads);
  const start = chunk.roads
    .filter((road: ChunkRoad) => road.w >= 6 && road.p.length > 1)
    .sort((a: ChunkRoad, b: ChunkRoad) => b.p.length - a.p.length)[0];
  assert.ok(start, "the chunk has a street to start on");
  const mid = Math.floor(start.p.length / 2);
  const [x, z] = start.p[mid];
  assert.equal(hitsBuilding(x, z, shapes, CAR_RADIUS), false, "the middle of the longest street is not inside a wall");
});
