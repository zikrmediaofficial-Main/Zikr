import assert from "node:assert/strict";
import test from "node:test";

import chunk from "../../src/features/kids/components/games/taxi/raml/raml.json";
import {
  ESCAPE_STEP,
  clearanceToBuildings,
  driveInto,
  escapeFrom,
  footprints,
  hitsBuilding,
  railBarriers,
  type ChunkBuilding,
  type DriveState,
  type Footprint,
  type RamlChunk,
  type Wall,
} from "../../src/features/kids/components/games/taxi/raml/raml-drive";

/**
 * The deadlock escape, proved on the real map rather than on a made-up corner.
 *
 * The point below was found by scanning raml.json at 2 m with the car's own
 * 1.5 m radius: of 90,103 free points, 60 have a heading where neither a forward
 * nor a reverse 0.5 m step is accepted, and this is one of them. Before the
 * escape the car never moved again from here; the test is that it does.
 */

const c = chunk as unknown as RamlChunk;
const wall: Wall = {
  shapes: footprints(c.buildings as ChunkBuilding[]),
  barriers: railBarriers(c.rails),
  radius: 1.5,
};

/** One of the 60 measured deadlock states: position and heading from the scan. */
const TRAPPED: DriveState = { x: -292, z: 68, heading: Math.PI / 2, speed: 0 };

function stoppedAt(x: number, z: number): boolean {
  return hitsBuilding(x, z, wall.shapes, wall.radius) || hitsBuilding(x, z, wall.barriers as Footprint[], wall.radius);
}

test("the measured point really is deadlocked: forward and reverse are both refused", () => {
  const h = TRAPPED.heading;
  assert.equal(stoppedAt(TRAPPED.x + Math.cos(h) * 0.5, TRAPPED.z + Math.sin(h) * 0.5), true, "forward is a wall");
  assert.equal(stoppedAt(TRAPPED.x - Math.cos(h) * 0.5, TRAPPED.z - Math.sin(h) * 0.5), true, "reverse is a wall");
});

test("from that point the car rocks out instead of sitting still for the rest of the shift", () => {
  let state = TRAPPED;
  for (let frame = 0; frame < 120; frame += 1) {
    state = driveInto(state, { throttle: 1, brake: 0, steer: 0, reverse: 0 }, 1 / 60, false, wall).state;
  }
  const moved = Math.hypot(state.x - TRAPPED.x, state.z - TRAPPED.z);
  assert.ok(moved >= ESCAPE_STEP - 1e-6, `the car got out of the gap, moved ${moved.toFixed(2)} m`);
  assert.equal(stoppedAt(state.x, state.z), false, "and it is standing somewhere a step is accepted from");
});

test("the escape is a nudge, not a teleport: it lands within one step of the car", () => {
  const out = escapeFrom(TRAPPED, wall);
  assert.ok(out, "there is a way out");
  const moved = Math.hypot(out!.x - TRAPPED.x, out!.z - TRAPPED.z);
  assert.ok(Math.abs(moved - ESCAPE_STEP) < 1e-6, `moved ${moved.toFixed(3)} m`);
  assert.equal(out!.heading, TRAPPED.heading, "the car is not turned by the escape");
});

test("an honest wall scrapes the car along it instead of stopping it dead", () => {
  // Find a real spot on this map where forward is a wall but reverse is clear:
  // that is the ordinary case, and it must keep behaving exactly as before.
  let spot: DriveState | null = null;
  for (let x = -300; x < 300 && !spot; x += 2) {
    for (let z = -300; z < 300 && !spot; z += 2) {
      if (stoppedAt(x, z)) continue;
      const h = 0;
      if (stoppedAt(x + 0.5, z) && !stoppedAt(x - 0.5, z)) spot = { x, z, heading: h, speed: 8 };
    }
  }
  assert.ok(spot, "the map has an ordinary wall to test against");
  let state = spot!;
  let blockedAtFrame: DriveState | null = null;
  for (let frame = 0; frame < 300; frame += 1) {
    const step = driveInto(state, { throttle: 1, brake: 0, steer: 0, reverse: 0 }, 1 / 60, false, wall);
    if (step.blocked) {
      blockedAtFrame = state;
      const moved = Math.hypot(step.state.x - state.x, step.state.z - state.z);
      // The wall takes the component of the move that goes into it and keeps the
      // component along it, so the car scrapes rather than stopping dead. What it
      // must never do is travel further than the step asked for, or end up inside.
      assert.ok(moved <= Math.abs(state.speed) / 60 + 1e-6, "a wall scrapes the car at most the length of the step");
      assert.ok(!stoppedAt(step.state.x, step.state.z), "and never moves it into the wall");
      assert.ok(step.state.speed <= state.speed, "the speed it arrived with is spent on the impact");
      break;
    }
    state = step.state;
  }
  assert.ok(blockedAtFrame, "the car reached the wall and was refused, rather than nudged");
});

