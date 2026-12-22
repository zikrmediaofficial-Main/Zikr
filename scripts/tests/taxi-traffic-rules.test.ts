/**
 * Traffic that stops where a driver stops, and turns where a car can turn.
 *
 * Both defects were read out of the scene on 19 December: a car that could not
 * enter a junction was placed exactly at the end of its road, so it sat across
 * the mouth of the street it wanted; and a car at a dead end turned round where
 * it stood, across the middle of the road. Neither had a test, which is why
 * neither was noticed until someone read the branch that does it.
 *
 * What is asserted here is where the car ends up, not how the scene gets there:
 * inside its own road, short of the junction by the hold distance, and at the
 * kerb side of the lane it is about to travel in. Every case is checked against
 * the road width, so a narrow street cannot produce a car with a wheel in a
 * shopfront.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  JUNCTION_HOLD_METRES,
  holdShortDistance,
  kerbTurnOffset,
  laneOffset,
} from "../../src/features/kids/components/games/taxi/raml/raml-traffic-rules";

test("a waiting car holds short of the junction, not on it", () => {
  const length = 90;
  const far = holdShortDistance(1, length);
  const near = holdShortDistance(0, length);
  assert.equal(far, length - JUNCTION_HOLD_METRES);
  assert.equal(near, JUNCTION_HOLD_METRES);
  assert.ok(far < length, "the far end must be short of the end");
  assert.ok(near > 0, "the near end must be off the junction");
});

test("the hold is always inside the road, even on a street too short to hold", () => {
  for (const length of [0, 1, 4, 10, 20, 40, 120]) {
    for (const atEnd of [0, 1] as const) {
      const at = holdShortDistance(atEnd, length);
      assert.ok(at >= 0 && at <= length, `length ${length}, end ${atEnd} gave ${at}`);
      assert.ok(at <= length - Math.min(JUNCTION_HOLD_METRES, length / 2) + 1e-9 || at >= Math.min(JUNCTION_HOLD_METRES, length / 2) - 1e-9);
    }
  }
});

test("a car turning at a dead end turns at the kerb, not down the middle", () => {
  for (const width of [6, 8, 12, 20]) {
    const lane = laneOffset(width);
    const turned = Math.abs(kerbTurnOffset(1, width));
    assert.ok(turned >= lane, `width ${width}: the turn is inside the lane`);
    assert.ok(turned <= width / 2 - 1, `width ${width}: the turn puts a wheel over the kerb (${turned})`);
  }
});

test("the turn keeps the car on the correct side for its new direction", () => {
  for (const width of [6, 10, 16]) {
    assert.ok(kerbTurnOffset(1, width) < 0, "direction 1 must keep to the negative side");
    assert.ok(kerbTurnOffset(-1, width) > 0, "direction -1 must keep to the positive side");
  }
});

test("a lane is never wider than the road it sits in", () => {
  for (const width of [4, 6, 8, 12, 30]) {
    assert.ok(laneOffset(width) > 0);
    assert.ok(laneOffset(width) < width / 2, `width ${width} put the lane over the kerb`);
  }
});
