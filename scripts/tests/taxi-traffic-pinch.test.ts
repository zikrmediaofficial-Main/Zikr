import assert from "node:assert/strict";
import test from "node:test";

import { PINCH_SECONDS, PINCH_SPEED, contactTakesSpeed } from "../../src/features/kids/components/games/taxi/raml/raml-drive";

/**
 * A traffic car may not hold the player still.
 *
 * Production, measured: a taxi off the road at 90.86, 35.16 sat at 0 to 3 كم/س
 * for four minutes with 21 carHits, because every contact cut its speed to 30 per
 * cent and the car behind it never cleared. The rule is narrow: a moving car is
 * still slowed by a contact, and the player still pays the damage; only a car
 * that is already at walking pace stops losing speed to the thing touching it.
 */

test("a moving car is still slowed by a contact", () => {
  assert.equal(contactTakesSpeed(10, 0), true, "10 m/s into traffic loses speed");
  assert.equal(contactTakesSpeed(PINCH_SPEED, 5), true, "even a long contact does not excuse a car that is moving");
});

test("a car that has just stopped is still slowed, for the first second", () => {
  assert.equal(contactTakesSpeed(0, 0), true, "the moment it stops, the contact still bites");
  assert.equal(contactTakesSpeed(0, PINCH_SECONDS - 0.1), true, "and still bites just before the second is up");
});

test("after a second at walking pace the contact stops taking the speed", () => {
  assert.equal(contactTakesSpeed(0, PINCH_SECONDS), false, "one second pinned is the line");
  assert.equal(contactTakesSpeed(0.3, 2.5), false, "and it stays off while the taxi is still slow");
});

test("walking pace is about five kilometres an hour", () => {
  assert.ok(Math.abs(PINCH_SPEED * 3.6 - 5.04) < 0.1, `PINCH_SPEED is ${(PINCH_SPEED * 3.6).toFixed(2)} km/h`);
});
