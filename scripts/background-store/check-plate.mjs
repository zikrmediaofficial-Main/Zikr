#!/usr/bin/env node
/**
 * The three tests, machine-checkable, so a hundred plates can be judged without a person in the loop.
 *
 * A plate is admitted to the store only if it passes all three, and each one is measured here rather
 * than asserted in a message:
 *
 *   1. It holds at 1080x1920 behind a caption. Measured as: the frame is not mostly one flat value
 *      (a plate that reads as a single wash has nothing behind the caption), the caption band has
 *      contrast rather than a dead field, and the top of the frame is not a black void.
 *   2. It reads as a place rather than a model. Measured as: no near-black void in the corners, and the
 *      bottom of the frame is occupied (ground, floor, water) rather than empty.
 *   3. One light source. Measured as: warm bright pixels form one dominant region of the frame - present
 *      (at least 1%), bounded (at most 45%), and not scattered across the whole frame.
 *
 * Plus the palette rule: a saturated third colour is a fail, because two colours do the work and a
 * third means the frame is off-style. The measurement is deliberately blunt - hue buckets, not taste.
 *
 * Usage: node scripts/background-store/check-plate.mjs --image /tmp/plate.jpg [--json]
 */
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const image = arg("--image", "");
if (!image) {
  console.error("usage: check-plate.mjs --image <path> [--json]");
  process.exit(2);
}

const W = 216;
const H = 384;
const raw = execFileSync("ffmpeg", ["-v", "error", "-i", image, "-vf", `scale=${W}:${H},format=rgb24`, "-f", "rawvideo", "-"], { maxBuffer: 32 * 1024 * 1024 });
const px = (x, y) => {
  const i = (y * W + x) * 3;
  return { r: raw[i], g: raw[i + 1], b: raw[i + 2] };
};

// Luminance histogram, and the share of pixels sitting on the single most common value.
const lum = new Float64Array(W * H);
const hist = new Map();
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    const { r, g, b } = px(x, y);
    const l = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    lum[y * W + x] = l;
    const bucket = Math.round(l / 8);
    hist.set(bucket, (hist.get(bucket) ?? 0) + 1);
  }
}
const flatShare = Math.max(...hist.values()) / (W * H);

// The caption band: the lower third, where a film's caption sits.
let bandSum = 0;
let bandCount = 0;
const bandValues = [];
for (let y = Math.floor(H * 0.66); y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    bandSum += lum[y * W + x];
    bandCount += 1;
    bandValues.push(lum[y * W + x]);
  }
}
const bandMean = bandSum / bandCount;
const bandVariance = bandValues.reduce((sum, v) => sum + (v - bandMean) ** 2, 0) / bandCount;
const bandStd = Math.sqrt(bandVariance);

// Near-black corners: a void where the world should be.
const corner = (x0, y0) => {
  let dark = 0;
  let n = 0;
  for (let y = y0; y < y0 + Math.floor(H * 0.12); y += 1) {
    for (let x = x0; x < x0 + Math.floor(W * 0.18); x += 1) {
      if (lum[y * W + x] < 12) dark += 1;
      n += 1;
    }
  }
  return dark / n;
};
const cornerVoid = Math.max(corner(0, 0), corner(W - Math.floor(W * 0.18), 0));

// Bottom occupancy: the frame has ground rather than emptiness.
let bottomDark = 0;
let bottomN = 0;
for (let y = Math.floor(H * 0.92); y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    if (lum[y * W + x] < 12) bottomDark += 1;
    bottomN += 1;
  }
}

