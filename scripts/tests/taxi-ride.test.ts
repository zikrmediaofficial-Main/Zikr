import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  getRidePlan,
  hazardsFor,
  laneCentre,
  laneForX,
  passengerStops,
  pointInCarriageway,
  rideDistrict,
  rideOutcome,
  rideScore,
  rideSpeed,
  rideStage,
  ROUTE_STAGES,
  stageAt,
  stageCentre,
  TAXI_LANES,
  TAXI_LANE_WIDTH,
} from "../../src/lib/games/taxi-ride";
import { levelCountFor } from "../../src/lib/games/level-counts";

const DIFFICULTIES = ["easy", "normal", "hard"] as const;

test("the taxi HUD reads the ride plan and shows the actual settled fare", () => {
  const dir = "src/features/kids/components/games/taxi/";
  const hud = readFileSync(dir + "alexandria-taxi-3d.tsx", "utf8");
  const engine = readFileSync(dir + "taxi-ride-engine.ts", "utf8");
  // The stage shown is progress through the ride, derived from the plan (rideStage over the
  // distance against plan.goalDistance), not the district the rider happens to be inside: a
  // district index only changes when a boundary is crossed, so it stalls on the HUD between them.
  assert.match(hud, /num\(rideStage\(hud\.distance \/ plan\.goalDistance, plan\) \+ 1\).*num\(plan\.stageCount\)/);
  assert.match(engine, /this\.lastNetFare = settled\.net/);
  assert.match(hud, /fare\.lastNet < 0.*num\(Math\.abs\(fare\.lastNet\)\)/);
});

test("the ride is a route with five stages, and speed only climbs inside the plan", () => {
  for (const difficulty of DIFFICULTIES) {
    const plan = getRidePlan(difficulty);
    assert.equal(plan.stageCount, 5);
    assert.equal(rideStage(0, plan), 0);
    assert.equal(rideStage(1, plan), 4);
    assert.equal(rideStage(-1, plan), 0, "a negative progress stays on the first stage");
    let previous = 0;
    for (let step = 0; step <= 100; step += 1) {
      const speed = rideSpeed(plan, rideStage(step / 100, plan));
      assert.ok(speed >= previous, "the taxi never slows down as the route advances");
      assert.ok(speed <= plan.maxSpeed, "the speed never passes the ceiling");
      previous = speed;
    }
  }
});

test("the districts come from the levels the taxi actually has", () => {
  // Not KIDS_LEVEL_COUNT: that shared 30 is the borrowed number this game stopped claiming on
  // 19 December. The ride maps progress onto the five authored route stages, so the assertion has
  // to name those five - the count the game can actually produce - or it asserts a constant the
  // game no longer uses and fails the moment the constant stops being the answer.
  const districts = levelCountFor("alexandria-taxi");
  assert.equal(districts, 5, "the taxi runs one district per authored route stage");
  assert.equal(rideDistrict(0), 0);
  assert.equal(rideDistrict(0.5), Math.floor(districts / 2));
  assert.equal(rideDistrict(1), districts - 1);
  assert.ok(rideDistrict(1.4) <= districts - 1, "progress past the end stays on the last district");
});

test("there are always more stops than the target, so missing one is recoverable", () => {
  for (const difficulty of DIFFICULTIES) {
    const plan = getRidePlan(difficulty);
    for (const seed of [1, 7, 31, 977, 12345]) {
      const stops = passengerStops(plan, seed);
      assert.ok(stops.length >= plan.targetPassengers + 1, `${difficulty}/${seed} needs spare stops`);
      assert.ok(stops.every(stop => stop.at < plan.goalDistance), "no stop sits past the end of the route");
      const lanes = new Set(stops.map(stop => stop.lane));
      assert.ok(lanes.size > 1, "stops use both kerbs, so steering matters");
      for (const stop of stops) assert.ok(stop.side === (stop.lane === 2 ? "right" : "left"));
      const ordered = stops.every((stop, index) => index === 0 || stop.at > stops[index - 1].at);
      assert.ok(ordered, "stops arrive in route order");
    }
  }
});

test("a hazard never waits in the same lane as a stop at the same moment", () => {
  for (const difficulty of DIFFICULTIES) {
    const plan = getRidePlan(difficulty);
    const stops = passengerStops(plan, 31);
    const hazards = hazardsFor(plan, 31, stops);
    assert.ok(hazards.length > 0);
    for (const hazard of hazards) {
      assert.ok(hazard.at < plan.goalDistance - 60);
      const clash = stops.some(stop => Math.abs(stop.at - hazard.at) < 30 && stop.lane === hazard.lane);
      assert.equal(clash, false, "arriving at a passenger must never be a trap");
    }
  }
});

test("the same seed gives the same route, so a ride is reproducible", () => {
  const plan = getRidePlan("normal");
  assert.deepEqual(passengerStops(plan, 99), passengerStops(plan, 99));
  assert.notDeepEqual(passengerStops(plan, 99), passengerStops(plan, 100));
});

test("a ride is won by delivering, lost by running out of tries or of road", () => {
  const plan = getRidePlan("normal");
  assert.equal(rideOutcome({ delivered: 0, hearts: 3, travelled: 0, plan }), "driving");
  assert.equal(rideOutcome({ delivered: plan.targetPassengers, hearts: 1, travelled: 10, plan }), "won");
  assert.equal(rideOutcome({ delivered: 0, hearts: 0, travelled: 10, plan }), "lost-hearts");
  assert.equal(rideOutcome({ delivered: 1, hearts: 3, travelled: plan.goalDistance, plan }), "lost-time");
  assert.equal(
    rideOutcome({ delivered: plan.targetPassengers, hearts: 0, travelled: 10, plan }),
    "lost-hearts",
    "losing every try ends the ride even on the winning passenger",
  );
});

