import assert from "node:assert/strict";

import {
  CLIP_SEQUENCE_MIN_SHOTS,
  buildClipSequenceArgs,
  shouldBuildClipSequence,
} from "../../src/features/videos/providers/clip-sequence";

/**
 * A single approved clip is about eight seconds; looping it for a two-minute episode is what
 * the P08 frame-diversity check flagged as "video barely changes over time". These tests pin
 * the join that turns several clips into one silent, normalised sequence the renderer loops.
 */

assert.equal(shouldBuildClipSequence("clip_library", ["a", "b"]), true);
assert.equal(shouldBuildClipSequence("clip_library", ["a"]), false, "one clip needs no join");
assert.equal(shouldBuildClipSequence("free_api", ["a", "b"]), false, "only the clip library is sequenced");
assert.equal(shouldBuildClipSequence(null, ["a", "b"]), false);
assert.equal(shouldBuildClipSequence("clip_library", undefined), false);
assert.ok(CLIP_SEQUENCE_MIN_SHOTS >= 2, "a sequence needs at least two shots to read as a cut");

const args = buildClipSequenceArgs({
  inputPaths: ["/tmp/a.mp4", "/tmp/b.mp4", "/tmp/c.mp4"],
  width: 720,
  height: 1280,
  outputPath: "/tmp/sequence.mp4",
});

assert.deepEqual(args.slice(0, 6), ["-y", "-i", "/tmp/a.mp4", "-i", "/tmp/b.mp4", "-i"], "every clip is an input");
assert.equal(args.filter((value) => value === "-i").length, 3, "one input per clip");

const filters = args[args.indexOf("-filter_complex") + 1];
assert.ok(filters.includes("concat=n=3:v=1:a=0"), "clips are concatenated in order");
assert.ok(filters.includes("scale=720:1280:force_original_aspect_ratio=increase"), "every clip is normalised to the render size");
assert.ok(filters.includes("fps=30"), "frame rate is normalised so the join does not stutter");
assert.equal(filters.split(";").length, 4, "one normalise step per clip plus the concat");

assert.deepEqual(args.slice(args.indexOf("-map"), args.indexOf("-map") + 2), ["-map", "[out]"]);
assert.ok(args.includes("-an"), "the sequence carries no audio; narration is added by the renderer");
assert.equal(args[args.length - 1], "/tmp/sequence.mp4");

assert.throws(() => buildClipSequenceArgs({ inputPaths: ["/tmp/a.mp4"], width: 720, height: 1280, outputPath: "/tmp/x.mp4" }), /at least two clips/);
assert.throws(() => buildClipSequenceArgs({ inputPaths: ["/tmp/a.mp4", "/tmp/b.mp4"], width: 0, height: 1280, outputPath: "/tmp/x.mp4" }), /frame size/);

console.log("Clip sequence contract passed: multi-clip join, normalisation, silence, and guards.");
