/**
 * The taxi shift's rules, without a browser.
 *
 * A fare is a state machine - a passenger hails, is taken, is carried, is set
 * down - and every way it can go wrong is a rule: patience, driving off before
 * the pickup, standing still with somebody in the cab, a wall taken at speed, a
 * clock run past the point where the passenger gives up. A rule that is only
 * checked by playing is a rule nobody checks, so this drives the real engine
 * with a sample per step and reads the events it produces.
 */
import assert from "node:assert/strict";

import {
  PICKUP_RADIUS,
  RamlShift,
  SHIFT_RULES,
  planFares,
  planOf,
} from "../../src/features/kids/components/games/taxi/raml/passengers";
import { fareFor } from "../../src/lib/games/taxi-loop";
import type { ResolvedPlace } from "../../src/features/kids/components/games/taxi/raml/places";

/** A grid of places a hundred metres apart: the rules do not depend on Raml. */
function grid(): ResolvedPlace[] {
  const places: ResolvedPlace[] = [];
  let index = 0;
  for (let x = -200; x <= 200; x += 100) {
    for (let z = -200; z <= 200; z += 100) {
      index += 1;
      places.push({ id: `p${index}`, ar: `مكان ${index}`, kind: "street", x, z, street: "شارع", kerb: 0 });
    }
  }
  return places;
}

const still = (x: number, z: number, damage = 0) => ({ x, z, speed: 0, heading: 0, damage });
const rolling = (x: number, z: number, speed = 9, damage = 0) => ({ x, z, speed, heading: 0, damage });

/** Board, drive, arrive, settle: one fare from the state machine's point of view. */
function completeFare(shift: RamlShift) {
  const fare = shift.current;
  assert.ok(fare, "a shift always has a fare in front of it");
  shift.update(still(fare.pickup.x, fare.pickup.z), 0.05);
  assert.equal(shift.stage, "onboard", "stopping at the kerb takes the passenger");
  for (let step = 1; step <= 8; step += 1) {
    const t = step / 8;
    shift.update(rolling(fare.pickup.x + (fare.dropoff.x - fare.pickup.x) * t, fare.pickup.z + (fare.dropoff.z - fare.pickup.z) * t), 0.5);
  }
  shift.update(still(fare.dropoff.x, fare.dropoff.z), 0.05);
  // Through a function, because the assert above narrows the getter's type and a
  // state machine is exactly the thing that changes it again.
  const settling = () => shift.stage === "settling";
  for (let guard = 0; guard < 20 && settling(); guard += 1) {
    shift.update(still(fare.dropoff.x, fare.dropoff.z), 0.25);
  }
}

// --- the plan -----------------------------------------------------------------------------

{
  const places = grid();
  const fares = planFares(places, { x: 0, z: 0 }, SHIFT_RULES.normal, 11);
  assert.equal(fares.length, SHIFT_RULES.normal.fares, "a normal shift hands out ten fares");

  for (const fare of fares) {
    const leg = Math.hypot(fare.pickup.x - fare.dropoff.x, fare.pickup.z - fare.dropoff.z);
    assert.notEqual(fare.pickup.id, fare.dropoff.id, "a fare never starts and ends in one place");
    assert.ok(leg >= SHIFT_RULES.normal.minLeg - 0.001, `a fare is at least ${SHIFT_RULES.normal.minLeg} m: got ${leg}`);
    assert.ok(leg <= SHIFT_RULES.normal.maxLeg + 0.001, `a fare is at most ${SHIFT_RULES.normal.maxLeg} m: got ${leg}`);
    assert.ok(fare.mission.budget > 25, "every fare has time to be driven");
  }

  const plan = planOf(fares, "normal");
  assert.ok(plan.target > 0, "a shift asks for money");
  assert.equal(plan.target % 10, 0, "the target is a round number a player can hold in their head");
  assert.ok(plan.target < plan.fares * 400, "the target is a fraction of the fares, not their sum");

  const easy = planOf(planFares(places, { x: 0, z: 0 }, SHIFT_RULES.easy, 11), "easy");
  const hard = planOf(planFares(places, { x: 0, z: 0 }, SHIFT_RULES.hard, 11), "hard");
  assert.ok(easy.fares < hard.fares, "hard asks for more fares");
  assert.ok(hard.target > easy.target, "hard asks for more money");
}

