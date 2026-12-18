/**
 * The camera's speed must not depend on the film's length.
 *
 * This is the test the note in full-frame-look.ts should always have had. It warned that «a 1.06 zoom
 * spread across a whole film moves the frame by a fifth of a pixel per frame, which measures as a still»,
 * and the implementation then spread one zoom across the whole film anyway. A note that predicts a defect
 * does not prevent it; a test does.
 *
 * Two wrong answers came before: a fixed step per frame (a speed with no total, which pinned after 1.7
 * seconds) and one total over the whole length (a distance with no speed, which measured 2.4% on a
 * 285-second film). What has to be constant is the RATE.
 */
import assert from "node:assert/strict";

import {
  LOOK_MOTION_MAX_CYCLES,
  lookMotionCycle,
  lookMotionCycleFrames,
} from "../../src/features/videos/services/full-frame-look";

// One cycle's worth of movement per cycle's worth of film, at every length that matters.
const cycleSeconds = (seconds: number) => lookMotionCycleFrames(Math.round(seconds * 30)) / 30;
assert.equal(cycleSeconds(30), 20, "a thirty-second film cycles in twenty seconds");
assert.equal(cycleSeconds(285), 20, "and so does a five-minute one - the rate, not the total");
assert.equal(cycleSeconds(60), 20, "and a minute-long one");
assert.ok(cycleSeconds(12) <= 12, "a film shorter than a cycle uses its whole length rather than repeating");

// The cycle is a triangle: it reaches the far end and comes back, so the camera never pins at either end.
const span = lookMotionCycleFrames(900);
assert.equal(lookMotionCycle(0, 900), 0);
assert.equal(lookMotionCycle(span, 900), 1);
assert.equal(lookMotionCycle(span * 2, 900), 0);
assert.equal(lookMotionCycle(Math.round(span / 2), 900), 0.5);

// The cap: a film must not become a strobe if a shorter cycle is chosen later.
const veryLong = 60 * 60 * 30;
assert.ok(
  veryLong / lookMotionCycleFrames(veryLong) <= LOOK_MOTION_MAX_CYCLES + 0.001,
  "past the cap the cycle lengthens instead of pulsing",
);

console.log("look motion: twenty-second cycle at every length, a triangle that never pins, and a cap on the count");
