// "No glyph found" is a third state, and it must never be recordable as either a pass or a failure.
//
// On 2026-12-21 the first signed-in capture of /admin/seerah reported five header labels at 1:1:
// fg and bg both rgb(20,57,53), the header's own green. The boxes held no glyph pixel the sampler
// could see, so the pixel farthest from the surface was the surface itself. Read as a ratio, that
// is the worst possible number on a page that is fine; read as a pass, it would hide a real
// failure in the same state. Neither is true. The instrument could not read its subject, and its
// job is to say so.
//
// So the sampler now returns noGlyph with a null ratio, every caller refuses the box and prints it,
// and this test holds both halves of that: the fixture where there is nothing to find, and the
// fixture where there is something and it is still caught. A refusal that swallowed real failures
// would be a worse instrument than the one it replaced.

import assert from "node:assert/strict";
import { PNG } from "pngjs";
import test from "node:test";
import { measureBox, measureElement } from "../contrast-pixels.mjs";

const BOX = { x: 0, y: 0, w: 40, h: 20 };

// A box painted from a colour function: (x, y) => [r, g, b].
function pngOf(paint) {
  const image = new PNG({ width: BOX.w, height: BOX.h });
  for (let y = 0; y < BOX.h; y++) {
    for (let x = 0; x < BOX.w; x++) {
      const [r, g, b] = paint(x, y);
      const offset = (BOX.w * y + x) << 2;
      image.data[offset] = r;
      image.data[offset + 1] = g;
      image.data[offset + 2] = b;
      image.data[offset + 3] = 255;
    }
  }
  return image;
}

const HEADER_GREEN = [20, 57, 53];

test("a box with no glyphs reports no-glyph rather than a ratio", () => {
  // Exactly the seerah header box: one colour, edge to edge.
  const sample = measureBox(pngOf(() => HEADER_GREEN), BOX);
  assert.ok(sample, "the box is inside the image, so it must be reported, not dropped");
  assert.equal(sample.noGlyph, true, "a single-colour box holds no glyph and must say so");
  assert.equal(sample.ratio, null, "a box with nothing to measure must not carry a ratio at all");
  assert.deepEqual(sample.bg, HEADER_GREEN, "the surface is still named, so the reader can see what was sampled");
});

test("with no declared ink, a single-colour box is refused rather than passed or failed", () => {
  // The capture knows where the element was; it does not know what colour the browser painted. From
  // pixels alone, "no glyphs here" and "glyphs painted in their own colour" look identical, so the
  // honest answer is that nothing was measured.
  const sample = measureElement(pngOf(() => HEADER_GREEN), BOX, null, 1);
  assert.ok(sample);
  assert.equal(sample.noGlyph, true);
  assert.equal(sample.ratio, null);
  assert.equal(sample.pixelRatio, null);
  assert.equal(sample.verified, false, "an unread box is not verified, which is how the sweep refuses it");
});

test("a declared ink the box does not contain is refused, with the distance that says so", () => {
  // The 2026-12-15 shape, kept alive by this change: a paper-coloured box measured against gold ink
  // that sits on a dark card. The box is not the element's box, and the number would be about nothing.
  const paper = [251, 247, 239];
  const gold = [225, 203, 156];
  const sample = measureElement(pngOf(() => paper), BOX, gold, 1);
  assert.ok(sample);
  assert.equal(sample.noGlyph, true);
  assert.equal(sample.ratio, null);
  assert.ok(sample.inkDistance > 24, `the refusal must carry how far the box was from its ink, got ${sample.inkDistance}`);
});

test("text declared in its own colour is still a 1:1 failure, not a refusal", () => {
  // The door the no-glyph state must not open: a real invisible element has a declared ink, the box
  // holds it, and the ratio is 1:1. Refusing that would be a way for the worst colour on a page to
  // leave the count entirely.
  const sample = measureElement(pngOf(() => HEADER_GREEN), BOX, HEADER_GREEN, 1);
  assert.ok(sample);
  assert.equal(sample.noGlyph, undefined);
  assert.equal(sample.ratio, 1);
  assert.equal(sample.verified, true, "the ink is present, so it is a reading");
});

test("a genuinely low-contrast pair is still caught", () => {
  // Pale grey ink on a pale grey surface, drawn as real glyph strokes so the sampler has
  // something to find: the case the instrument exists for.
  const surface = [235, 235, 235];
  const paleInk = [190, 190, 190];
  const image = pngOf((x, y) => (x % 4 === 0 || y % 5 === 0 ? paleInk : surface));
  const sample = measureBox(image, BOX);
  assert.ok(sample);
  assert.equal(sample.noGlyph, undefined, "there are glyph pixels here, so this is a measurement");
  assert.ok(sample.ratio !== null && sample.ratio < 4.5, `a pale-on-pale pair must read below 4.5:1, read ${sample.ratio}`);

  const element = measureElement(image, BOX, paleInk, 1);
  assert.ok(element.ratio < 4.5, "the element measurement must catch it as well");
});

test("dark text on a light surface still measures as legible", () => {
  // The control: the same shape as the fixture above with honest ink. If a change ever makes the
  // sampler refuse everything, this is the test that says so.
  const surface = [250, 250, 250];
  const ink = [30, 30, 30];
  const image = pngOf((x, y) => (x % 3 === 0 || y % 4 === 0 ? ink : surface));
  const sample = measureBox(image, BOX);
  assert.ok(sample);
  assert.equal(sample.noGlyph, undefined);
  assert.ok(sample.ratio > 7, `black on white should read well above 7:1, read ${sample.ratio}`);
});