// Warm light: bright, warm pixels, and how much of the frame they occupy in one connected blob.
let warm = 0;
let total = 0;
const warmMask = new Uint8Array(W * H);
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    const { r, g, b } = px(x, y);
    const isWarm = r > 150 && r - b > 40 && g > 80;
    if (isWarm) {
      warmMask[y * W + x] = 1;
      warm += 1;
    }
    total += 1;
  }
}
// Largest 4-connected warm blob, as a share of the frame.
const seen = new Uint8Array(W * H);
let largest = 0;
let largestSum = 0;
for (let i = 0; i < warmMask.length; i += 1) {
  if (!warmMask[i] || seen[i]) continue;
  let size = 0;
  let sum = 0;
  const stack = [i];
  seen[i] = 1;
  while (stack.length) {
    const j = stack.pop();
    size += 1;
    sum += lum[j];
    const jx = j % W;
    const jy = Math.floor(j / W);
    const neighbours = [j - 1, j + 1, j - W, j + W];
    for (const k of neighbours) {
      if (k < 0 || k >= warmMask.length || seen[k] || !warmMask[k]) continue;
      const kx = k % W;
      if (Math.abs(kx - jx) > 1) continue;
      seen[k] = 1;
      stack.push(k);
    }
  }
  if (size > largest) {
    largest = size;
    largestSum = sum;
  }
}

// Palette: saturated green and purple/magenta are outside every style's palette.
let green = 0;
let purple = 0;
for (let i = 0; i < W * H; i += 1) {
  const r = raw[i * 3];
  const g = raw[i * 3 + 1];
  const b = raw[i * 3 + 2];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  if (sat < 0.35 || max < 60) continue;
  // Hue, not channel arithmetic: indigo is allowed in every style's palette, magenta and violet are
  // not. Green sits at 90-160 degrees, magenta and violet at 275-330.
  const d = max - min;
  let hue = 0;
  if (d > 0) {
    if (max === r) hue = 60 * (((g - b) / d) % 6);
    else if (max === g) hue = 60 * ((b - r) / d + 2);
    else hue = 60 * ((r - g) / d + 4);
    if (hue < 0) hue += 360;
  }
  if (hue >= 90 && hue <= 160) green += 1;
  if (hue >= 275 && hue <= 330) purple += 1;
}

const report = {
  image,
  flatShare: Math.round(flatShare * 1000) / 1000,
  bandStd: Math.round(bandStd * 10) / 10,
  cornerVoid: Math.round(cornerVoid * 1000) / 1000,
  bottomDark: Math.round((bottomDark / bottomN) * 1000) / 1000,
  warmShare: Math.round((warm / total) * 1000) / 1000,
  warmLargestBlob: Math.round((largest / total) * 1000) / 1000,
  greenShare: Math.round((green / total) * 1000) / 1000,
  purpleShare: Math.round((purple / total) * 1000) / 1000,
};
// A lamp is a highlight, not a warm wash: the brightest warm region has to sit above the frame mean.
const frameMean = lum.reduce((a, b) => a + b, 0) / lum.length;
const warmBlobLuminance = largest > 0 ? largestSum / largest : 0;
report.warmBlobLuminance = Math.round(warmBlobLuminance);
report.frameMeanLuminance = Math.round(frameMean);
report.checks = {
  holdsBehindCaption: report.flatShare < 0.35 && report.bandStd >= 12 && report.cornerVoid < 0.08,
  readsAsPlace: report.cornerVoid < 0.08 && report.bottomDark < 0.25,
  oneLightSource:
    report.warmShare >= 0.01 &&
    report.warmLargestBlob <= 0.25 &&
    report.warmLargestBlob >= 0.004 &&
    report.warmBlobLuminance >= report.frameMeanLuminance + 25,
  paletteClean: report.greenShare < 0.03 && report.purpleShare < 0.03,
};
report.verdict = Object.values(report.checks).every(Boolean) ? "pass" : "fail";

if (args.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const line = Object.entries(report.checks).map(([k, v]) => `${v ? "ok" : "FAIL"} ${k}`).join("  ");
  console.log(`${report.verdict.toUpperCase()}  ${line}`);
  console.log(`  flat ${report.flatShare}  bandStd ${report.bandStd}  cornerVoid ${report.cornerVoid}  bottomDark ${report.bottomDark}  warm ${report.warmShare}/${report.warmLargestBlob}  lamp ${report.warmBlobLuminance} vs frame ${report.frameMeanLuminance}  green ${report.greenShare}  purple ${report.purpleShare}`);
}
