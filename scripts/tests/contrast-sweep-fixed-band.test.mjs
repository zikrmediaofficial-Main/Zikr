// The fixed bottom tab bar paints a 95% opaque deep green over the last ~77px of every viewport.
// An element under it was measured against the bar instead of its own surface, which is how a
// cream tab label became "the background" of every paragraph in the bottom of a slice and how
// /offline-library was reported as 74 elements with failures when it has none.
//
// An element in either fixed band is not skipped: the sweep scrolls it above the band and reads
// it there, so the bottom of a page is still measured. These cases pin the geometry rule that
// decides when an element must be moved before it is read.

import assert from "node:assert/strict";

import { isMeasurableInPlace } from "../contrast-pixels.mjs";

const viewport = 900;

// An element in the middle of the viewport is read where it stands.
assert.equal(
  isMeasurableInPlace({ top: 200, bottom: 260, viewportHeight: viewport, topBand: 100, bottomBand: 90 }),
  true,
  "an element between the two bands is measured in place",
);

// Under the fixed bottom bar: must be moved, because the bar is what would be measured.
assert.equal(
  isMeasurableInPlace({ top: 840, bottom: 880, viewportHeight: viewport, topBand: 100, bottomBand: 90 }),
  false,
  "an element under the bottom bar must be scrolled above it first",
);

// Partly under the bottom bar, the same: its lower half would be the bar.
assert.equal(
  isMeasurableInPlace({ top: 800, bottom: 815, viewportHeight: viewport, topBand: 0, bottomBand: 90 }),
  false,
  "an element whose bottom edge crosses into the bar must be moved",
);

// Exactly at the edge of the band is measurable, so the rule does not eat a pixel more than it must.
assert.equal(
  isMeasurableInPlace({ top: 700, bottom: 810, viewportHeight: viewport, topBand: 0, bottomBand: 90 }),
  true,
  "an element ending exactly at the band edge is measured in place",
);

// Under the sticky header: the same rule, at the other end.
assert.equal(
  isMeasurableInPlace({ top: 10, bottom: 40, viewportHeight: viewport, topBand: 100, bottomBand: 90 }),
  false,
  "an element under the header must be moved before it is read",
);

// No bands declared means the whole viewport is readable.
assert.equal(
  isMeasurableInPlace({ top: 0, bottom: 899, viewportHeight: viewport }),
  true,
  "with no bands the whole viewport is measurable",
);

// Nonsense geometry is not measured, so a broken rect cannot be counted as a pass.
assert.equal(isMeasurableInPlace({ top: Number.NaN, bottom: 40, viewportHeight: viewport }), false, "a non-numeric top is not measured");

console.log("contrast sweep fixed band contract passed");
