/**
 * The plate scorer, on frames whose answer is known.
 *
 * A plate is only usable as a full-frame background if the drift moves pixels on it, so the scorer is
 * what decides which plates enter the store. It is checked against three cases with a known answer:
 * identical frames score nothing, a one-step change everywhere scores everything, and a single changed
 * pixel does not drag the mean over the threshold.
 */
import assert from "node:assert/strict";

import { driftFilter, scoreFrames } from "../score-plate-motion.mjs";

const frame = (value: number, length = 100) => new Uint8Array(length).fill(value);

const still = scoreFrames([frame(40), frame(40), frame(40)]);
assert.equal(still.share, 0, "a plate that does not move scores nothing");
assert.equal(still.median, 0);

const moving = scoreFrames([frame(40), frame(60), frame(90)]);
assert.equal(moving.share, 1, "a plate whose pixels all change scores everything");

// One pixel of 100 moving by 255 is a mean of 2.55: under the threshold, which is the point of using a
// mean rather than a max - a single hot pixel is not motion.
const speck = scoreFrames([frame(40), (() => { const f = frame(40); f[0] = 255; return f; })()]);
assert.equal(speck.share, 0, "one changed pixel is not a moving picture");

const filter = driftFilter();
assert.match(filter, /zoompan=z='min\(1\+0\.006\*on,1\.3\)'/, "the drift is driven by the frame number, not by zoom+step");
assert.match(filter, /min\(on\/300,1\)/, "and it pans across the plate while it zooms");

console.log("score-plate-motion: a plate is scored by whether the drift moves pixels on it");