test("clearance to the buildings is zero inside one and measured outside", () => {
  const square: Footprint[] = [{ x0: 0, x1: 10, z0: 0, z1: 10, p: [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]] }];
  assert.equal(clearanceToBuildings(5, 5, square), 0, "inside a footprint there is no clearance");
  assert.ok(Math.abs(clearanceToBuildings(12, 5, square) - 2) < 1e-6, "two metres east of the wall is two metres");
  assert.equal(clearanceToBuildings(100, 100, square), Number.POSITIVE_INFINITY, "far away nothing is near");
});

test("the escape picks the way out, not the first free step", () => {
  // A U: three walls with the open end to the east. The car sits in the mouth of
  // it pointing at the closed end, so straight back is free - and straight back
  // is deeper into the U, which is the bug this test exists for.
  const wall = (x0: number, x1: number, z0: number, z1: number): Footprint => ({
    x0, x1, z0, z1,
    p: [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]],
  });
  const shapes: Footprint[] = [
    wall(-30, -20, -30, 30), // back wall, west
    wall(-30, 30, -30, -20), // south wall
    wall(-30, 30, 20, 30), // north wall
  ];
  const w: Wall = { shapes, radius: 1.5 };
  // Just inside the mouth, pointing west at the back wall.
  const inside: DriveState = { x: -18, z: 0, heading: Math.PI, speed: 0 };
  const here = clearanceToBuildings(inside.x, inside.z, shapes);
  const out = escapeFrom(inside, w);
  assert.ok(out, "there is a way out");
  const there = clearanceToBuildings(out!.x, out!.z, shapes);
  assert.ok(there > here, `the step gets farther from the walls: ${here.toFixed(2)} -> ${there.toFixed(2)}`);
  assert.ok(out!.x > inside.x, "and it is east, toward the open end, not back into the U");
});

test("a car that starts inside a footprint gets out", () => {
  // driveInto refuses every step that would put the car in a building, so this
  // should not happen in play - but a spawn, a teleport or a bad chunk can put one
  // there, and then a 0.3 m nudge is still inside the walls. Measured before the
  // fix: a car at the centroid of a footprint never left it in 20 seconds.
  const centroidOf = (polygon: Array<[number, number]>) => {
    let x = 0;
    let z = 0;
    for (const [px, pz] of polygon) { x += px; z += pz; }
    return { x: x / polygon.length, z: z / polygon.length };
  };
  let start: DriveState | null = null;
  for (const shape of wall.shapes) {
    const centre = centroidOf(shape.p);
    if (hitsBuilding(centre.x, centre.z, wall.shapes, wall.radius)) { start = { ...centre, heading: 2.111, speed: 0 }; break; }
  }
  assert.ok(start, "the map has a footprint to start inside of");
  let state = start!;
  let escapedAt = -1;
  for (let frame = 0; frame < 120; frame += 1) {
    state = driveInto(state, { throttle: 1, brake: 0, steer: 0, reverse: 0 }, 1 / 60, false, wall).state;
    if (!hitsBuilding(state.x, state.z, wall.shapes, wall.radius)) { escapedAt = frame; break; }
  }
  assert.ok(escapedAt >= 0, `the car left the building, at frame ${escapedAt}`);
  assert.equal(hitsBuilding(state.x, state.z, wall.shapes, wall.radius), false, "and it is standing somewhere legal");
});

test("the ordinary pocket still gets a nudge, not a teleport", () => {
  const out = escapeFrom(TRAPPED, wall);
  assert.ok(out, "there is a way out of the measured pocket");
  const moved = Math.hypot(out!.x - TRAPPED.x, out!.z - TRAPPED.z);
  assert.ok(moved <= ESCAPE_STEP + 1e-6, `a car in a gap moves one nudge (${moved.toFixed(2)} m), not a jump`);
});
