import assert from "node:assert/strict";
import test from "node:test";

import { driveInto, railBarriers, type DriveState } from "../../src/features/kids/components/games/taxi/raml/raml-drive";

/**
 * A guardrail is a line on the map and a wall to the car.
 *
 * The gap this closes: buildings were the only colliders, so a car could leave
 * the carriageway, cross a rail and end up in a forecourt it could not drive out
 * of. The rail is its own collider class so it can be tuned without moving the
 * building line.
 */

const RAIL = [{ p: [[0, 0], [40, 0]] as Array<[number, number]> }];
const still: DriveState = { x: 20, z: 0, heading: Math.PI / 2, speed: 0 };

test("a rail becomes one thin rectangle per segment", () => {
  const barriers = railBarriers(RAIL, 0.25);
  assert.equal(barriers.length, 1);
  const [rect] = barriers;
  assert.equal(rect.p.length, 4);
  assert.ok(Math.abs(rect.z0 + 0.25) < 1e-9, "the near edge is half a rail south of the line");
  assert.ok(Math.abs(rect.z1 - 0.25) < 1e-9, "the far edge is half a rail north of it");
  assert.equal(rect.x0, 0);
  assert.equal(rect.x1, 40);
});

test("the car cannot drive through a rail", () => {
  // Three metres north of the rail, pointing at it, throttle flat.
  const start: DriveState = { x: 20, z: 3, heading: -Math.PI / 2, speed: 0 };
  let state = start;
  let blocked = false;
  for (let frame = 0; frame < 240; frame += 1) {
    const step = driveInto(state, { throttle: 1, brake: 0, steer: 0, reverse: 0 }, 1 / 60, false, {
      shapes: [],
      barriers: railBarriers(RAIL),
      radius: 1.5,
    });
    state = step.state;
    if (step.blocked) blocked = true;
  }
  assert.ok(blocked, "the rail refused at least one step");
  assert.ok(state.z > 0.25 + 1.5 - 0.01, `the car stopped south of the rail, ended at z=${state.z.toFixed(2)}`);
});

test("with no rail there, the same car crosses the line", () => {
  let state: DriveState = { x: 20, z: 3, heading: -Math.PI / 2, speed: 0 };
  for (let frame = 0; frame < 240; frame += 1) {
    state = driveInto(state, { throttle: 1, brake: 0, steer: 0, reverse: 0 }, 1 / 60, false, { shapes: [], radius: 1.5 }).state;
  }
  assert.ok(state.z < 0, `without a barrier the car drives past the line, ended at z=${state.z.toFixed(2)}`);
});

test("a rail does not block a car driving along beside it", () => {
  let state: DriveState = { x: 0, z: 4, heading: 0, speed: 0 };
  let blocked = false;
  for (let frame = 0; frame < 120; frame += 1) {
    const step = driveInto(state, { throttle: 1, brake: 0, steer: 0, reverse: 0 }, 1 / 60, false, {
      shapes: [],
      barriers: railBarriers(RAIL),
      radius: 1.5,
    });
    state = step.state;
    if (step.blocked) blocked = true;
  }
  assert.equal(blocked, false, "four metres away from the rail, nothing refuses");
  assert.ok(state.x > 10, `the car drove along it, ended at x=${state.x.toFixed(1)}`);
});

test("the drive still works when no barrier class is passed at all", () => {
  const step = driveInto(still, { throttle: 1, brake: 0, steer: 0, reverse: 0 }, 1 / 60, false, { shapes: [], radius: 1.5 });
  assert.equal(step.blocked, false);
  assert.ok(step.state.speed > 0);
});
