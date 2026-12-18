import assert from "node:assert/strict";
import test from "node:test";

import { WHEEL_LIMIT, angleDelta, angleFromCentre, steerFromDegrees } from "../../src/features/kids/components/games/taxi/raml/raml-controls";

/**
 * The wheel's arithmetic, apart from the wheel.
 *
 * A rim that turns under a thumb has to come back as a number the scene
 * understands: -1 to 1, with the ends where the rim stops rather than where the
 * finger does.
 */

test("the middle of the wheel is straight ahead", () => {
  assert.equal(steerFromDegrees(0), 0);
});

test("the ends of the travel are full lock, and a thumb past them is still full lock", () => {
  assert.equal(steerFromDegrees(WHEEL_LIMIT), 1);
  assert.equal(steerFromDegrees(-WHEEL_LIMIT), -1);
  assert.equal(steerFromDegrees(WHEEL_LIMIT + 90), 1, "a thumb that keeps going does not steer past lock");
  assert.equal(steerFromDegrees(-WHEEL_LIMIT - 90), -1);
});

test("half a turn of the rim is half a turn of the wheels", () => {
  assert.equal(steerFromDegrees(WHEEL_LIMIT / 2), 0.5);
  assert.equal(steerFromDegrees(-WHEEL_LIMIT / 2), -0.5);
});

test("the angle is measured from the wheel's own centre", () => {
  assert.ok(Math.abs(angleFromCentre(100, 0, 0, 0) - 0) < 1e-9, "straight right is zero");
  assert.ok(Math.abs(angleFromCentre(0, 100, 0, 0) - 90) < 1e-9, "straight down is ninety");
});

test("turning across the top takes the short way, not the long way", () => {
  assert.equal(angleDelta(170, -170), 20, "170 to -170 is twenty degrees across the top");
  assert.equal(angleDelta(-170, 170), -20);
  assert.equal(angleDelta(10, 40), 30);
});
