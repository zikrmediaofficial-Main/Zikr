import assert from "node:assert/strict";
import test from "node:test";

import {
  CAR_LADDER,
  DISTRICTS,
  MISSION_FAMILIES,
  dayTarget,
  deliver,
  fareFor,
  missionsFrom,
  refuel,
  repair,
  reportOf,
  startOfDay,
  upgrade,
  type Mission,
} from "../../src/lib/games/taxi-loop";

/**
 * The loop's contract.
 *
 * The point of these tests is the rule from tonight: a number on screen is a
 * number the data produced. Sixty missions is districts x families, a fare is
 * distance x price, and a day is the day's target - none of them a literal
 * somebody typed into a component.
 */

const RAML_PLACES = {
  raml: [
    { name: "محطة الرمل", distance: 0 },
    { name: "شارع النبى دانيال", distance: 380 },
    { name: "شارع سعد زغلول", distance: 210 },
    { name: "ميدان سعد زغلول", distance: 60 },
    { name: "شارع صفيه زغلول", distance: 450 },
  ],
};

const mission = (overrides: Partial<Mission> = {}): Mission => ({
  id: "raml-ride",
  district: "raml",
  family: "ride",
  from: "محطة الرمل",
  to: "شارع النبى دانيال",
  distance: 900,
  budget: 150,
  ...overrides,
});

test("the twelve districts and the five families are the plan's, and the count is derived", () => {
  assert.equal(DISTRICTS.length, 12);
  assert.equal(MISSION_FAMILIES.length, 5);
  // With one district on the map, five missions exist - not sixty.
  assert.equal(missionsFrom(RAML_PLACES).length, 5);
});

test("a district with no map data has no missions, so the count cannot overclaim", () => {
  const unbuilt = DISTRICTS.filter((district) => !district.built).map((district) => district.id);
  const missions = missionsFrom(RAML_PLACES);
  for (const mission of missions) {
    assert.equal(unbuilt.includes(mission.district), false);
  }
});

test("no two missions are the same job", () => {
  const missions = missionsFrom(RAML_PLACES);
  const seen = new Set<string>();
  for (const mission of missions) {
    const key = `${mission.district}|${mission.from}|${mission.to}|${mission.family}`;
    assert.equal(seen.has(key), false, `duplicate mission ${key}`);
    seen.add(key);
  }
});

test("a fare is priced from the distance, not typed", () => {
  const short = fareFor(mission({ distance: 500 }), 100, "ride");
  const long = fareFor(mission({ distance: 5000 }), 100, "ride");
  assert.ok(long.base > short.base);
  // The family multiplier is the only thing that makes two equal distances differ.
  const urgent = fareFor(mission({ distance: 900 }), 100, "urgent");
  const plain = fareFor(mission({ distance: 900 }), 100, "ride");
  assert.ok(urgent.total > plain.total);
});

test("a tip shrinks with the clock and never goes negative", () => {
  const early = fareFor(mission({ budget: 200 }), 60, "ride");
  const late = fareFor(mission({ budget: 200 }), 400, "ride");
  assert.ok(early.tip > late.tip);
  assert.equal(late.tip, 0);
});

test("a day's target is between eight and twelve fares", () => {
  for (let car = 0; car < CAR_LADDER.length; car += 1) {
    for (let day = 0; day < 30; day += 1) {
      const target = dayTarget(car, day);
      assert.ok(target >= 8 && target <= 12, `target ${target} out of bounds`);
    }
  }
});

test("delivering a fare pays, spends fuel, and charges the workshop for damage", () => {
  const start = startOfDay(8);
  const result = deliver(start, mission(), 100, 1200, 3);
  assert.ok(result.fare > 0);
  assert.ok(result.economy.cash > 0);
  assert.ok(result.economy.fuel < 100);
  assert.equal(result.economy.delivered, 1);
  assert.equal(result.economy.accidents, 1);
  assert.ok(result.repairBill > 0);
});

test("you cannot spend money you do not have", () => {
  const broke = { ...startOfDay(8), cash: 0, damage: 20, fuel: 40 };
  assert.equal(repair(broke).damage, 20);
  assert.equal(refuel(broke).fuel, 40);
  assert.equal(upgrade(broke).car, 0);
});

test("the day's report is about accuracy, not about size", () => {
  const clean = reportOf({ ...startOfDay(8), delivered: 8, accidents: 0, taken: 900, spent: 120 });
  const messy = reportOf({ ...startOfDay(8), delivered: 8, accidents: 4, taken: 1400, spent: 500 });
  assert.equal(clean.stars, 3);
  assert.equal(messy.stars, 1);
  assert.equal(clean.complete, true);
  assert.equal(reportOf(startOfDay(8)).complete, false);
});
