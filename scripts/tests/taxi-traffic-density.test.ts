/**
 * How many cars a street carries, measured as a property rather than a constant.
 *
 * The reading that motivated this: on production 91d6038d the scene held 40 cars
 * and the player's own street held one, 55.7 m ahead and 6.9 m to the side, and
 * none after twenty seconds of driving. The spacing was 32 m per car, which puts
 * three cars on a hundred-metre road, and the 40-car budget was spent on the
 * roads nearest the player before the rest were reached.
 *
 * What is asserted here is the shape of the rule, not the numbers a future
 * tuner might choose:
 *
 *   - a road gets more cars the longer it is;
 *   - the spacing is roughly the spacing that was asked for;
 *   - a road never takes more than the budget has left;
 *   - a road with no budget left gets nothing, rather than one anyway.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { CAR_BUDGET, CAR_SPACING_METRES, carsForRoad } from "../../src/features/kids/components/games/taxi/raml/raml-traffic-density";

test("a hundred-metre street carries a streetful of cars, not three", () => {
  const cars = carsForRoad(100, CAR_BUDGET);
  assert.ok(cars >= 6, `a 100 m road got ${cars} cars, which is not a busy street`);
  assert.ok(cars <= 12, `a 100 m road got ${cars} cars, which is a traffic jam`);
});

test("the spacing is what was asked for, within a car", () => {
  for (const length of [40, 80, 120, 200]) {
    const cars = carsForRoad(length, CAR_BUDGET);
    const spacing = length / cars;
    assert.ok(
      Math.abs(spacing - CAR_SPACING_METRES) <= CAR_SPACING_METRES / 2,
      `a ${length} m road got ${cars} cars, ${spacing.toFixed(1)} m apart`,
    );
  }
});

test("a longer road never carries fewer cars than a shorter one", () => {
  let previous = 0;
  for (const length of [10, 30, 60, 90, 140, 300]) {
    const cars = carsForRoad(length, CAR_BUDGET);
    assert.ok(cars >= previous, `a ${length} m road got fewer cars than the one before it`);
    previous = cars;
  }
});

test("the budget is a ceiling, not a suggestion", () => {
  assert.equal(carsForRoad(1000, 3), 3);
  assert.equal(carsForRoad(1000, 0), 0);
  assert.equal(carsForRoad(1000, -5), 0);
});

test("a road with no budget left gets nothing rather than one anyway", () => {
  assert.equal(carsForRoad(200, 0), 0, "an exhausted budget still placed a car");
});

test("a short street still gets a car while there is budget", () => {
  assert.equal(carsForRoad(4, CAR_BUDGET), 1);
  assert.equal(carsForRoad(0, CAR_BUDGET), 1);
});
