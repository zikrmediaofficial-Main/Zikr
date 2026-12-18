import assert from "node:assert/strict";
import test from "node:test";

import chunk from "../../src/features/kids/components/games/taxi/raml/raml.json";
import { resolvePlaces } from "../../src/features/kids/components/games/taxi/raml/places";
import { RamlShift } from "../../src/features/kids/components/games/taxi/raml/passengers";
import { routeBetween, buildPlaces } from "../../src/features/kids/components/games/taxi/raml/raml-places";
import type { RamlChunk } from "../../src/features/kids/components/games/taxi/raml/raml-drive";

/**
 * The arrow points along the roads.
 *
 * A crow line looks like guidance and is not: on the play test the arrow read
 * 0.6 degrees, straight ahead, and straight ahead was the facade the car was
 * nosed into. The map already answers the right question (`routeBetween`); this
 * pins down that the arrow asks it.
 */

const c = chunk as unknown as RamlChunk;

test("the map's route disagrees with the crow line, which is why the arrow has to ask", () => {
  const places = buildPlaces(c);
  let differed = 0;
  for (let i = 0; i < places.length; i += 1) {
    for (let j = 0; j < places.length; j += 1) {
      if (i === j) continue;
      const a = places[i];
      const b = places[j];
      const route = routeBetween(c, a, b);
      if (!route.points.length) continue;
      const [fx, fz] = route.points[route.points.length - 1];
      const alongRoads = Math.atan2(fz - a.z, fx - a.x);
      const crow = Math.atan2(b.z - a.z, b.x - a.x);
      let delta = Math.abs(alongRoads - crow);
      while (delta > Math.PI) delta = Math.abs(delta - Math.PI * 2);
      if (delta > (20 * Math.PI) / 180) differed += 1;
    }
  }
  assert.ok(differed > 0, `some pairs point a different way along the roads than across the map (${differed} did)`);
});

test("the shift's arrow takes the road bearing when the map offers one", () => {
  const places = resolvePlaces(c);
  assert.ok(places.length >= 3, "the map has places");
  const shift = new RamlShift({
    places,
    start: { x: places[0].x, z: places[0].z, heading: 0 },
    difficulty: "normal",
    seed: 7,
    routeBearing: () => 0.5,
  });
  assert.ok(shift.ready);
  assert.equal(shift.view().bearing, 0.5, "the arrow uses the route, not the crow line");
});

test("without a route the arrow still answers, with the crow line", () => {
  const places = resolvePlaces(c);
  const shift = new RamlShift({ places, start: { x: places[0].x, z: places[0].z, heading: 0 }, difficulty: "normal", seed: 7 });
  const view = shift.view();
  assert.equal(typeof view.bearing, "number");
  assert.ok(Number.isFinite(view.bearing));
});
