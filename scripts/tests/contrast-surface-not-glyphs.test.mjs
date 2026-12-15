import test from "node:test";
import assert from "node:assert/strict";
import { measureElement, measureBox, contrastRatio } from "../contrast-pixels.mjs";

/**
 * A box whose pixels are painted from a list of [colour, share] pairs, filled row by row so the
 * dominant colour is the one with the largest share. Shares are applied as a repeating pattern
 * rather than in blocks, so the dominant-colour count is what a real glyph-dense box produces.
 */
const boxPng = (w, h, paints) => {
  const data = Buffer.alloc(w * h * 4);
  const cumulative = [];
  let total = 0;
  for (const [colour, share] of paints) { total += share; cumulative.push([colour, total]); }
  let seed = 12345;
  for (let i = 0; i < w * h; i++) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const pick = (seed / 2147483648) * total;
    const colour = cumulative.find(([, upto]) => pick <= upto)[0];
    data[i * 4] = colour[0];
    data[i * 4 + 1] = colour[1];
    data[i * 4 + 2] = colour[2];
    data[i * 4 + 3] = 255;
  }
  return { width: w, height: h, data };
};

const blend = (ink, surface, t) => [
  Math.round(ink[0] * t + surface[0] * (1 - t)),
  Math.round(ink[1] * t + surface[1] * (1 - t)),
  Math.round(ink[2] * t + surface[2] * (1 - t)),
];

// The card the net called a 1.96:1 regression on 2026-12-15: pale gold ink on a dark green card,
// a two-line bold label whose box is mostly glyph coverage. The surface is really rgb(22,61,54).
test("a glyph-dense box reports the surface behind the text, not the text", () => {
  const ink = [230, 215, 179];
  const surface = [22, 61, 54];
  const png = boxPng(40, 20, [
    [blend(ink, surface, 0.67), 0.7],
    [surface, 0.15],
    [blend(ink, surface, 0.4), 0.1],
    [blend(ink, surface, 0.85), 0.05],
  ]);
  const measured = measureElement(png, { x: 0, y: 0, w: 40, h: 20 }, ink);
  assert.ok(measured, "the box measured");
  assert.deepEqual(measured.bg, surface, "the background is the card, not the glyphs");
  assert.ok(measured.ratio > 4.5, `expected a passing ratio, got ${measured.ratio.toFixed(2)}`);
});

// The real defect the net found on /library/shelf: dark gold ink on a mid grey-green wash. The
// surface is the dominant colour here, so the fix must not touch it - if this comes out clean,
// the change is a loosening rather than a correctness fix.
test("dark ink on a mid wash is still reported as failing", () => {
  const ink = [116, 85, 26];
  const surface = [117, 125, 118];
  const png = boxPng(40, 20, [
    [surface, 0.8],
    [ink, 0.2],
  ]);
  const measured = measureElement(png, { x: 0, y: 0, w: 40, h: 20 }, ink);
  assert.ok(measured, "the box measured");
  assert.deepEqual(measured.bg, surface, "the background stays the wash");
  assert.ok(measured.ratio < 4.5, `expected a failing ratio, got ${measured.ratio.toFixed(2)}`);
  assert.ok(contrastRatio(ink, surface) < 2, "the pairing really is below the floor");
});

// No declared ink means no filter: the old behaviour is what every non-ink caller still gets.
test("without a declared ink the dominant colour is the background", () => {
  const surface = [251, 247, 239];
  const other = [18, 33, 28];
  const png = boxPng(40, 20, [[surface, 0.75], [other, 0.25]]);
  const measured = measureBox(png, { x: 0, y: 0, w: 40, h: 20 });
  assert.deepEqual(measured.bg, surface);
});
