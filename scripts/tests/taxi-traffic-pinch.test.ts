import assert from "node:assert/strict";
import test from "node:test";

import {
  CAR_CONTACT_SLOW,
  PINCH_SECONDS,
  PINCH_SPEED,
  SHOVE_INTERVAL_MS,
  WALKER_CONTACT_SLOW,
  contactTakesSpeed,
  shouldShovePinned,
} from "../../src/features/kids/components/games/taxi/raml/raml-drive";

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

test("a car pinned at walking pace with the throttle down is shoved out", () => {
  assert.equal(shouldShovePinned(1.2, 1, 5000), true, "a second pinned with the throttle down is a shove");
  assert.equal(shouldShovePinned(0.4, 1, 5000), false, "half a second is not yet");
  assert.equal(shouldShovePinned(3, 0, 5000), false, "no demand, no shove: a parked car is allowed to sit");
  assert.equal(shouldShovePinned(3, 1, SHOVE_INTERVAL_MS - 100), false, "and never twice in less than the interval");
});

test("a car pinned while the player holds reverse is shoved too", () => {
  // Measured on production 91d6038d: the car came to rest nose-first against a
  // wall on the pavement, and twenty seconds of held reverse moved it by nothing.
  // The shove required the throttle, so the one input a stuck player actually
  // holds was the one that never freed them.
  assert.equal(shouldShovePinned(2, 1, 5000), true, "reverse counts as asking the car to move");
  assert.equal(shouldShovePinned(0.5, 1, 5000), false, "reverse still has to be held for the second");
});

test("the two contact rates are ordered the way the comment says", () => {
  assert.ok(CAR_CONTACT_SLOW < WALKER_CONTACT_SLOW, "a car contact costs more speed than a person contact");
  assert.ok(CAR_CONTACT_SLOW > 0 && WALKER_CONTACT_SLOW < 1, "and neither stops the car dead");
});
