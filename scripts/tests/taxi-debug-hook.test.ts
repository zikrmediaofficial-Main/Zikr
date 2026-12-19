/**
 * The measurement surface must not be a behaviour change.
 *
 * The whole point of ?debug=1 is that production can be measured without
 * altering it: a flag that quietly changes the game would corrupt exactly the
 * numbers it exists to produce. So the gate is tested by its own rules - the
 * flag absent means nothing is attached and nothing is called, the flag present
 * means exactly four functions that call through to the scene, and the one
 * call site is asserted to pass the page's own query string rather than a
 * constant.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { attachDebugHook } from "../../src/features/kids/components/games/taxi/raml/raml-debug";

const GAME = "src/features/kids/components/games/taxi/alexandria-taxi-raml.tsx";

function fakeScene() {
  const calls: string[] = [];
  return {
    calls,
    scene: {
      snapshot: () => {
        calls.push("snapshot");
        return { speed: 12, street: "طريق الجيش" };
      },
      collisionStats: () => {
        calls.push("collisionStats");
        return { carHits: 2, personHits: 0 };
      },
      cost: () => {
        calls.push("cost");
        return { calls: 61, triangles: 1_092_136 };
      },
      streetReport: (range?: number) => {
        calls.push("streetReport:" + String(range));
        return { cars: 4, walkers: 9, carsAhead: [{ ahead: 31 }], walkersAhead: [] };
      },
    },
  };
}

// Without the flag, or with anything that is not exactly debug=1: nothing happens.
for (const search of ["", "?", "?x=1", "?debug=0", "?debug=10", "?debug", "?debug="]) {
  const target: { __taxi?: unknown } = {};
  const { calls, scene } = fakeScene();
  assert.equal(attachDebugHook(scene, search, target), false, `attached on "${search}"`);
  assert.equal("__taxi" in target, false, `left an object behind on "${search}"`);
  assert.deepEqual(calls, [], `called into the scene on "${search}"`);
}

// With it: three functions, and each one calls the scene's own method.
const target: { __taxi?: Record<string, (arg?: number) => unknown> } = {};
const { calls, scene } = fakeScene();
assert.equal(attachDebugHook(scene, "?debug=1", target), true);
assert.deepEqual(Object.keys(target.__taxi ?? {}).sort(), ["collisionStats", "cost", "snapshot", "street"]);
assert.deepEqual(target.__taxi?.snapshot(), { speed: 12, street: "طريق الجيش" });
assert.deepEqual(target.__taxi?.collisionStats(), { carHits: 2, personHits: 0 });
assert.deepEqual(target.__taxi?.cost(), { calls: 61, triangles: 1_092_136 });
assert.deepEqual(target.__taxi?.street(60), { cars: 4, walkers: 9, carsAhead: [{ ahead: 31 }], walkersAhead: [] });
assert.deepEqual(calls, ["snapshot", "collisionStats", "cost", "streetReport:60"]);

// It also works when the flag rides along with other parameters.
const withOthers: { __taxi?: unknown } = {};
assert.equal(attachDebugHook(fakeScene().scene, "?a=1&debug=1&b=2", withOthers), true);

// And the call site passes the page's query string, not a literal.
const source = readFileSync(GAME, "utf8");
assert.match(source, /attachDebugHook\(scene, window\.location\.search\)/, "the call site does not pass the page's query string");
