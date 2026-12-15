// A ratio is only a fact about an element when the ink and the surface come from the same box.
//
// On 2026-12-15 the deploy net recorded the /en/prophets badge at 1.49:1: ink rgb(225,203,156),
// the correct gold, against surface rgb(251,247,239), the page paper. The element sits on a dark
// gradient card and measures 7.04:1 in a real browser. The box it sampled was not the element's
// box, and nothing in the record said so, so the number read as a regression, a good deploy was
// rolled back, and a fix was written for a defect that did not exist.
//
// These cases pin the guard: a box that does not contain the ink the browser declared is not a
// measurement, and it must say so rather than produce a number.

import assert from "node:assert/strict";

import { INK_PRESENCE_TOLERANCE, inkPresence, measureElement } from "../contrast-pixels.mjs";

const png = (width, height, fill, inkPixels = []) => {
  const data = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = fill[0];
    data[i * 4 + 1] = fill[1];
    data[i * 4 + 2] = fill[2];
    data[i * 4 + 3] = 255;
  }
  for (const { x, y, rgb } of inkPixels) {
    const i = (y * width + x) * 4;
    data[i] = rgb[0];
    data[i + 1] = rgb[1];
    data[i + 2] = rgb[2];
    data[i + 3] = 255;
  }
  return { width, height, data };
};

const box = { x: 0, y: 0, w: 40, h: 14 };
const gold = [222, 198, 148, 0.9];

// 1. The honest case: a translucent gold badge on the dark gradient card. The card's own wash is
// the surface, the ink is present in the box, and the ratio is what a reader sees.
{
  const card = [24, 50, 33];
  // What the browser actually paints for `color: rgba(222,198,148,0.9)` over that card.
  const painted = [202, 183, 137];
  const inkPixels = [];
  for (let x = 6; x < 30; x += 2) inkPixels.push({ x, y: 7, rgb: painted });
  const sample = measureElement(png(40, 14, card, inkPixels), box, gold);
  assert.equal(sample.verified, true, "the ink is in the box, so the measurement stands");
  assert.ok(sample.ratio > 4.5, `expected a passing ratio on the dark card, got ${sample.ratio}`);
  assert.ok(sample.inkDistance <= INK_PRESENCE_TOLERANCE);
}

// 2. The 2026-12-15 shape: the box is page paper while the declared ink is the light gold. The
// numbers are arithmetically valid and describe nothing, so the guard must refuse them.
{
  const paper = [251, 247, 239];
  const sample = measureElement(png(40, 14, paper), box, gold);
  assert.equal(sample.verified, false, "a paper box cannot contain the dark-surface gold");
  assert.ok(sample.inkDistance > INK_PRESENCE_TOLERANCE, `expected a large ink distance, got ${sample.inkDistance}`);
}

// 3. A real failure still fails: pale gold on paper, with the ink genuinely present in the box.
// The guard must not become a way to explain away the defects the sweep exists to catch.
{
  const paper = [243, 236, 222];
  const inkPixels = [];
  for (let x = 6; x < 30; x += 2) inkPixels.push({ x, y: 7, rgb: [230, 215, 179] });
  const sample = measureElement(png(40, 14, paper, inkPixels), box, [230, 215, 179, 1]);
  assert.equal(sample.verified, true, "the pale ink is in the box, so this is a real reading");
  assert.ok(sample.ratio < 4.5, `expected a failing ratio, got ${sample.ratio}`);
}

// 4. The helper itself: nearest distance is reported, and presence is a tolerance, not a guess.
{
  const colors = new Map([[0x385651, 10], [0xfbf7ef, 90]]);
  assert.equal(inkPresence(colors, [56, 86, 81]).present, true);
  assert.equal(inkPresence(colors, [222, 198, 148]).present, false);
}

console.log("contrast-ink-presence: a measurement must show that its ink is in the box it sampled");