// --- a fare, end to end -------------------------------------------------------------------

{
  const shift = new RamlShift({ places: grid(), start: { x: 350, z: 350, heading: 0 }, difficulty: "easy", seed: 5 });
  assert.ok(shift.ready);
  const fare = shift.current;
  assert.ok(fare);
  assert.equal(shift.stage, "hailing");

  const boarded = shift.update(still(fare.pickup.x, fare.pickup.z), 0.05);
  assert.ok(boarded.some((event) => event.kind === "board"), "stopping at the kerb produces a boarding");
  assert.match(boarded.find((event) => event.kind === "board")!.textAr, /ودّيه/);

  // The meter runs while somebody is in the cab, and the tip it carries shrinks
  // as the clock passes what the passenger expected.
  for (let step = 0; step < 12; step += 1) {
    shift.update(rolling(fare.pickup.x + step * 3, fare.pickup.z), 0.25);
  }
  const running = shift.view();
  assert.ok(running.meter > 0, "the meter is running");
  assert.ok(running.tip >= 0, "a tip is never negative");
  assert.ok(running.distance > 0, "the HUD has a distance to the drop-off");

  const paid = shift.update(still(fare.dropoff.x, fare.dropoff.z), 0.05);
  const payment = paid.find((event) => event.kind === "pay");
  assert.ok(payment, "arriving and stopping settles the fare");
  assert.ok((payment!.amount ?? 0) > 0, "a delivered fare pays");
  const after = shift.view();
  assert.equal(after.delivered, 1);
  assert.equal(after.missed, 0);
  assert.ok(after.cash > 0, "the money is in the till");
}

// --- the intended technique: rolling through the ring, not parking on it -----------------

{
  const shift = new RamlShift({ places: grid(), start: { x: 350, z: 350, heading: 0 }, difficulty: "normal", seed: 5 });
  const fare = shift.current!;
  // A car crossing the kerb at 5 m/s - 18 km/h, a held thumb easing off - is
  // inside the ring and slow. This is the way a phone player takes a fare, so it
  // is the case the numbers have to allow.
  const events = shift.update(rolling(fare.pickup.x - 10, fare.pickup.z, 5), 0.05);
  assert.ok(events.some((event) => event.kind === "board"), "a car rolling through the ring at 18 km/h takes the passenger");
  assert.equal(shift.stage, "onboard");
  assert.ok(shift.view().speed > 0, "the HUD is told the speed, because it is the only speedometer there is");
}

// --- failure: the passenger gives up waiting ----------------------------------------------

{
  const shift = new RamlShift({ places: grid(), start: { x: 350, z: 350, heading: 0 }, difficulty: "easy", seed: 5 });
  const events = [];
  for (let step = 0; step < 400 && shift.stage === "hailing"; step += 1) {
    events.push(...shift.update(still(350, 350), 0.5));
  }
  assert.ok(events.some((event) => event.kind === "lost"), "patience that runs out loses the fare");
  assert.equal(shift.view().missed, 1);
  assert.equal(shift.view().delivered, 0);
}

// --- failure: the taxi is seen, then drives off before the pickup -------------------------

{
  const shift = new RamlShift({ places: grid(), start: { x: 350, z: 350, heading: 0 }, difficulty: "normal", seed: 5 });
  const fare = shift.current!;
  // Seen: inside the passenger's sight of the cab, but not stopped at the kerb.
  shift.update(rolling(fare.pickup.x + PICKUP_RADIUS + 6, fare.pickup.z, 8), 0.05);
  assert.equal(shift.stage, "hailing", "driving past without stopping does not take the fare");
  const events = shift.update(rolling(fare.pickup.x + 120, fare.pickup.z, 12), 0.05);
  assert.ok(events.some((event) => event.kind === "lost"), "driving away after being seen loses the fare");
  assert.equal(shift.view().missed, 1);
}

