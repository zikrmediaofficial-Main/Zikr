/**
 * A car held by contact must still come about.
 *
 * Measured on production (13e6ef5c): four cycles of reverse with full lock then
 * forward with full lock, ten seconds, moved the heading twelve degrees and the
 * position about two metres while the player asked for it the whole time. That is
 * not a car out of grip - grip needs 2.5 m/s and the bounce keeps giving it a
 * little - it is a car that contact is holding. Steering cannot fix that, so when
 * the player is asking the car to move and it has not moved for half a second,
 * the scene pushes it out along the direction that gets it furthest from the
 * walls, a few centimetres per frame.
 *
 * The case below is a real one: (30, -53) on شارع سعد زغلول, heading -129°, which
 * is where the production drive stalled with the wheel at full lock and the
 * reverse held. The same loop is run with and without the push-out, so this test
 * fails on the old behaviour rather than merely passing on the new one.
 */
import test from "node:test";
import assert from "node:assert/strict";
import chunkJson from "../../src/features/kids/components/games/taxi/raml/raml.json" with { type: "json" };

import {
  driveInto,
  footprints,
  pushOut,
  type DriveState,
  type RamlChunk,
  type Wall,
} from "../../src/features/kids/components/games/taxi/raml/raml-drive";

const chunk = chunkJson as unknown as RamlChunk;
const wall: Wall = { shapes: footprints(chunk.buildings, chunk.roads), radius: 1.5 };

/** Where the production drive stalled: full lock, reverse held, nothing happening. */
const stuck: DriveState = { x: 30, z: -53, heading: (-129 * Math.PI) / 180, speed: 0 };
const input = { throttle: 0, brake: 0, steer: 1, reverse: 1 };

function run(seconds: number, withPushOut: boolean) {
  let state = stuck;
  let pinnedSince: number | null = null;
  for (let frame = 0; frame < seconds * 60; frame += 1) {
    const step = driveInto(state, input, 1 / 60, false, wall);
    state = step.state;
    if (!withPushOut) continue;
    if (step.blocked && Math.abs(state.speed) < 1) {
      if (pinnedSince === null) pinnedSince = frame;
      else if ((frame - pinnedSince) / 60 >= 0.5) {
        const out = pushOut(state, wall);
        if (out) state = out;
      }
    }
  }
  return {
    turned: Math.abs(((state.heading - stuck.heading) * 180) / Math.PI) % 360,
    moved: Math.hypot(state.x - stuck.x, state.z - stuck.z),
  };
}

test("the stall this test is built on is real: without the push-out the car does not move at all", () => {
  const after = run(6, false);
  assert.ok(
    after.turned < 10 && after.moved < 1,
    `the car already moves without the push-out (${after.turned.toFixed(1)}°, ${after.moved.toFixed(2)} m), so the case is not the one measured`,
  );
});

test("with the push-out, sustained reverse and lock brings the same car round", () => {
  const after = run(6, true);
  assert.ok(
    after.turned > 45,
    `the car did not come about: heading moved ${after.turned.toFixed(1)}°, position ${after.moved.toFixed(2)} m`,
  );
});

test("the push-out is a nudge, not a teleport", () => {
  const out = pushOut({ ...stuck, x: 30.5 }, wall);
  if (!out) return; // nowhere better to be is a legitimate answer
  const moved = Math.hypot(out.x - 30.5, out.z + 53);
  assert.ok(moved <= 0.061, `the push moved ${moved.toFixed(3)} m, more than one step`);
});
