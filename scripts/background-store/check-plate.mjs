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
import { readFileSync, readdirSync } from "node:fs";

const args = process.argv.slice(2);
const arg = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const image = arg("--image", "");
// Which family's checks apply. The place families are judged on one bounded light and a night palette.
// The kids family is daylight: one sun direction, bright and even, and foliage green is allowed.
//
// The family is never guessed silently. It used to default to "place", which meant a kids plate checked
// without --family was judged by the night tests and its verdict recorded as the family's - a plate
// reported as passing its own check when it had passed a different one. Now the family is read from the
// plate's own filename prefix (kids-…, painted-…, clay-…, paper-…, promo-…) and --family overrides it.
// An unknown prefix with no --family is an error rather than a default, because a wrong verdict that
// looks like a right one is the failure this file exists to prevent.
const FAMILY_PREFIXES = ["kids", "painted", "clay", "paper", "promo", "ink-wash", "shadow"];
// The one ink-wash plate allowed to carry no warm accent. The owner's ruling: a family needs one cold plate and
// an overcast shore is the right place for it, but the absence has to be a decision on one named plate, not a
// drift that starts wherever a prompt forgot the stroke. Any other ink-wash plate measuring 0 fails.
const UNACCENTED_INK_PLATES = ["ink-wash-shore-overcast.jpg"];
// The accent's ceiling is per plate, and the family's normal ceiling is 0.0092 - the loudest accent of the ten
// plates made without a light source in the frame. One plate is allowed more: market/haze carries a hanging lamp,
// the warm comes off it, and the owner's reading is that the accent reads as canvas in lamplight rather than as a
// stripe. Named here so the exception is a decision recorded against a plate, not a ceiling that drifts upward.
// A later plate with no lamp in it that comes back above 0.0092 is a fault.
const INK_ACCENT_CEILING = 0.0091;
const INK_ACCENT_CEILINGS = { "ink-wash-market-haze.jpg": 0.0211 };
// The accent's floor. "One warm accent" is a rule about something visible, and a check that only asked for a
// share above zero passed a plate whose ochre measured 0.0002 and could not be found by eye - presence where the
// rule is about effect. The floor is set from the family, not picked: the accented plates read 0.0006 (water/
// dawn, a thin stroke along the boat), 0.0012, 0.0018, 0.0020, 0.0036, 0.0037, 0.0047, 0.0049, 0.0079, 0.0092.
// The lowest genuine accent is 0.0006, so the floor sits just under it at 0.0005; the plate that prompted the
// floor read 0.0002.
const explicitFamily = arg("--family", null);
const base = image.split("/").pop().toLowerCase();
const familyFromName = FAMILY_PREFIXES.find((f) => base.startsWith(`${f}-`) || base.startsWith(`${f}_`));
// A plate already wired into the store carries its family on its scene rows, which is the real source of
// truth - the older place plates are named by topic (adhkar-lane-paper-night) rather than by family, so
// the filename alone would leave them unreadable. Read the declared family from the scene tables.
function declaredFamily(path) {
  const tables = ["scenes-plates.json", "scenes-adhkar.json", "scenes-light.json", "scenes-recovered.json"];
  const wanted = path.split("/").pop();
  for (const table of tables) {
    try {
      const file = new URL(`./${table}`, import.meta.url);
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      for (const scene of parsed.scenes ?? []) {
        const plate = scene.recipe?.plate ?? scene.plate;
        if (plate && plate.split("/").pop() === wanted && scene.family) return scene.family;
      }
    } catch {
      // a table that is not there simply declares nothing
    }
  }
  return null;
}
const family = explicitFamily ?? familyFromName ?? declaredFamily(image) ?? null;
/**
 * `--calibrate`: the promo family's controls, made executable.
 *
 * A threshold with a story behind it is worth less than a threshold that re-measures its own controls. This
 * mode draws the two controls the family's numbers were set from and asserts them, so anyone can check the
 * claim without having been in the room:
 *
 * - a pure gradient (the promo renderer's own grounds are this shape) must measure under 0.10 of texture,
 *   which is what "a gradient is not texture" means as a number;
 * - every promo ground in the plates directory must pass the family's checks;
 * - and the spread of the grounds must sit well under a place plate's, which is the "quiet" control.
 */
