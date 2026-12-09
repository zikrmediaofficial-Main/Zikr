import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { detectBurnedInText, scoreFrameForTextArtifacts, TEXT_ARTIFACT_ENGINE_VERSION } from "../../src/features/videos/services/video-text-artifact-detection";

const W = 96;
const H = 54;

function frame(pixel: (x: number, y: number) => number, timeSeconds = 0) {
  const pixels: number[] = [];
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) pixels.push(Math.max(0, Math.min(255, Math.round(pixel(x, y)))));
  return { timeSeconds, width: W, height: H, pixels };
}

// A calm sky-like gradient: no lettering.
const smooth = frame((x, y) => 90 + y * 2 + Math.sin(x / 12) * 4);
// Real lettering: short dark strokes in a horizontal band, on a light background.
const lettering = frame((x, y) => {
  const inBand = y >= 20 && y <= 32;
  if (!inBand) return 150;
  const stroke = (x % 7) < 3 && (y - 20) % 6 < 4;
  return stroke ? 10 : 230;
});
// Uniform noise: texture everywhere, no band that stands out.
const noise = frame((x, y) => ((x * 37 + y * 61) % 251));

assert.equal(scoreFrameForTextArtifacts(smooth), 0, "a smooth gradient must not read as text");
assert.ok(scoreFrameForTextArtifacts(lettering) > 0, "a band of short strokes must read as text");
assert.equal(scoreFrameForTextArtifacts(noise), 0, "uniform texture must not read as text");

const clean = detectBurnedInText([smooth, smooth, noise, smooth]);
assert.equal(clean.passed, true, "clean frames pass");
assert.equal(clean.framesWithText, 0);

const dirty = detectBurnedInText([lettering, lettering, smooth]);
assert.equal(dirty.passed, false, "lettering in most frames fails the render");
assert.ok(dirty.reasons[0].includes(TEXT_ARTIFACT_ENGINE_VERSION), "the failure reason names the engine version");
assert.ok(dirty.reasons[0].includes("burned-in or garbled text"), "the failure reason is actionable");

// One bad frame out of many is a warning-level artifact, not a block.
assert.equal(detectBurnedInText([lettering, smooth, smooth, smooth, smooth, smooth]).passed, true);

assert.equal(detectBurnedInText([]).passed, false, "an empty sample fails closed");
const malformed = detectBurnedInText([{ timeSeconds: 0, width: 4, height: 4, pixels: [1, 2, 3] }]);
assert.equal(malformed.passed, false, "unreadable frames fail closed");

// 2026-12-02 regression: four audited Layl template backgrounds were flagged as
// carrying lettering at 96x54 with no text anywhere in the picture, and a real
// Layl render was rejected for it. These fixtures are the actual template
// artwork at the exact sampling size the screen uses.
const fixture = (name: string) =>
  Array.from({ length: 24 }, () => ({
    timeSeconds: 0,
    width: 96,
    height: 54,
    pixels: Array.from(readFileSync("scripts/tests/fixtures/text-artifact/" + name)),
  }));

for (const name of [
  "template-desert-caravan.gray",
  "template-geometric-mosaic.gray",
  "template-library.gray",
  "template-oasis-dawn.gray",
  "template-night.gray",
]) {
  const frames = fixture(name);
  const templateRun = detectBurnedInText(frames, { mode: "template" });
  assert.equal(templateRun.passed, true, name + " is an audited template background and must not block a render");
  const providerRun = detectBurnedInText(frames, { mode: "provider" });
  if (providerRun.framesWithText > 0) {
    assert.equal(providerRun.passed, false, name + " must still block when the picture came from a provider");
  }
}

// Real lettering still blocks in both modes: dense strokes are not a coincidence.
for (const name of ["lettering-night.gray", "lettering-mosaic.gray"]) {
  const frames = fixture(name);
  assert.equal(detectBurnedInText(frames, { mode: "provider" }).passed, false, name + " must block provider footage");
}
assert.equal(
  detectBurnedInText(fixture("lettering-night.gray"), { mode: "template" }).passed,
  false,
  "dense lettering blocks even on a template background",
);

console.log("video-text-artifact-detection: ok");
