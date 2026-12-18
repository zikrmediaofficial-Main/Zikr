// A colour that covers a sliver of a box is not the surface the element sits on.
//
// On 2026-12-17 the /en/hadith "Go to search" button - cream on a deep green fill, 12px radius -
// was reported as cream on rgb(228,225,218) at 1.14:1 with a coverage of 0.03, and it held the
// whole deploy path red. The button measures 7.95:1 in the browser. The sweep had picked the light
// card showing through the rounded corners, because the dominant colour was glyph-contaminated and
// the fallback took the most common colour far from the ink - which was that sliver.
//
// So: a chosen surface under a quarter of the box is refused as unverified, not turned into a
// failure. This test builds both boxes and checks the boundary.

import assert from "node:assert/strict";
import { PNG } from "pngjs";
import test from "node:test";
import { SURFACE_COVERAGE_FLOOR, measureBox } from "../contrast-pixels.mjs";

const BOX = { x: 0, y: 0, w: 40, h: 20 };

function png(colors) {
  const image = new PNG({ width: BOX.w, height: BOX.h });
  let index = 0;
  for (let y = 0; y < BOX.h; y++) {
    for (let x = 0; x < BOX.w; x++) {
      const [r, g, b] = colors[index++] ?? [0, 0, 0];
      const offset = (BOX.w * y + x) << 2;
      image.data[offset] = r;
      image.data[offset + 1] = g;
      image.data[offset + 2] = b;
      image.data[offset + 3] = 255;
    }
  }
  return image;
}

const CREAM = [245, 239, 229];
const GREEN = [14, 75, 69];
const CARD = [228, 225, 218];

test("a box that is mostly one surface is measured against it", () => {
  const colors = [];
  for (let i = 0; i < BOX.w * BOX.h; i++) colors.push(i % 9 === 0 ? CREAM : GREEN);
  const sample = measureBox(png(colors), BOX, CREAM);
  assert.deepEqual(sample.bg, GREEN, "the fill the button paints must be the surface, not the glyphs");
  assert.equal(sample.lowCoverage, false);
  assert.ok(sample.ratio > 4.5, `cream on the deep green fill must clear the floor, got ${sample.ratio}`);
});

test("a surface that covers a sliver of the box is refused, not reported as a failure", () => {
  // A box of glyph blends that are almost the ink itself, with the card visible only at the
  // rounded corners. The dominant colour is ink-contaminated, so the sweep falls back to the most
  // common colour far from the ink - and that is the corner sliver, which is not a surface.
  const colors = [];
  for (let i = 0; i < BOX.w * BOX.h; i++) {
    if (i % 20 === 0) colors.push(CARD);
    else if (i % 20 === 1) colors.push(CREAM);
    else colors.push([240, 235, 225]);
  }
  const sample = measureBox(png(colors), BOX, CREAM);
  assert.ok(sample.coverage < SURFACE_COVERAGE_FLOOR, `the sliver must be under the floor, got ${sample.coverage}`);
  assert.equal(sample.lowCoverage, true, "a sliver surface must be flagged so the sweep can refuse it");
});

test("the floor keeps the genuine low-coverage surface and refuses the corner sliver", () => {
  assert.equal(SURFACE_COVERAGE_FLOOR, 0.1);
  // The 2026-12-15 card: a 15% surface under a 70% glyph blend, which must still be measured.
  const colors = [];
  for (let i = 0; i < BOX.w * BOX.h; i++) {
    if (i % 20 < 3) colors.push([22, 61, 54]);
    else colors.push([161, 155, 129]);
  }
  const sample = measureBox(png(colors), BOX, [230, 215, 179]);
  assert.equal(sample.lowCoverage, false, "a 15% surface is a surface and must not be refused");
});