if (args.includes("--calibrate")) {
  const tmp = execFileSync("mktemp", ["-d"], { encoding: "utf8" }).trim();
  const controlPath = `${tmp}/control-gradient.jpg`;
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i",
    "gradients=s=1280x844:c0=0x0E4B45:c1=0x072E2A:x0=0:y0=0:x1=0:y1=844:d=1",
    "-frames:v", "1", controlPath]);
  const control = promoStats(controlPath);
  const rows = [];
  const dir = new URL("../../media/background-store/plates/", import.meta.url).pathname;
  for (const name of readdirSync(dir).filter((f) => f.startsWith("promo-") && f.endsWith(".jpg")).sort()) {
    rows.push({ name, ...promoStats(`${dir}${name}`) });
  }
  const failures = [];
  if (control.texture >= 0.1) failures.push(`the pure-gradient control measures ${control.texture} of texture, expected under 0.10`);
  if (rows.length === 0) failures.push("no promo grounds found to check");
  for (const row of rows) {
    if (row.texture < 0.35) failures.push(`${row.name}: texture ${row.texture} under the 0.35 floor`);
    if (row.topStd > 6 || row.lowStd > 8) failures.push(`${row.name}: bands ${row.topStd}/${row.lowStd} over the 6/8 ceilings`);
    if (row.portraitKeep < 0.6 || row.landscapeKeep < 0.6) failures.push(`${row.name}: crops keep ${row.portraitKeep}/${row.landscapeKeep}, under 0.6`);
  }
  console.log(`control: pure gradient   texture ${control.texture}  (the family's floor is 0.35; the grounds must sit above it)`);
  for (const r of rows) console.log(`ground:  ${r.name.padEnd(30)} texture ${String(r.texture).padEnd(5)} top ${String(r.topStd).padEnd(5)} low ${String(r.lowStd).padEnd(5)} keep ${r.portraitKeep}/${r.landscapeKeep}`);
  if (failures.length) {
    console.log(`CALIBRATION FAILED\n  ${failures.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`CALIBRATION HOLDS: ${rows.length} grounds, control at ${control.texture}`);
  process.exit(0);
}

if (!image) {
  console.error("usage: check-plate.mjs --image <path> [--family kids|painted|clay|paper|promo|ink-wash] [--json]");
  process.exit(2);
}
if (!family) {
  console.error(
    `check-plate.mjs: cannot tell which family "${image.split("/").pop()}" belongs to. ` +
      `Name the plate with its family prefix (${FAMILY_PREFIXES.join("-, ")}-) or pass --family. ` +
      "It will not default to one, because a verdict under the wrong family looks exactly like a right one.",
  );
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
// The dark floor: the value the darkest 5% of the frame sits at. This is the reading that separated a
// chalky plate from the film art when luminance, contrast and lower-third mean all failed to. A picture
// with no deep shadow bottoms out high, and next to a film master it reads washed rather than lit.
const lumSorted = Float64Array.from(lum).sort();
const darkFloor = lumSorted[Math.floor(lumSorted.length * 0.05)];
const lowerThirdMean = bandMean;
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

// The light: the brightest pixels in the frame, as a share and as one connected blob. A light source is a
// highlight - small and much brighter than the frame - while a warm *material* (an ochre wall at dusk)
// covers the frame without being a light. The warm-hue test this replaced failed a dusk wall that had a
// real lamp on it, which is the kind of quiet wrongness a check must not have.
const frameMeanLum = lum.reduce((a, b) => a + b, 0) / lum.length;
const highlightThreshold = Math.max(170, frameMeanLum + 70);
let warm = 0;
let total = 0;
let cool = 0;
let hued = 0;
const warmMask = new Uint8Array(W * H);
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    const { r, g, b } = px(x, y);
    const isWarm = 0.2126 * r + 0.7152 * g + 0.0722 * b >= highlightThreshold;
    // Cool: blue clearly above red, and not so dark that the hue is noise.
    const maxC = Math.max(r, g, b);
    if (maxC > 40 && b - r > 18) cool += 1;
    if (maxC > 40) hued += 1;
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

const coolShare = hued > 0 ? cool / hued : 0;
// Kids: one sun. The frame is bright overall, and one quadrant is clearly brighter than the one
// opposite it, which is what a single directional sun does and a flat studio fill does not.
const qMean = (x0, x1, y0, y1) => {
  let sum = 0;
  let n = 0;
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) {
    sum += lum[y * W + x];
    n += 1;
  }
  return n > 0 ? sum / n : 0;
};
const halfW = Math.floor(W / 2);
const halfH = Math.floor(H / 2);
const qTL = qMean(0, halfW, 0, halfH);
const qTR = qMean(halfW, W, 0, halfH);
const qBL = qMean(0, halfW, halfH, H);
const qBR = qMean(halfW, W, halfH, H);
// A second, stronger reading of the same fact, added because the first one was measuring a proxy.
//
// The quadrant ratio reads the whole frame, so a bright sky and pale sand fill both top quadrants and
// cancel out: the playground plate has shadows plainly running one way and scored 1.10 against a 1.15
// floor. Shadows are the thing that actually shows the sun, so this fits a plane to the luminance of the
// lower half - the ground - and takes its slope. One sun means the ground brightens steadily from the shaded side to the lit
// side; a flat fill has no slope, and two suns fight and cancel. The quadrant ratio is kept as a cheap
// first reading, but the slope is what a shadow actually shows.
let n = 0;
let sx = 0;
let sy = 0;
let sxx = 0;
let sxy = 0;
let syy = 0;
let sl = 0;
let sxl = 0;
let syl = 0;
for (let y = Math.floor(H * 0.5); y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    const nx = x / W;
    const ny = y / H;
    const l = lum[y * W + x] / 255;
    n += 1;
    sx += nx;
    sy += ny;
    sxx += nx * nx;
    sxy += nx * ny;
    syy += ny * ny;
    sl += l;
    sxl += nx * l;
    syl += ny * l;
  }
}
const det = n * (sxx * syy - sxy * sxy) - sx * (sx * syy - sxy * sy) + sy * (sx * sxy - sxx * sy);
const gx = det === 0 ? 0 : (n * (sxl * syy - sxy * syl) - sx * (sl * syy - syl * sy) + sy * (sl * sxy - sxl * sy)) / det;
const gy = det === 0 ? 0 : (n * (sxx * syl - sxl * sxy) - sx * (sx * syl - sl * sxy) + sy * (sx * sxl - sxx * sl)) / det;
const groundSlope = Math.round(Math.hypot(gx, gy) * 1000) / 1000;
// A third reading, for light that arrives as beams rather than as a gradient: canopy light through
// trees, light through a high window, light past a wall. Defined by a property of the picture and not by
// any one plate - a contiguous bright run that stands out from its local surround, concentrated along one
// line, at an angle that is not the horizon. The first two readings stay exactly as they were; this is
// added beside them, because a test loosened until a particular image passes is not a test.
const SURROUND = 9;
let beamPixels = 0;
const beamMask = new Uint8Array(W * H);
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    let sum = 0;
    let n = 0;
    for (let dy = -SURROUND; dy <= SURROUND; dy += 3) {
      for (let dx = -SURROUND; dx <= SURROUND; dx += 3) {
        const yy = y + dy;
        const xx = x + dx;
        if (yy < 0 || yy >= H || xx < 0 || xx >= W) continue;
        sum += lum[yy * W + xx];
        n += 1;
      }
    }
    const local = n > 0 ? sum / n : 0;
    // A beam is much brighter than the surface it falls on, not merely bright in absolute terms.
    if (lum[y * W + x] - local >= 26) {
      beamMask[y * W + x] = 1;
      beamPixels += 1;
    }
  }
}
// The shape of the largest bright run: a beam is elongated along one direction and spans a good part of
// the frame, where a bright patch (a lamp glow, a lit wall) is round or fills an area.
const beamSeen = new Uint8Array(W * H);
let beamShape = { area: 0, elongation: 0, span: 0, angle: 0 };
for (let i = 0; i < beamMask.length; i += 1) {
  if (!beamMask[i] || beamSeen[i]) continue;
  const stack = [i];
  beamSeen[i] = 1;
  const pts = [];
  while (stack.length) {
    const j = stack.pop();
    pts.push(j);
    const jx = j % W;
    for (const k of [j - 1, j + 1, j - W, j + W]) {
      if (k < 0 || k >= beamMask.length || beamSeen[k] || !beamMask[k]) continue;
      if (Math.abs((k % W) - jx) > 1) continue;
      beamSeen[k] = 1;
      stack.push(k);
    }
  }
  if (pts.length < W * H * 0.002) continue;
  let mx = 0;
  let my = 0;
  for (const p of pts) {
    mx += p % W;
    my += Math.floor(p / W);
  }
  mx /= pts.length;
  my /= pts.length;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (const p of pts) {
    const dx = (p % W) - mx;
    const dy = Math.floor(p / W) - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  sxx /= pts.length;
  syy /= pts.length;
  sxy /= pts.length;
  const tr = sxx + syy;
  const det = sxx * syy - sxy * sxy;
  const disc = Math.max(0, (tr * tr) / 4 - det);
  const l1 = tr / 2 + Math.sqrt(disc);
  const l2 = Math.max(1e-6, tr / 2 - Math.sqrt(disc));
  const elongation = Math.sqrt(l1 / l2);
  const span = Math.sqrt(l1) / H;
  const angle = (Math.atan2(2 * sxy, sxx - syy) * 180) / Math.PI / 2;
  if (pts.length > beamShape.area) beamShape = { area: pts.length, elongation: Math.round(elongation * 10) / 10, span: Math.round(span * 100) / 100, angle: Math.round(Math.abs(angle)) };
}
const beamShare = Math.round((beamPixels / (W * H)) * 1000) / 1000;
const beams = { share: beamShare, ...beamShape };
// Beams present: a bright run that is long, thin and not the horizon. The horizon is excluded because a
// bright sky over dark ground is a long bright run too, and it is not light arriving at an angle.
const offHorizon = beams.angle >= 20 && beams.angle <= 70;
const beamLit = beamShare >= 0.004 && beams.elongation >= 2.5 && beams.span >= 0.25 && offHorizon;
// Light and depth, the reading the family actually needs. The sun readings above are proxies: what the
// test is for is a frame with a light source and depth, not a frame with a visible sun. A rainy window has
// a source (the window), a gradient from it and a shadow side, and it failed every sun reading while
// passing the property. So the gate is the property: a bright region above the frame mean, a shadow side
// well below the brightest region, and a frame that is bright overall. Overcast, sun, lamp, fire, moon and
// screen all satisfy it; a flat, evenly-lit picture does not.
const BLOCKS = 6;
const blockW = Math.floor(W / BLOCKS);
const blockH = Math.floor(H / BLOCKS);
let maxBlock = 0;
let minBlock = 255;
for (let by = 0; by < BLOCKS; by += 1) {
  for (let bx = 0; bx < BLOCKS; bx += 1) {
    let sum = 0;
    let count = 0;
    for (let y = by * blockH; y < (by + 1) * blockH; y += 1) {
      for (let x = bx * blockW; x < (bx + 1) * blockW; x += 1) {
        sum += lum[y * W + x];
        count += 1;
      }
    }
    const blockMean = count > 0 ? sum / count : 0;
    if (blockMean > maxBlock) maxBlock = blockMean;
    if (blockMean < minBlock) minBlock = blockMean;
  }
}
const brightestQuadrant = Math.max(qTL, qTR, qBL, qBR);
const opposite = brightestQuadrant === qTL ? qBR : brightestQuadrant === qTR ? qBL : brightestQuadrant === qBL ? qTR : qTL;
const sunRatio = opposite > 0 ? brightestQuadrant / opposite : 0;
const frameMeanAll = lum.reduce((a, b) => a + b, 0) / lum.length;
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
  // A cool frame: most of its hue-bearing pixels sit in the blue-green half. Moonlight is cool; a lamp
  // is warm. The reading exists only to let a single moon count as one light.
  paletteCool: coolShare >= 0.5,
  darkFloor: Math.round(darkFloor),
  lowerThirdMean: Math.round(lowerThirdMean * 10) / 10,
  frameMean: Math.round(frameMeanAll),
  brightBlock: Math.round(maxBlock),
  darkBlock: Math.round(minBlock),
  sunRatio: Math.round(sunRatio * 100) / 100,
  groundSlope,
  beams,
  beamLit,
};
// A light is a highlight, not a wash: its blob is small relative to the frame.
const frameMean = frameMeanLum;
const warmBlobLuminance = largest > 0 ? largestSum / largest : 0;
report.warmBlobLuminance = Math.round(warmBlobLuminance);
report.frameMeanLuminance = Math.round(frameMean);
report.highlightThreshold = Math.round(highlightThreshold);

// Competing sources are the failure the light rule is about: two lamps, or a lamp and a window, give
// shadows that disagree. A moon is one coherent source with a direction, and a moonlit plate reads as
// one light - but its lit surface is a large bright area, so the highlight-blob test alone refuses it.
// So a second reading is taken: how many small, isolated, very bright points the frame holds (a lamp
// flame, a moon) and whether the frame is cool overall. One such point in a cool frame is moonlight.
// Moonlight. The owner's reading: the one-light rule is about competing sources - two lamps, or a lamp
// and a window, whose shadows disagree. The moon is one coherent source, so a moonlit plate is one
// light even though its lit surface is a large bright area that the highlight test above refuses.
// Measured as: a cool frame, one large lit surface rather than a wash, and the frame's brightest point
// high in the frame, where the moon is.
let brightest = 0;
let brightestY = 0;
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    const l = lum[y * W + x];
    if (l > brightest) {
      brightest = l;
      brightestY = y / H;
    }
  }
}
report.brightestInSky = brightestY < 0.4;
// The sky a moon hangs in is cool; the surface it lights is the large warm-ish area. Both have to hold,
// or the reading is not moonlight but a warm wash with a cool corner.
let topCool = 0;
let topHued = 0;
for (let y = 0; y < Math.floor(H / 3); y += 1) {
  for (let x = 0; x < W; x += 1) {
    const i = (y * W + x) * 3;
    const r = raw[i];
    const g = raw[i + 1];
    const b = raw[i + 2];
    const maxC = Math.max(r, g, b);
    if (maxC <= 40) continue;
    topHued += 1;
    if (b - r > 18) topCool += 1;
  }
}
report.topThirdCool = topHued > 0 ? topCool / topHued >= 0.6 : false;
report.moonlit =
  report.paletteCool === true &&
  report.topThirdCool === true &&
  report.warmLargestBlob >= 0.1 &&
  report.warmLargestBlob <= 0.6;

// The frame edge: a painted plate can come back as a picture on a page, with bare paper left as a
// margin. That is unusable as a video background, so the outer 1.5% ring has to carry content - its
// luminance has to vary, not sit at one flat tone. Measured on five plates: the one with a bare paper
// margin sits at 3.0, every plate that fills the frame at 19.9 or above.
const ring = Math.max(2, Math.round(W * 0.015));
let ringSum = 0;
let ringSumSq = 0;
let ringCount = 0;
for (let y = 0; y < H; y += 1) {
  for (let x = 0; x < W; x += 1) {
    const onRing = x < ring || y < ring || x >= W - ring || y >= H - ring;
    if (!onRing) continue;
    const l = lum[y * W + x];
    ringSum += l;
    ringSumSq += l * l;
    ringCount += 1;
  }
}
const ringMean = ringSum / Math.max(1, ringCount);
const ringStd = Math.sqrt(Math.max(0, ringSumSq / Math.max(1, ringCount) - ringMean * ringMean));
report.edgeRingStd = Math.round(ringStd * 10) / 10;
report.edgeRingMean = Math.round(ringMean * 10) / 10;
report.frameMeanAll = Math.round((lum.reduce((a, b) => a + b, 0) / (W * H)) * 10) / 10;
/**
 * The checks, by family.
 *
 * The place families are judged on one bounded light in a night palette. The kids family is daylight -
 * one sun, bright and even, foliage green allowed - so judging it with the night tests would refuse every
 * good kids plate and teach everyone to ignore the tests, which is the failure this file exists to
 * prevent. Every other check (caption band, place, edge, palette purple) applies unchanged to both.
 */
/**
 * The dark floor, and which families it governs.
 *
 * Measured on 21 December against the art the clay films already use: the three film masters bottom out at
 * p5 14, 24 and 43, while a plate the eye called chalky bottomed out at 55 - nothing dark anywhere in it.
 * Contrast, frame luminance and lower-third mean all failed to separate them (the plate the eye liked best
 * had the brightest lower third of the six), so the darkest five per cent is the reading that holds.
 *
 * It is NOT a universal rule, and the exemptions are the point rather than an oversight:
 *
 *   clay      enforced. This is the only family whose medium is the films' own, so a clay plate is the one
 *             that can cut into a clay film, and 5 of 44 currently fail.
 *   painted   enforced. Gouache is a different medium but it is drawn to the same key, and 9 of 31 fail.
 *   ink-wash  recorded, not enforced. Ink on paper is its own medium with its own value range; a dry ink
 *             wash is light by construction and 11 of 21 sit above the floor. Redrawing them to a clay
 *             film's key would be redrawing a different art form.
 *   paper-cut enforced since 21 December: the trial settled it - cut card is an opaque sheet, so a near-black
 *             sheet can be laid into the picture. paper-cut-tent-haze went p5 101 -> 32 on one redraw with a black
 *             card interior and shadow, and passed all six family readings. The plates above the floor are debt in
 *             the baseline, not a medium that cannot meet the rule.
 *   promo     not a place at all - a ground behind type. Recorded only.
 *   kids      exempt. 20 of 24 fail, and they fail because kids plates are bright daylight by design. A
 *             rule that refuses 20 of 24 of a family is measuring the wrong property for that family.
 *   shadow    exempt. A shadow plate is mostly black, so it passes trivially and the reading says nothing.
 *
 * p5 is a PROXY. The property it stands in for is "will a caption read over this plate", and for a paper
 * medium it cannot be met: an ink wash is mostly paper, so its fifth percentile is set by the paper. A redraw
 * of ink-wash-harbour-dawn with an explicit deep-black clause moved it 66 -> 61, and reaching 45 would need a
 * twentieth of the frame near-black - a woodblock, not an ink wash. The three worst (water-dawn 114,
 * shore-overcast 104, sky-day 70) are held out of rotation in emit-picker-store.mjs instead. When the
 * caption-legibility detector measures the composite rather than the scrim's own ramp, that becomes the
 * acceptance test for every family and this reading retires to a diagnostic. Do not re-derive a p5 floor for
 * the paper families; that experiment has been run twice and the answer is the medium.
 */
const DARK_FLOOR = 45;
const DARK_FLOOR_ENFORCED = ["clay", "painted", "paper"];
const DARK_FLOOR_RECORDED = ["ink-wash", "promo"];
const darkFloorCheck = {
  hasDarkFloor: DARK_FLOOR_ENFORCED.includes(family)
    ? report.darkFloor <= DARK_FLOOR
    : true,
};
const commonChecks = {
  ...darkFloorCheck,
  holdsBehindCaption: report.flatShare < 0.35 && report.bandStd >= 12 && report.cornerVoid < 0.08,
  readsAsPlace: report.cornerVoid < 0.08 && report.bottomDark < 0.25,
  edgeIsContent: report.edgeRingStd >= 10,
};
/**
 * A promo ground is not a place, so it is not judged as one. The three properties come from the brief in
 * docs/background-store-styles.md and their numbers are calibrated on the first three grounds plus two
 * controls, not invented:
 *
 * - the control for "dead flat" is the promo renderer's own two grounds (lib.py green_bg/cream_bg): they are
 *   pure gradients, and measured high-frequency energy is 0.00 - a gradient is not texture, exactly as the
 *   brief says. The three calibration grounds measure 0.81, 0.98 and 1.27.
 * - the control for "busy" is two place plates: a kids daylight kitchen at 5.72 and a painted night harbour
 *   at 4.03. A ground has to sit well under those, because the type has to win the frame.
 * - crops are measured at the two shapes the family must serve, 390x844 and 1280x800, taken as centre crops
 *   of the 1280x844 native frame: the calibration grounds keep 0.95-1.19 of the frame's spread in both, so
 *   a ground whose texture lives in one corner is the failure this catches.
 */
function promoStats(path) {
  const w = 640;
  const h = Math.round((w * 844) / 1280);
  const buf = execFileSync("ffmpeg", ["-v", "error", "-i", path, "-vf", `scale=${w}:${h},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 32 * 1024 * 1024 });
  const at = (x, y) => buf[y * w + x];
  const spread = (x0, x1, y0, y1) => {
    let sum = 0, sq = 0, n = 0;
    for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) { const v = at(x, y); sum += v; sq += v * v; n += 1; }
    const mean = sum / n;
    return Math.sqrt(Math.max(0, sq / n - mean * mean));
  };
  let hfSum = 0, hfN = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w - 1; x += 2) { hfSum += Math.abs(at(x + 1, y) - at(x, y)); hfN += 1; }
  const frame = spread(0, w, 0, h);
  const portraitHalf = Math.round((w * (390 / 1280)) / 2);
  const landscapeHalf = Math.round((h * (800 / 844)) / 2);
  const portrait = spread(w / 2 - portraitHalf, w / 2 + portraitHalf, 0, h);
  const landscape = spread(0, w, h / 2 - landscapeHalf, h / 2 + landscapeHalf);
  return {
    texture: Math.round((hfSum / Math.max(1, hfN)) * 100) / 100,
    frameStd: Math.round(frame * 10) / 10,
    topStd: Math.round(spread(0, w, 0, Math.round(h * 0.18)) * 100) / 100,
    lowStd: Math.round(spread(0, w, Math.round(h * 0.66), h) * 100) / 100,
    portraitKeep: Math.round((portrait / Math.max(0.001, frame)) * 100) / 100,
    landscapeKeep: Math.round((landscape / Math.max(0.001, frame)) * 100) / 100,
  };
}

