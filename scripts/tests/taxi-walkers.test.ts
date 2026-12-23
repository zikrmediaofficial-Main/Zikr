/**
 * People off the carriageway, and a fare that is lost saying so.
 *
 * Two defects, both measured on the deployed build rather than guessed at:
 *
 * 1. A walker was placed at ±(its own road's half width + 1.3 m) from its own
 *    centre-line, so at a junction a person standing correctly on their own
 *    pavement stood inside the other street's carriageway. The car passed within
 *    reach of another road's walker line on 5 of 20 samples on the spawn stretch
 *    and billed 20 person contacts in 23.24 m. The rule is now a test against
 *    every drivable road, and this file proves the test rejects the junction
 *    position, keeps the ordinary pavement, and is used both when the street is
 *    populated and when a walker walks along it.
 *
 * 2. A fare nobody boarded spent its slot in silence: the shift went 1/8 to 3/8
 *    with الحصيلة at 0 and nothing on screen. The panel now carries the fact
 *    until somebody gets in the cab.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  PERSON_KERB_CLEARANCE,
  carriagewayUnder,
  distanceToRoad,
  roadsNear,
} from "../../src/lib/games/taxi-walkers";
import { RamlShift } from "../../src/features/kids/components/games/taxi/raml/passengers";
import type { ResolvedPlace } from "../../src/features/kids/components/games/taxi/raml/places";

type Road = { p: Array<[number, number]>; w: number; n?: string };

/** A street running north, 6 m wide, from z = -60 to z = 60. */
const north: Road = { p: [[0, -60], [0, 60]], w: 6, n: "شارع كنيسه الاقباط" };
/** A street crossing it at z = 0, 6.5 m wide, from x = -60 to x = 60. */
const east: Road = { p: [[-60, 0], [60, 0]], w: 6.5, n: "شارع النبي دانيال" };

test("a pavement on a street that runs alone is off every carriageway", () => {
  // 1.3 m beyond a 6 m kerb, 30 m up the street: the offset the walkers use.
  const x = 3 + 1.3;
  assert.equal(carriagewayUnder(x, 0, [north]), null);
  assert.equal(distanceToRoad(x, 0, north), 4.3);
});

test("a pavement that is really the crossing street's carriageway is rejected, and named", () => {
  // The same 4.3 m off the north street's centre-line, but at z = 0, where the
  // east street runs: 4.3 m from one centre-line and 0 m from the other.
  const found = carriagewayUnder(4.3, 0, [north, east]);
  assert.ok(found, "the junction position is inside a carriageway");
  assert.equal(found?.n, "شارع النبي دانيال", "and the street it is standing in is the crossing one");
});

test("the clearance is a distance, not a coin flip", () => {
  const half = east.w / 2;
  // Just inside the clearance: a body a taxi can still reach.
  assert.ok(carriagewayUnder(0, half + PERSON_KERB_CLEARANCE - 0.01, [east]), "0.01 m inside is on the road");
  // Just outside it.
  assert.equal(carriagewayUnder(0, half + PERSON_KERB_CLEARANCE + 0.01, [east]), null, "0.01 m outside is off it");
});

test("a walker's guards are the roads it could stand in, not the whole chunk", () => {
  const far: Road = { p: [[0, 400], [60, 400]], w: 8, n: "بعيد" };
  const guards = roadsNear(north, [north, east, far]);
  assert.ok(guards.includes(north), "its own street is in the set");
  assert.ok(guards.includes(east), "the crossing street is in the set");
  assert.equal(guards.includes(far), false, "a street 340 m away is not");
});

test("the spawner and the walker both ask the any-road question", () => {
  const scene = readFileSync("src/features/kids/components/games/taxi/raml/raml-scene.ts", "utf8");
  // Rejected when the street is populated...
  assert.match(scene, /if \(onCarriageway\(entry\.road, distance, offset\)\) continue;/, "the spawner does not reject");
  // ...and held at the corner when a walker walks along the pavement, so the
  // rejection is not undone one step later by the movement code.
  assert.match(scene, /carriagewayUnder\(ahead\.x \+ ax \* offset, ahead\.z \+ az \* offset, walker\.guards\)/);
  assert.match(scene, /actor\.distance = from;/);
  // The debug hook split, computed with that same test rather than a second one.
  assert.match(scene, /walkersOnCarriageway: inRoad\.length/);
  assert.match(scene, /walkersInView: walkersAhead\.length/);
  // And the per-contact position, so the junction hypothesis can be confirmed.
  assert.match(scene, /personContacts: this\.personContacts\.slice\(-10\)/);
});

/** A grid of places a hundred metres apart: the shift's rules do not depend on Raml. */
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

const still = (x: number, z: number) => ({ x, z, speed: 0, heading: 0, damage: 0 });
const rolling = (x: number, z: number, speed = 9) => ({ x, z, speed, heading: 0, damage: 0 });

test("a fare nobody boarded says so, and the notice outlives the toast", () => {
  const shift = new RamlShift({ places: grid(), start: { x: 0, z: 0 }, difficulty: "normal", seed: 11 });
  const fare = shift.current;
  assert.ok(fare, "a shift always has a fare in front of it");
  assert.equal(shift.view().notice, "", "nothing has been lost yet");

  // Seen at 20 m, then driven well past the point where the passenger reads it
  // as being left behind.
  shift.update(still(fare.pickup.x + 20, fare.pickup.z), 0.05);
  shift.update(rolling(fare.pickup.x + 90, fare.pickup.z), 0.05);

  const lost = shift.view();
  assert.equal(lost.missed, 1, "the lost fare is counted");
  assert.ok(lost.notice.includes(fare.pickup.ar), `the notice names the place: got "${lost.notice}"`);

  // Through the settle and into the next hail: the notice is still there, which
  // is the point - the toast is 2.6 s and the panel is not.
  for (let guard = 0; guard < 40 && shift.stage === "settling"; guard += 1) {
    shift.update(still(fare.pickup.x + 90, fare.pickup.z), 0.25);
  }
  assert.equal(shift.stage, "hailing", "the shift moved on to the next fare");
  const next = shift.view();
  assert.equal(next.fareNumber, 2, "the slot advanced by exactly one");
  assert.ok(next.notice.length > 0, "and the panel still says the last fare was lost");

  // Somebody gets in: the notice has done its job.
  const following = shift.current;
  assert.ok(following);
  shift.update(still(following.pickup.x, following.pickup.z), 0.05);
  assert.equal(shift.stage, "onboard", "stopping at the kerb takes the passenger");
  assert.equal(shift.view().notice, "", "the notice clears when a passenger boards");
});

test("the HUD draws the notice on the panel, not only as a toast", () => {
  const hud = readFileSync("src/features/kids/components/games/taxi/raml/raml-shift-hud.tsx", "utf8");
  assert.match(hud, /\{!report && view\.notice \? \(/, "the notice is drawn only while the shift runs");
  assert.match(hud, /\{view\.notice\}/, "and it is the shift's own words");
});
