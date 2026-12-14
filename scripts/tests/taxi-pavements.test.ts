import assert from "node:assert/strict";
import test from "node:test";

import {
  convexPolygonsOverlap,
  pavementsOnCarriageways,
  pavementQuad,
} from "../../src/lib/games/taxi-pavements";

test("a pavement is where the builder puts it, on the side it is asked for", () => {
  // A street running north with a 4.5 m half-width and a 4.2 m pavement.
  const quad = pavementQuad(0, -50, 0, 50, 4.5, 4.2, 1);
  // Side 1 turns the edge direction a quarter turn: the pavement is at negative x.
  assert.equal(quad[0].x, 0);
  assert.equal(quad[1].x, 0);
  assert.equal(Math.round(quad[2].x * 10) / 10, -4.2);
  assert.equal(Math.round(quad[3].x * 10) / 10, -4.2);
  assert.equal(quad[0].z, -50);
  assert.equal(quad[1].z, 50);
});

test("overlap is detected between crossing rectangles and not between neighbours", () => {
  const a = [
    { x: 0, z: 0 },
    { x: 10, z: 0 },
    { x: 10, z: 4 },
    { x: 0, z: 4 },
  ];
  const overlapping = [
    { x: 5, z: -2 },
    { x: 15, z: -2 },
    { x: 15, z: 2 },
    { x: 5, z: 2 },
  ];
  const apart = [
    { x: 0, z: 10 },
    { x: 10, z: 10 },
    { x: 10, z: 14 },
    { x: 0, z: 14 },
  ];
  assert.equal(convexPolygonsOverlap(a, overlapping), true);
  assert.equal(convexPolygonsOverlap(a, apart), false);
});

test("a street on its own has no pavement on a carriageway", () => {
  const edges = [{ a: { x: 0, z: -50 }, b: { x: 0, z: 50 }, halfWidth: 4.5 }];
  assert.deepEqual(pavementsOnCarriageways(edges, 4.2), []);
});

test("a crossing street's pavement lying on the first street's road is reported", () => {
  // Street one runs north; street two runs east 6.1 m away, which is the shape
  // measured on the Corniche. Street two's near pavement starts at its own kerb
  // line and reaches 4.2 m further out, straight across street one's road.
  const edges = [
    { a: { x: 0, z: -50 }, b: { x: 0, z: 50 }, halfWidth: 4.5 },
    { a: { x: -50, z: -6.1 }, b: { x: 50, z: -6.1 }, halfWidth: 4.5 },
  ];
  const found = pavementsOnCarriageswaysSafe(edges);
  assert.ok(found.length > 0, "the crossing pavement on the carriageway is found");
});

function pavementsOnCarriageswaysSafe(edges: Array<{ a: { x: number; z: number }; b: { x: number; z: number }; halfWidth: number }>) {
  return pavementsOnCarriageways(edges, 4.2);
}