if (family === "promo") {
  const g = promoStats(image);
  report.promo = g;
  // `edgeIsContent` is restated for this family rather than reused. As implemented it measures variation
  // around the outer ring, which is a good proxy for "bare paper left as a margin" in a painting and a
  // meaningless one for a colour field, where a quiet edge is the point. The property it is trying to
  // measure is "the field reaches the frame edge", so that is what is measured: the ring's mean against
  // the frame's mean. Calibrated against the plate the old test exists for - painted-courtyard-v1, a
  // painting with a bare toned-paper margin - which sits 55.9 apart, while the three calibration grounds
  // sit 0.1, 0.1 and 0.4 apart. A field that stops short of the edge, or a vignette, fails at 8.
  const edgeReaches = Math.abs(report.edgeRingMean - report.frameMeanAll) <= 8;
  report.checks = {
    edgeIsContent: edgeReaches,
    paletteClean: report.purpleShare < 0.03 && report.greenShare < 0.6,
    // Quiet where the caption goes: both bands well under a place plate's 9-23.
    quietWhereCaptionGoes: g.topStd <= 6 && g.lowStd <= 8,
    // Not dead flat: the renderer's pure gradients measure 0.00, the calibration grounds 0.81-1.27.
    carriesTexture: g.texture >= 0.35,
    // Survives both crops: the centre crops keep most of the field's spread.
    survivesCrop: g.portraitKeep >= 0.6 && g.landscapeKeep >= 0.6,
    // Inverted from the place family: a ground that reads as a place has failed.
    doesNotReadAsPlace: report.cornerVoid < 0.08 && report.bottomDark < 0.25,
  };
  report.verdict = Object.values(report.checks).every(Boolean) ? "pass" : "fail";
  if (args.includes("--json")) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`${report.verdict.toUpperCase()}  ${Object.entries(report.checks).map(([k, v]) => `${v ? "ok" : "FAIL"} ${k}`).join("  ")}`);
    console.log(`  texture ${g.texture}  frameStd ${g.frameStd}  topStd ${g.topStd}  lowStd ${g.lowStd}  keep portrait ${g.portraitKeep} landscape ${g.landscapeKeep}  edge ring mean ${report.edgeRingMean} vs frame ${report.frameMeanAll}`);
  }
  process.exit(report.verdict === "pass" ? 0 : 1);
}

