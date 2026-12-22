import assert from "node:assert/strict";
import { contrastRatio, evaluateClipCaption, floorForFontSize } from "../../src/features/videos/services/clip-caption-gate";

// The four ratios recorded from rendered adhkar clips on 2026-12-21, measured by cropping the caption's
// own block: a 35 px dhikr and a 24 px citation, each over the night plate and the shore plate. They
// calibrate the ratio function against numbers that were measured on real renders, and every one of them
// passes the floor its size calls for.
const measured = [
  { label: "night dhikr", ink: 161, background: 16, fontSizePx: 35, expected: 7.36 },
  { label: "night citation", ink: 156, background: 18, fontSizePx: 24, expected: 6.82 },
  { label: "shore dhikr", ink: 161, background: 58, fontSizePx: 35, expected: 4.4 },
  { label: "shore citation", ink: 156, background: 48, fontSizePx: 24, expected: 4.81 },
];
for (const item of measured) {
  const ratio = Number(contrastRatio(item.ink, item.background).toFixed(2));
  assert.equal(ratio, item.expected, `${item.label} must measure ${item.expected}:1`);
  const verdict = evaluateClipCaption({
    captionText: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ",
    differingPixels: 900,
    inkLevel: item.ink,
    backgroundLevel: item.background,
    fontSizePx: item.fontSizePx,
  });
  assert.equal(verdict.ok, true, `${item.label} must pass: ${verdict.reason}`);
}

// The floors: a 35 px dhikr is large text, a 24 px citation is not, and a 17 px line is not.
assert.equal(floorForFontSize(35), 3, "35px is large text");
assert.equal(floorForFontSize(24), 3, "24px is large text");
assert.equal(floorForFontSize(20), 4.5, "20px is normal text");
assert.equal(floorForFontSize(19, true), 3, "18.66px bold is large text");

// A caption that never reached the frame fails, and says so in those words.
const missing = evaluateClipCaption({ captionText: "سُبْحَانَ اللَّهِ", differingPixels: 3, inkLevel: 161, backgroundLevel: 16, fontSizePx: 35 });
assert.equal(missing.ok, false);
assert.match(String(missing.reason), /never reached the frame/);
assert.equal(missing.ratio, null, "nothing was drawn, so there is no ratio to report");

// No text at all fails before any measurement.
const empty = evaluateClipCaption({ captionText: "   ", differingPixels: 900, inkLevel: 161, backgroundLevel: 16, fontSizePx: 35 });
assert.equal(empty.ok, false);
assert.match(String(empty.reason), /no caption text/);

// Legible but too pale: the citation as it was set before the size change, 3.63:1 on the shore
// plate at 18px, where the floor is 4.5:1. The same ink at 24px clears the large-text floor of 3:1,
// which is why the fix was a larger citation rather than more black.
const pale = evaluateClipCaption({ captionText: "صحيح مسلم ٢٧٢٦", differingPixels: 900, inkLevel: 134, backgroundLevel: 48, fontSizePx: 18 });
assert.equal(pale.ok, false, "3.63:1 on an 18px line must fail the 4.5 floor");
assert.equal(pale.ratio, 3.63);
assert.equal(pale.floor, 4.5);

console.log("clip-caption-gate: the four measured frames pass, a missing caption and a pale one fail, and the floor follows the type size");

// The two frame measurements, on synthetic frames with known answers.
import { captionLevels, differingPixels } from "../../src/features/videos/services/clip-caption-gate";
const W = 40, H = 40;
function frame(level: number, ink: number | null): { width: number; height: number; gray: Uint8Array } {
  const gray = new Uint8Array(W * H).fill(level);
  if (ink !== null) {
    // A 20x10 block of ink in rows 10-19, the shape of one line of type in the band.
    for (let y = 10; y < 20; y += 1) for (let x = 10; x < 30; x += 1) gray[y * W + x] = ink;
  }
  return { width: W, height: H, gray };
}
const plain = frame(20, null);
const inked = frame(20, 235);
assert.equal(differingPixels(inked, plain), 200, "the caption changed exactly its own 200 pixels");
assert.equal(differingPixels(plain, plain), 0, "the same frame twice changed nothing");
const levels = captionLevels(inked, plain);
assert.equal(levels.inkPixels, 200);
assert.equal(levels.inkLevel, 235, "the ink is the block's own level");
assert.equal(levels.backgroundLevel, 20, "the background is the picture where the ink was drawn");
assert.equal(levels.topRow, 10);
assert.equal(levels.bottomRow, 19);
// A plate whose highlights already sit at 235 cannot make a pale glyph pass: the ink is read at the pixels
// the caption changed, and where it changed them by nothing, there is nothing to read.
const busy = frame(235, null);
const paleOnBright = frame(235, 240);
const paleLevels = captionLevels(paleOnBright, busy);
assert.equal(paleLevels.inkPixels, 0, "a caption the picture already matches leaves no ink to measure");
assert.equal(paleLevels.inkLevel, 0);

// Wiring: the render asserts the caption on a clip, and the differential is built from the chain that ran.
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../jobs/template-video-automation.ts", import.meta.url), "utf8");
assert.match(source, /if \(look\.clip\) \{\s*await assertClipCaptionReadable\(/, "a clip must be checked at render");
assert.match(source, /\.filter\(\(link\) => !link\.startsWith\("ass="\)\)/, "the frame without the caption is the chain that ran, minus the burn");
assert.match(source, /the caption track has no Dialogue line with text in it/, "a clip with no caption is refused");
console.log("clip-caption-gate wiring: asserted at render for clips, differential built from the chain that ran");
