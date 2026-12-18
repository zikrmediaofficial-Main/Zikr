import assert from "node:assert/strict";
import test from "node:test";

import chunk from "../../src/features/kids/components/games/taxi/raml/raml.json";
import {
  ESCAPE_STEP,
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

test("an honest wall still just stops the car - no nudge", () => {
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
      assert.equal(step.state.x, state.x, "an honest wall does not move the car sideways");
      assert.equal(step.state.z, state.z, "nor backwards");
      assert.ok(step.state.speed < 0, "the speed it arrived with is spent on the impact");
      break;
    }
    state = step.state;
  }
  assert.ok(blockedAtFrame, "the car reached the wall and was refused, rather than nudged");
});