/**
 * The ink-wash family's own reading, made executable, so its failure sentence is a measurement and not a
 * preference: *if the frame is grey fog with no dry edge anywhere, it is not ink.*
 *
 * Three properties, all taken from the register's material rules, each calibrated on the three calibration
 * plates and on two controls built from the failure sentence itself:
 *
 * - `dryEdgeIsContent`: the share of neighbouring pixel pairs that step by 8 levels or more. The dried edge
 *   is the thing the family is named for, and this is what "there is an edge somewhere" means as a number.
 *   Calibration plates 0.252, 0.270, 0.190. A pure vertical gradient (the fog control) measures 0.000, and
 *   the same calibration plate blurred at 18px - grey fog *made from a good plate*, so it has the right
 *   values and no edges - measures 0.008. The floor is 0.06, three times under the lowest plate and seven
 *   times over the blur.
 * - `paperIsLight` and `inkIsDark`: the 98th and 2nd luminance percentiles. Bare paper is the light in this
 *   family, so the top of the range has to be paper, and the ink has to actually be dark. Plates 224-239
 *   against a floor of 190, and 39, 43, 88 against a ceiling of 100. The fog control sits at 211 and 124:
 *   it has paper light and no ink, which is exactly what a grey field is.
 * - `paletteClean`: neutral ink, one warm accent, nothing else. The accent is read as the share of strongly
 *   ochre pixels, not as `warmShare` and not as the largest bright blob. Both of those are brightness
 *   readings, and in this family bare paper is the light: the room at dusk has its doorway and the light on
 *   the floor joined into one bright region of 0.127 of the frame - the register's own composition - so a
 *   brightness ceiling would refuse the family for doing what it is told. The plates measure 0.0005 to
 *   0.0082 of ochre; a solid ochre field measures 1.000.
 *
 * What it does not catch, written down so the next person knows its shape: a multi-colour watercolour whose
 * colours happen to be neutral; a wash with one hard edge and soft fog everywhere else; bloom structure that
 * is absent while edges are present; and every question of composition. Those are eye checks. This exists to
 * catch the cheap failure - a grey field - so the eye is spent on the expensive ones.
 */