// --- failure: too slow, and the passenger pays half --------------------------------------

{
  const shift = new RamlShift({ places: grid(), start: { x: 350, z: 350, heading: 0 }, difficulty: "normal", seed: 5 });
  const fare = shift.current!;
  shift.update(still(fare.pickup.x, fare.pickup.z), 0.05);
  const late = [];
  for (let step = 0; step < 2000 && shift.stage === "onboard"; step += 1) {
    late.push(...shift.update(rolling(fare.pickup.x + step * 0.2, fare.pickup.z, 6), 0.5));
  }
  const event = late.find((entry) => entry.kind === "late");
  assert.ok(event, "a fare driven far past its budget ends late");
  assert.ok((event!.amount ?? 0) > 0, "a late fare still pays something");
  assert.equal(shift.view().missed, 1, "a late fare counts as missed");
}

// --- failure: standing still with a passenger aboard ------------------------------------

{
  const shift = new RamlShift({ places: grid(), start: { x: 350, z: 350, heading: 0 }, difficulty: "easy", seed: 5 });
  const fare = shift.current!;
  shift.update(still(fare.pickup.x, fare.pickup.z), 0.05);
  const away = { x: fare.pickup.x + 40, z: fare.pickup.z };
  const events = [];
  for (let step = 0; step < 200 && shift.stage === "onboard"; step += 1) {
    events.push(...shift.update(still(away.x, away.z), 0.5));
  }
  assert.ok(events.some((event) => event.kind === "quit"), "a passenger left standing gets out");
  assert.equal(shift.view().missed, 1);
}

// --- failure: a wall taken at speed -------------------------------------------------------

{
  const shift = new RamlShift({ places: grid(), start: { x: 350, z: 350, heading: 0 }, difficulty: "normal", seed: 5 });
  const fare = shift.current!;
  shift.update(still(fare.pickup.x, fare.pickup.z), 0.05);
  const events = shift.update(rolling(fare.pickup.x + 5, fare.pickup.z, 6, SHIFT_RULES.normal.roughLimit + 5), 0.05);
  assert.ok(events.some((event) => event.kind === "rough"), "a rough fare makes the passenger ask to get out");
  assert.equal(shift.view().missed, 1);
}

// --- the shift, all the way to its report -------------------------------------------------

{
  const shift = new RamlShift({ places: grid(), start: { x: 350, z: 350, heading: 0 }, difficulty: "easy", seed: 9 });
  const total = shift.plan.fares;
  for (let fare = 0; fare < total && !shift.over; fare += 1) completeFare(shift);

  assert.ok(shift.over, "the shift ends after its last fare");
  const report = shift.view().report;
  assert.ok(report, "the shift reports");
  assert.equal(report!.delivered + report!.missed, total, "every fare is accounted for");
  assert.equal(report!.delivered, total, "a fare driven properly is delivered");
  assert.equal(report!.missed, 0);
  assert.ok(report!.cash > 0);
  assert.equal(report!.success, report!.cash >= report!.target);
  assert.ok(report!.stars >= 0 && report!.stars <= 3);
  assert.ok(report!.seconds > 0, "the report says how long the shift took");
}

// --- a target nobody reached is a failed shift -------------------------------------------

{
  const shift = new RamlShift({ places: grid(), start: { x: 350, z: 350, heading: 0 }, difficulty: "hard", seed: 4 });
  for (let step = 0; step < 8000 && !shift.over; step += 1) {
    shift.update(still(350, 350), 1);
  }
  const report = shift.view().report;
  assert.ok(report, "an empty shift still reports");
  assert.equal(report!.delivered, 0);
  assert.equal(report!.success, false, "no fares is not a success");
  assert.equal(report!.stars, 0);
}

console.log("taxi raml shift: ok");

// --- the workshop bill is charged at the end of the shift, not at every fare ---------------