test("the score pays distance, fares and the tries that are left", () => {
  assert.equal(rideScore({ fares: 0, travelled: 0, hearts: 3 }), 75);
  assert.equal(rideScore({ fares: 300, travelled: 100, hearts: 2 }), 550);
  assert.ok(rideScore({ fares: 300, travelled: 100, hearts: 3 }) > rideScore({ fares: 300, travelled: 100, hearts: 1 }));
  assert.equal(rideScore({ fares: -500, travelled: 0, hearts: 0 }), 0, "the score never goes negative");
});

test("lanes and the kerbs line up with the 3D road", () => {
  assert.equal(TAXI_LANES, 3);
  assert.equal(laneCentre(0), -TAXI_LANE_WIDTH);
  assert.equal(laneCentre(1), 0);
  assert.equal(laneCentre(2), TAXI_LANE_WIDTH);
  assert.equal(laneForX(-3.4), 0);
  assert.equal(laneForX(0.2), 1);
  assert.equal(laneForX(3.6), 2);
  assert.equal(laneForX(-40), 0, "a position off the road clamps to the left kerb lane");
  assert.equal(laneForX(40), 2);
});

test("the route runs west to east, one named landmark per stage", () => {
  assert.equal(ROUTE_STAGES.length, 5);
  assert.deepEqual(
    ROUTE_STAGES.map(stage => stage.id),
    ["qaitbay", "library", "raml", "stanley", "sidi-bishr"],
  );
  const names = new Set(ROUTE_STAGES.map(stage => stage.nameAr));
  assert.equal(names.size, 5, "no two stages share a landmark");
  for (const stage of ROUTE_STAGES) {
    assert.ok(stage.nameAr.length > 2 && stage.nameEn.length > 2);
    assert.ok(stage.streets.length >= 1, "every stage carries a real street plate");
    assert.ok(stage.askAr.includes("ودّيني"), "the passenger asks for a place");
  }
  const plates = ROUTE_STAGES.flatMap(stage => stage.streets.map(street => street.ar));
  for (const street of ["طريق الكورنيش", "صفية زغلول", "النبي دانيال", "ميدان سعد زغلول"]) {
    assert.ok(plates.includes(street), `the owner named ${street} and it has to be in the world`);
  }
});

test("stage centres sit inside their stage, and a position maps back to it", () => {
  for (const difficulty of DIFFICULTIES) {
    const plan = getRidePlan(difficulty);
    for (let index = 0; index < plan.stageCount; index += 1) {
      const centre = stageCentre(index, plan);
      assert.equal(stageAt(centre, plan), index);
      assert.ok(centre > (plan.goalDistance * index) / plan.stageCount);
      assert.ok(centre < (plan.goalDistance * (index + 1)) / plan.stageCount);
    }
  }
});

test("every passenger is going to a landmark ahead of them, inside the route", () => {
  for (const difficulty of DIFFICULTIES) {
    const plan = getRidePlan(difficulty);
    for (const seed of [1, 31, 3939, 5893]) {
      for (const stop of passengerStops(plan, seed)) {
        assert.ok(stop.destinationAt > stop.at, "the destination is always ahead of the pickup");
        assert.ok(stop.destinationAt <= plan.goalDistance);
        assert.ok(stop.destination >= 0 && stop.destination < plan.stageCount);
        const centre = stageCentre(stop.destination, plan);
        assert.ok(
          stop.destinationAt === centre || stop.destinationAt === plan.goalDistance,
          "the ride ends at that stage's landmark, or at the end of the Corniche",
        );
      }
    }
  }
});

test("a point inside another street's carriageway is rejected", () => {
  // The street the ride is on runs north, its carriageway 4.5 m either side.
  const own = { ax: 0, az: -50, bx: 0, bz: 50, halfWidth: 4.5 };
  // A crossing street runs parallel 6.1 m to the west, which is the shape that
  // was measured on the Corniche: the kerb spot sat 0.22 m from its centreline.
  const crossing = { ax: -6.1, az: -50, bx: -6.1, bz: 50, halfWidth: 4.5 };
  assert.equal(pointInCarriageway({ x: -6.1, z: 0 }, [crossing]), true, "the kerb spot is in the crossing street");
  assert.equal(pointInCarriageway({ x: -6.1, z: 0 }, [own]), false, "it is outside the street it belongs to");
  assert.equal(pointInCarriageway({ x: -6.1, z: 0 }, [own, crossing]), true, "and the crossing catches it");
  // Clear of both: past the crossing's far kerb.
  assert.equal(pointInCarriageway({ x: -10.7, z: 0 }, [own, crossing]), false, "past the far kerb is clear");
  // Past the end of the crossing's segment.
  assert.equal(pointInCarriageway({ x: -6.1, z: 60 }, [own, crossing]), false, "beyond the end of the crossing is clear");
  // Inclusive at exactly one half-width from the centreline.
  assert.equal(pointInCarriageway({ x: -4.5, z: 0 }, [own]), true, "exactly one half-width out is inside");
  assert.equal(pointInCarriageway({ x: -4.51, z: 0 }, [own]), false, "a centimetre past it is outside");
});