function inkWashStats() {
  const sorted = Array.from(lum).sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * q)))];
  let steps = 0, pairs = 0;
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W - 1; x += 1) { if (Math.abs(lum[y * W + x + 1] - lum[y * W + x]) >= 8) steps += 1; pairs += 1; }
  for (let y = 0; y < H - 1; y += 1) for (let x = 0; x < W; x += 1) { if (Math.abs(lum[(y + 1) * W + x] - lum[y * W + x]) >= 8) steps += 1; pairs += 1; }
  // The warm accent, as a share of strongly ochre pixels. This is measured here rather than reused from
  // `warmShare`, because `warmShare` is a *brightness* reading (pixels above the highlight threshold) and in
  // this family bare paper is the light: the room at dusk has a doorway and the light it throws on the floor
  // joined into one bright blob of 0.127 of the frame, which is the register's own composition, not a second
  // warm source. The accent is a hue, so it is read as a hue: red 55+ above blue, and not so dark that the
  // measurement is noise. Calibration plates 0.0005 / 0.0018 / 0.0048 / 0.0082; a solid ochre field, the
  // control for "the accent became the picture", measures 1.000. The ceiling is 0.05.
  // Neutrality: the ink must be neutral, not merely free of green and violet. The greenShare and purpleShare
  // readings cannot see a *blue* cast, so a plate whose shadows drifted to indigo passed every number the
  // family had while sitting in a different palette from its siblings - one hue too many, which the owner
  // caught by eye. This measures it: the share of non-accent pixels whose Lab b* is below -3, i.e. actually
  // blue rather than warm-neutral paper. Measured across the ten plates: nine read 0.0000, the indigo one
  // 0.0262. Ceiling 0.005. The 5th percentile of b* is printed beside it as the evidence, because a share can
  // hide a small very-blue region that a percentile will not.
  // The accent is also measured at delivery size, and the floor is set from that reading, not from the thumbnail
  // the rest of the checker reads. The reason is the owner's: these are film backgrounds at 1080p, and an accent
  // visible where it will be seen but invisible at 216x384 is not a defect in the plate - it is an instrument
  // calibrated at the wrong resolution. Two plates in one session were re-made for exactly that, which is the
  // cost of measuring the wrong size: good work refused.
  const accentAt = (width, height) => {
    const raw2 = execFileSync("ffmpeg", ["-v", "error", "-i", image, "-vf", `scale=${width}:${height},format=rgb24`, "-f", "rawvideo", "-"], { maxBuffer: 64 * 1024 * 1024 });
    let n = 0;
    for (let i = 0; i < raw2.length; i += 3) {
      if (raw2[i] - raw2[i + 2] >= 55 && raw2[i] >= 110) n += 1;
    }
    return { px: n, share: Math.round((n / (width * height)) * 10000) / 10000 };
  };
  const delivery = accentAt(1080, 1920);
  let accent = 0;
  let blue = 0;
  let kept = 0;
  const bStars = [];
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const { r, g, b } = px(x, y);
    if (r - b >= 55 && r >= 110) { accent += 1; continue; }
    kept += 1;
    const lin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const R = lin(r), G = lin(g), B = lin(b);
    const X = (0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047;
    const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
    const Z = (0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883;
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const bStar = 200 * (f(Y) - f(Z));
    if (bStar < -3) blue += 1;
    bStars.push(bStar);
  }
  bStars.sort((a, b) => a - b);
  return {
    inkP2: at(0.02),
    paperP98: at(0.98),
    dryEdge: Math.round((steps / pairs) * 1000) / 1000,
    accentShare: Math.round((accent / (W * H)) * 10000) / 10000,
    accentPx: accent,
    deliveryAccentPx: delivery.px,
    deliveryAccentShare: delivery.share,
    blueShare: Math.round((blue / Math.max(1, kept)) * 10000) / 10000,
    bStarP05: Math.round(bStars[Math.round((bStars.length - 1) * 0.05)] * 100) / 100,
  };
}