{
  const shift = new RamlShift({ places: grid(), start: { x: 350, z: 350, heading: 0 }, difficulty: "normal", seed: 5 });
  const fare = shift.current!;
  shift.update(still(fare.pickup.x, fare.pickup.z), 0.05);
  assert.equal(shift.stage, "onboard");

  // A fare that takes damage on the way, below the limit that makes the
  // passenger get out: the kind of knocks a first shift collects. Sixteen points
  // is under the 24 a normal fare tolerates.
  const knocks = 2;
  for (let step = 1; step <= 8; step += 1) {
    const t = step / 8;
    shift.update(
      rolling(
        fare.pickup.x + (fare.dropoff.x - fare.pickup.x) * t,
        fare.pickup.z + (fare.dropoff.z - fare.pickup.z) * t,
        9,
        step * knocks,
      ),
      0.5,
    );
  }
  shift.update(still(fare.dropoff.x, fare.dropoff.z, 8 * knocks), 0.05);
  // Through a function, because the assert above narrows the getter's type and a
  // state machine is exactly the thing that changes it again. `settling` is
  // reached: pay() sets it and next() leaves it, which the live build shows as
  // the shift counter moving from 1/8 to 2/8.
  const settling = () => shift.stage === "settling";
  for (let guard = 0; guard < 20 && settling(); guard += 1) {
    shift.update(still(fare.dropoff.x, fare.dropoff.z, 8 * knocks), 0.25);
  }

  // The fare is in the till in full: no repair has been taken out of it.
  const after = shift.view();
  assert.equal(after.delivered, 1);
  assert.ok(after.cash > 0, "the fare paid at the kerb is not eaten by the workshop");
  assert.equal(after.taken, after.cash, "before the shift ends, takings and cash are the same money");

  // The bill is known while the shift runs, and charged once at the end.
  const pending = after.repairs;
  assert.ok(pending > 0, "the damage the shift took is priced at the game's own rate");
  assert.equal(pending, Math.round(8 * knocks * 11), "repairs are 11 per point of damage");

  for (let step = 0; step < 8000 && !shift.over; step += 1) {
    shift.update(still(fare.dropoff.x, fare.dropoff.z, 8 * knocks), 1);
  }
  const report = shift.view().report;
  assert.ok(report, "the shift still reports");
  assert.equal(report!.taken, after.taken, "the takings are what the fares paid");
  assert.equal(report!.repairs, pending, "the bill is the same money it was while the shift ran");
  assert.equal(report!.cash, report!.taken - report!.repairs, "what is left is takings minus the bill");
  assert.equal(report!.success, report!.cash >= report!.target, "success is judged on what is left");
}

// --- the meter counts up while the passenger is aboard ------------------------------------

{
  const shift = new RamlShift({ places: grid(), start: { x: 350, z: 350, heading: 0 }, difficulty: "easy", seed: 5 });
  const fare = shift.current!;
  shift.update(still(fare.pickup.x, fare.pickup.z), 0.05);
  const start = shift.view().meter;

  const readings: number[] = [start];
  for (let step = 1; step <= 10; step += 1) {
    const t = (step / 10) * 0.9;
    shift.update(
      rolling(fare.pickup.x + (fare.dropoff.x - fare.pickup.x) * t, fare.pickup.z + (fare.dropoff.z - fare.pickup.z) * t),
      0.5,
    );
    readings.push(shift.view().meter);
  }

  assert.ok(readings[0] > 0, "the meter reads the flag fall as soon as the door shuts");
  assert.ok(readings[readings.length - 1] > readings[0], "the meter counts up as the car drives");
  for (let index = 1; index < readings.length; index += 1) {
    assert.ok(readings[index] >= readings[index - 1], "the meter never counts down while the passenger is aboard");
  }
  // It stops at the fare's own base rather than running past it: the fare is
  // still priced on the trip the passenger asked for.
  const quote = fareFor(fare.mission, 0, fare.family);
  assert.ok(shift.view().meter <= quote.base, "the meter stops at the fare's base, not above it");
}
