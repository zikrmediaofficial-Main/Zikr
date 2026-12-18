import assert from "node:assert/strict";

import { INK_PRESENCE_TOLERANCE, measureElement } from "../contrast-pixels.mjs";

/**
 * An element's computed colour is the ink it declares, not the ink the page paints. An ancestor
 * with `opacity` fades the whole subtree, and the computed colour does not carry it: the disabled
 * quran card on /admin/video/studio is a <button> at opacity 0.72 holding full cream, so the sweep
 * declared cream (246,240,229) and refused, correctly, because the box did not contain it.
 *
 * The declared ink is now faded by the element's own opacity times every ancestor's. Two rules hold
 * the fold in place: the ink-presence check still refuses an ink the box does not contain, and a
 * fade that lands the ink on its own surface is refused rather than measured - a ratio between two
 * nearly identical colours says nothing, and the fold must not become a route to a green sweep.
 */

const W = 80;
const H = 24;

/** A pngjs-shaped image: a surface with a band of ink across the middle. */
const image = (bg, ink) => {
  const data = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (W * y + x) << 2;
      const isInk = y >= 10 && y < 14 && x >= 20 && x < 60;
      const [r, g, b] = isInk ? ink : bg;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width: W, height: H, data };
};

const box = { x: 0, y: 0, w: W, h: H };
const cream = [246, 240, 229];
const card = [35, 63, 51];
const fadeTo = (ink, opacity, bg) => ink.map((channel, index) => Math.round(channel * opacity + bg[index] * (1 - opacity)));

// ---- 1. Full opacity is unchanged ------------------------------------------------------------
const full = measureElement(image(card, cream), box, [...cream, 1], 1);
assert.ok(full, "a plain cream-on-dark element must still measure");
assert.equal(full.verified, true, "cream on the card at full opacity is a reading");
assert.ok(full.ratio > 9, `cream on the card should read high, got ${full.ratio}`);
assert.equal(full.degenerate, false);

// ---- 2. The fold: 0.72 paints cream at 72%, and that is what gets declared ---------------------
const painted = fadeTo(cream, 0.72, card);
const faded = measureElement(image(card, painted), box, [...cream, 1], 0.72);
assert.ok(faded, "a faded element must measure");
assert.deepEqual(faded.ink, painted, "the declared ink must be the ink the page paints, not the computed colour");
assert.equal(faded.verified, true, "the faded ink is in the box, so it is a reading");
assert.ok(faded.ratio > 6 && faded.ratio < 7, `the painted pair reads about 6.2:1, got ${faded.ratio}`);
assert.equal(faded.opacity, 0.72);

// The same element without the fold would be refused - which is the defect this change removes.
const unfolded = measureElement(image(card, painted), box, [...cream, 1], 1);
assert.equal(unfolded.verified, false, "without the fade the declared cream is not in the box: that was the refusal");

// ---- 3. A fade that lands the ink on its surface is refused, not passed -----------------------
// An ink already close to the surface, faded to 0.3, composites onto the surface: there is nothing
// to measure, and a ratio between two near-identical colours must not count as a reading.
const nearSurfaceInk = [60, 80, 70];
const fadedOntoSurface = measureElement(image(card, fadeTo(nearSurfaceInk, 0.3, card)), box, [...nearSurfaceInk, 1], 0.3);
assert.ok(fadedOntoSurface, "the element still measures");
assert.equal(fadedOntoSurface.degenerate, true, "a faded ink on its own surface must be named degenerate");
assert.equal(fadedOntoSurface.verified, false, "and it must be refused, so it can never count as a pass");

// ---- 4. At full opacity an ink equal to its surface is a failure, not a refusal ----------------
// This is the half that stops the fold being a way to hide the worst colour on a page: 1:1 at full
// opacity must be reported as below the floor, not turned into an unverified element.
const invisible = measureElement(image(card, card), box, [...card, 1], 1);
assert.ok(invisible, "an invisible element still measures");
assert.equal(invisible.degenerate, false, "full-opacity ink on its own surface is not a fade artefact");
assert.equal(invisible.verified, true, "the ink is present, so it is a reading");
assert.ok(invisible.ratio < 1.05, `it must read as the 1:1 it is, got ${invisible.ratio}`);

// ---- 5. The tolerance the presence rule uses is unchanged ------------------------------------
assert.equal(INK_PRESENCE_TOLERANCE, 24, "the ink-presence tolerance is the rule that caught the /en/hadith false positive; it must not move");

console.log("contrast-fold-ancestor-opacity: ok");