/**
 * The shadow-theatre family's reading, set from its three calibration plates - a street at dusk, water under a
 * lamp, a mountain at dawn - and from the constraint the register names for it: the light is the subject, so the
 * family is the one that can drift into a large bright field and fight the text laid over it.
 *
 * Four properties, all measured, all with the plates' numbers beside them:
 *
 * - `groundIsLit`: the 95th luminance percentile is the lit ground, floor 170. Plates 214 / 204 / 184.
 * - `groundIsWarm`: the share of pixels that are warm and lit (red 25+ above blue, luminance above 90), floor
 *   0.25. Plates 0.461 / 0.495 / 0.479. A cool ground is not a lit surface, and this is the only family in the
 *   store with no cool colour in it at all.
 * - `silhouettesAreFlat`: the standard deviation of luminance inside the dark shapes (below 60), ceiling 20.
 *   Plates 13.8 / 8.4 / 9.9. This is the family's failure sentence as a number - *if the dark shapes are lit, it
 *   is not shadow-theatre* - because modelling inside a silhouette is exactly luminance varying within it.
 * - `carriesTheCaption`: dark share at least 0.30 of the frame and bright share (above 150) at most 0.45. Plates
 *   0.49/0.44/0.51 dark and 0.295/0.287/0.235 bright, against an ink-wash plate at 0.59 bright - which is the
 *   plate the constraint exists to keep out of this family. Text needs somewhere dark to sit; the style gives it
 *   and the style can also take it away.
 */
