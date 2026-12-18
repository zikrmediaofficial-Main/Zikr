/**
 * The look harness: the filter a film renders through, and the measurement that judges it.
 *
 * The harness exists so the numbers behind the full-frame look can be reproduced by anyone, so the parts
 * that decide those numbers are checked here: the drift is driven by the frame number (the old `zoom+step`
 * form silently never moved), the scrim sits where the caption does, and the scoring counts a frame pair
 * only when the whole frame moves.
 */
import assert from "node:assert/strict";

import { H, W, filmFilter, renderArgs, scoreFrames } from "../prove-look.mjs";

const filter = filmFilter({ assPath: "/tmp/cap.ass", fontsDir: "public/fonts" });
assert.match(filter, new RegExp(`scale=${W}:${H}`), "the plate is scaled to the frame");
assert.match(filter, /zoompan=z='min\(1\+0\.006\*on,1\.3\)'/, "the zoom is driven by the frame number, not zoom+step");
assert.match(filter, /min\(on\/300,1\)/, "and the frame drifts across the plate while it zooms");
assert.match(filter, new RegExp(`drawbox=x=0:y=${Math.round(H * 0.7)}`), "the scrim starts where the caption band does");
assert.match(filter, /ass=filename=\/tmp\/cap\.ass:fontsdir=public\/fonts/, "the caption is drawn from the ASS file");

const args = renderArgs({ plate: "p.png", audioPath: "a.m4a", assPath: "c.ass", fontsDir: "public/fonts", outPath: "o.mp4", seconds: 30 });
assert.ok(args.includes("-t") && args.includes("30"), "the render stops at the film's length");
assert.ok(args.includes("libx264"), "and encodes h264");
assert.ok(args.includes("yuv420p"), "in a pixel format a phone plays");

const frame = (value: number, length = 100) => new Uint8Array(length).fill(value);
assert.equal(scoreFrames([frame(40), frame(40), frame(40)]).share, 0, "a still scores nothing");
assert.equal(scoreFrames([frame(40), frame(70), frame(100)]).share, 1, "a frame that changes everywhere scores everything");
assert.equal(scoreFrames([frame(40), frame(42)]).share, 0, "a two-step change over the whole frame is under 3/255");

console.log("prove-look: the filter moves, the scrim sits under the caption, and the score counts real motion");
