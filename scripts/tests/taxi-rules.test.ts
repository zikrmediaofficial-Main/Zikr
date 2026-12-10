import assert from "node:assert/strict";
import test from "node:test";

import {
  TAXI_LANE_COUNT,
  getAlexandriaTaxiRules,
  taxiFareFor,
  taxiHazardHit,
  taxiLaneAfterMove,
  taxiLevelAt,
  taxiObjectPassed,
  taxiSpeedAt,
  taxiTrackFor,
  type TaxiLane,
} from "../../src/lib/games/taxi";
import { KIDS_LEVEL_COUNT } from "../../src/lib/games/kids-level-system";

test("the taxi drives three lanes and stops at both kerbs", () => {
  assert.equal(TAXI_LANE_COUNT, 3);
  assert.equal(taxiLaneAfterMove(1, -1), 0);
  assert.equal(taxiLaneAfterMove(1, 1), 2);
  assert.equal(taxiLaneAfterMove(0, -1), 0, "the left kerb must not wrap to the right lane");
  assert.equal(taxiLaneAfterMove(2, 1), 2, "the right kerb must not wrap to the left lane");
  for (const lane of [0, 1, 2] as TaxiLane[]) {
    assert.ok(taxiLaneAfterMove(lane, -1) <= lane);
    assert.ok(taxiLaneAfterMove(lane, 1) >= lane);
  }
});

test("the journey has one level per stage of the kids level system", () => {
  const rules = getAlexandriaTaxiRules("normal");
  assert.equal(rules.levelCount, KIDS_LEVEL_COUNT);
  assert.equal(taxiLevelAt(0, rules), 1);
  assert.equal(taxiLevelAt(rules.goalDistance, rules), KIDS_LEVEL_COUNT);
  assert.equal(taxiLevelAt(-500, rules), 1, "a negative distance stays on the first level");
  let previous = 0;
  for (let step = 0; step <= 100; step += 1) {
    const level = taxiLevelAt((rules.goalDistance * step) / 100, rules);
    assert.ok(level >= previous, "the level must never go backwards as the taxi advances");
    previous = level;
  }
});

test("speed rises with the level and never passes the ceiling", () => {
  for (const difficulty of ["easy", "normal", "hard"] as const) {
    const rules = getAlexandriaTaxiRules(difficulty);
    assert.ok(taxiSpeedAt(rules, 1) > taxiSpeedAt(rules, 0), difficulty + " must speed up between the first two levels");
    assert.ok(taxiSpeedAt(rules, rules.levelCount - 1) <= rules.maxSpeed);
    assert.equal(taxiSpeedAt(rules, 9999), rules.maxSpeed, difficulty + " must clamp above the last level");
  }
});

test("a right answer pays the fare and a star, a wrong one costs a mistake", () => {
  const easy = getAlexandriaTaxiRules("easy");
  const hard = getAlexandriaTaxiRules("hard");
  assert.deepEqual(taxiFareFor(easy, true), { score: easy.farePerPassenger, stars: 1, mistakes: 0 });
  assert.deepEqual(taxiFareFor(easy, false), { score: 0, stars: 0, mistakes: 1 }, "the gentle level must not take points for a wrong answer");
  assert.equal(taxiFareFor(hard, false).score, -hard.wrongAnswerPenalty);
  assert.ok(hard.farePerPassenger > easy.farePerPassenger, "a harder level pays more per passenger");
});

test("the same seed always builds the same drivable track", () => {
  const rules = getAlexandriaTaxiRules("normal");
  const first = taxiTrackFor(rules, 4242, 40);
  const second = taxiTrackFor(rules, 4242, 40);
  assert.deepEqual(first, second, "the track must be reproducible from its seed");
  assert.equal(first.length, 40);
  assert.ok(first.every((object, index) => object.id === index + 1));
  assert.ok(first.some(object => object.kind === "passenger"));
  assert.ok(first.some(object => object.kind === "hazard"));

  for (let index = 1; index < first.length; index += 1) {
    const gap = first[index].at - first[index - 1].at;
    assert.ok(gap >= rules.minGap, "every gap must stay drivable: " + gap);
  }

  const hazards = first.filter(object => object.kind === "hazard");
  for (let index = 1; index < hazards.length; index += 1) {
    assert.notEqual(hazards[index].lane, hazards[index - 1].lane, "two hazards in a row must leave a lane free");
  }
});

test("a different seed moves the track, and an empty request builds nothing", () => {
  const rules = getAlexandriaTaxiRules("easy");
  const a = taxiTrackFor(rules, 7, 12);
  const b = taxiTrackFor(rules, 8, 12);
  assert.notDeepEqual(a, b);
  assert.deepEqual(taxiTrackFor(rules, 7, 0), []);
});

test("passing and hitting are decided by distance and lane", () => {
  const rules = getAlexandriaTaxiRules("normal");
  const [passenger, hazard] = taxiTrackFor(rules, 99, 2);
  assert.equal(taxiObjectPassed(passenger, passenger.at - 1), false);
  assert.equal(taxiObjectPassed(passenger, passenger.at), true);
  assert.equal(taxiHazardHit(hazard, hazard.at, hazard.lane), true);
  assert.equal(taxiHazardHit(hazard, hazard.at, hazard.lane === 0 ? 2 : 0), false, "a hazard in another lane is not a hit");
  assert.equal(taxiHazardHit(hazard, hazard.at + 500, hazard.lane), false, "a hazard already behind the taxi is not a hit");
  assert.equal(taxiHazardHit(passenger, passenger.at, passenger.lane), false, "a passenger is never a hazard");
});