function shadowStats() {
  const sorted = Array.from(lum).sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.round((sorted.length - 1) * q))];
  let dark = 0, bright = 0, warmLit = 0, darkSum = 0, darkSq = 0, cool = 0;
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const { r, g, b } = px(x, y);
    const l = lum[y * W + x];
    if (l < 60) { dark += 1; darkSum += l; darkSq += l * l; }
    if (l > 150) bright += 1;
    if (r - b >= 25 && l > 90) warmLit += 1;
    if (b - r > 12) cool += 1;
  }
  const n = W * H;
  const darkMean = dark ? darkSum / dark : 0;
  return {
    groundP95: at(0.95),
    darkShare: Math.round((dark / n) * 1000) / 1000,
    brightShare: Math.round((bright / n) * 1000) / 1000,
    warmLitShare: Math.round((warmLit / n) * 1000) / 1000,
    coolShare: Math.round((cool / n) * 10000) / 10000,
    silhouetteStd: dark ? Math.round(Math.sqrt(Math.max(0, darkSq / dark - darkMean * darkMean)) * 10) / 10 : 0,
  };
}

report.checks = family === "shadow" || family === "shadow-theatre"
  ? (() => {
      const sh = shadowStats();
      report.shadow = sh;
      return {
        // Restated for this family rather than reused. `cornerVoid` asks whether a painting left bare paper as a
        // margin; in a shadow-theatre plate the corners are the cut shapes themselves, so street/dusk reads 0.57 of
        // corner void for having dark buildings in every corner - the opposite of the fault. What the family needs
        // from the frame edge is that the shadow reaches it, which is `edgeIsContent` unchanged.
        // Restated again for this family, for the same reason holdsBehindCaption was: `edgeIsContent` asks whether
        // the ring varies, and a plate whose dark cuts reach the frame's edge on every side has a ring that is
        // uniformly *dark* - room/rain reads 3.7 of ring variation with the ring at 9.4 against a frame of 51.5.
        // The fault the property names is a bare lit margin, so a ring far darker than the frame is content too.
        edgeIsContent: report.edgeRingStd >= 10 || report.edgeRingMean <= report.frameMeanAll - 20,
        groundIsLit: sh.groundP95 >= 170,
        groundIsWarm: sh.warmLitShare >= 0.25 && sh.coolShare <= 0.005,
        silhouettesAreFlat: sh.silhouetteStd <= 20,
        carriesTheCaption: sh.darkShare >= 0.3 && sh.brightShare <= 0.45,
        paletteClean: report.greenShare < 0.03 && report.purpleShare < 0.03,
      };
    })()
  : family === "ink-wash"
  ? (() => {
      const ink = inkWashStats();
      report.ink = ink;
      return {
        ...commonChecks,
        dryEdgeIsContent: ink.dryEdge >= 0.06,
        paperIsLight: ink.paperP98 >= 190,
        inkIsDark: ink.inkP2 <= 100,
        paletteClean:
          report.greenShare < 0.03 &&
          report.purpleShare < 0.03 &&
          ink.deliveryAccentShare <= (INK_ACCENT_CEILINGS[base] ?? INK_ACCENT_CEILING),
        // One warm stroke, or the one plate named above and nothing else. See UNACCENTED_INK_PLATES.
        // The floor is read at delivery size; the 216x384 share is reported beside it as a warning, never a refusal.
        accentIsDeliberate: ink.deliveryAccentShare >= 0.0005 || UNACCENTED_INK_PLATES.includes(base),
        inkIsNeutral: ink.blueShare <= 0.005,
      };
    })()
  : family === "kids"
  ? {
      ...commonChecks,
      // One sun: a bright frame with one quadrant clearly brighter than the one opposite it, which is a
      // directional sun rather than a flat fill. Calibrated on the first kids plates.
      //
      // What it does NOT catch, written down so the next person knows its shape: two suns in adjacent
      // quadrants whose light happens to sum the same on each side of the frame; light drawn from a
      // window that lights nothing; a shadow running the wrong way for the bright side; and a frame that
      // is bright overall because it is washed out rather than because the sun is out. Those are eye
      // checks, and this test exists to catch the cheap failures so the eye is spent on the expensive
      // ones.
      //
      // Known blind spot, measured rather than guessed: canopy light. `kids-forest-path` is lit by broad
      // beams through trees and fails all three readings - quadrant ratio 1.02, ground slope 0.22, beam
      // run 0.086 of the frame with elongation 1.3. Three attempts at a measurable beam property were
      // made and none separated it from the plates the eye rejects: a local-brightness run (8.6% of the
      // frame, not concentrated), the elongation of the largest bright blob (1.3, and the beam fan is a
      // gradient rather than a streak), and the R-squared of a directional 1-D model (0.29, against 0.23
      // for the flat midday plate that should fail). The plate is in the store on the owner's reading,
      // recorded in the register as such, and the checker still says no - which is the honest state: the
      // machine cannot see this kind of light, and nobody should read its pass as the only proof.
      // One sun: bright, and either a clear quadrant ratio or a steady slope across the ground - the
      // slope is what a real shadow shows and it survives a bright sky and pale sand filling the top
      // quadrants, which is what the ratio alone kept failing.
      // Light and depth, restated from the property rather than from the sun. The three sun readings are
      // still measured and printed as evidence, but they are proxies: a rainy window, a moonlit sky or a
      // canopy all have a source and depth and can miss every one of them. This asks the question the
      // family actually needs answered - is there a source, and does the frame have depth because of it -
      // and it is the same reading for a sunlit garden, an overcast afternoon and a lamp at night.
      //
      // The absolute brightness floor is gone, and the reason is the reading's own sentence: "is there a
      // source, and does the frame have depth because of it". A floor on the frame mean was a daylight
      // proxy that survived the restatement by accident. It admitted nothing the two relative clauses do
      // not: measured across all twelve kids plates, every one passes with or without it, and the only
      // verdict it ever changed was the night bedroom's - a room lit by one lamp has a frame mean of 57
      // and a brightest block of 122, which is a source and depth by any reading except one that secretly
      // means "daylight". Dropping it is the smaller change: the two relative clauses still refuse a flat
      // frame of any brightness, because a frame with no source has its brightest block near its mean.
      oneSunDirection:
        report.brightBlock >= report.frameMean + 25 &&
        report.brightBlock - report.darkBlock >= 45,
      // Kids content may show foliage; purple and neon stay out.
      paletteClean: report.purpleShare < 0.03 && report.greenShare < 0.35,
    }
  : {
      ...commonChecks,
      // One light: a bounded highlight (a lamp on a surface), or moonlight - one coherent source whose
      // light falls on one large surface, in a cool frame, with the source high where the moon is.
      //
      // OR the frame has a source and depth, which is the same property the kids family measures and the
      // reason it is here: the matrix asks these families for dawn, full day, overcast, dusk, rain and haze
      // as well as night, and a bounded warm blob is a night test. A daylit place with a sky and a floor has
      // a source and depth without a lamp in it, and refusing it would mean the matrix can plan those cells
      // and nothing can ever fill them. Measured before it was added: all 23 existing place plates pass both
      // readings, so this changes no verdict that already existed - it only stops refusing a lit frame for
      // not being a night frame. A flat, evenly-lit picture still fails, because its brightest block sits
      // near its mean.
      oneLightSource:
        (report.warmShare >= 0.001 && report.warmLargestBlob <= 0.05) ||
        report.moonlit === true ||
        (report.brightBlock >= report.frameMean + 25 && report.brightBlock - report.darkBlock >= 45),
      paletteClean: report.greenShare < 0.03 && report.purpleShare < 0.03,
    };
report.verdict = Object.values(report.checks).every(Boolean) ? "pass" : "fail";

if (args.includes("--json")) {
  console.log(JSON.stringify(report, null, 2));
} else {
  const line = Object.entries(report.checks).map(([k, v]) => `${v ? "ok" : "FAIL"} ${k}`).join("  ");
  console.log(`${report.verdict.toUpperCase()}  ${line}`);
  if (report.shadow) console.log(`  ground p95 ${report.shadow.groundP95}  warm-lit ${report.shadow.warmLitShare}  cool ${report.shadow.coolShare}  silhouette std ${report.shadow.silhouetteStd}  dark ${report.shadow.darkShare}  bright ${report.shadow.brightShare}`);
  if (report.ink) console.log(`  dry edge ${report.ink.dryEdge}  paper p98 ${report.ink.paperP98}  ink p2 ${report.ink.inkP2}  ochre accent ${report.ink.deliveryAccentShare} at delivery (${report.ink.deliveryAccentPx} px) / ${report.ink.accentShare} at 216x384 (${report.ink.accentPx} px${report.ink.accentShare < 0.0005 ? ", below the floor at thumbnail size - warning only" : ""})  blue share ${report.ink.blueShare} (b* p05 ${report.ink.bStarP05})`);
  console.log(`  darkFloor p5 ${report.darkFloor}${DARK_FLOOR_ENFORCED.includes(family) ? ` (must be <= ${DARK_FLOOR})` : DARK_FLOOR_RECORDED.includes(family) ? " (recorded only)" : " (exempt for this family)"}  lowerThird ${report.lowerThirdMean}  `);
  console.log(`  flat ${report.flatShare}  bandStd ${report.bandStd}  cornerVoid ${report.cornerVoid}  bottomDark ${report.bottomDark}  warm ${report.warmShare}/${report.warmLargestBlob}  lamp ${report.warmBlobLuminance} vs frame ${report.frameMeanLuminance}  green ${report.greenShare}  purple ${report.purpleShare}  cool ${report.paletteCool}  moonlit ${report.moonlit}`);
}
