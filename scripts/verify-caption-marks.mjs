// Does the Quran caption face actually attach its harakat?
//
// This exists because it did not, and nothing noticed. On 2026-12-14 a render went to YouTube with the
// letters shaped and every haraka laid out on its own advance in a row a line above them: Noto Naskh
// Arabic, which the composition asked for after a 2026-12-13 commit fixed a different font's notdef boxes.
// The automated QA looked at contrast, frame difference and burned-in lettering. None of those can see a
// mark that is not on its letter, so the chain passed it twice.
//
// The check is a comparison against a known-good render of the same string through the same path: one ASS
// line, one verse, libass, the vendored fonts directory. The shipped family must match the reference; the
// face that broke must not, or the comparison could not fail and would be worthless.
//
// Usage: node scripts/verify-caption-marks.mjs
// Needs ffmpeg with libass on PATH (the video worker installs it). Run from the repository root.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PNG } from "pngjs";
import { CAPTION_FONT_FILES, captionFontFileFor } from "../src/features/videos/services/caption-font-availability.ts";

const VERSE = "فَسُبْحَٰنَ ٱللَّهِ حِينَ تُمْسُونَ وَحِينَ تُصْبِحُونَ";
const SHIPPED_FAMILY = "Amiri";
const BROKEN_FAMILY = "Noto Naskh Arabic";
const FIXTURES = path.join(process.cwd(), "scripts", "tests", "fixtures", "caption-mark-attachment");
const REFERENCE = path.join(FIXTURES, "amiri-attached.png");
// A different ffmpeg build can move an edge by a pixel; a different face moves whole glyphs.
const MATCH_TOLERANCE = 0.06;

function assFor(family) {
  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1080",
    "PlayResY: 1920",
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    "Style: Verse," + family + ",62,&H00FFFFFF,&H00000000,&H00101513,&H9A07110E,0,0,0,0,100,100,0,0,1,3,2,5,100,100,190,1",
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 1,0:00:00.00,0:00:02.00,Verse,,0,0,0,,{\\an5\\pos(540,900)}" + VERSE,
    "",
  ].join("\n");
}

function render(family, dir) {
  const assPath = path.join(dir, family.replace(/\s+/g, "-") + ".ass");
  const pngPath = path.join(dir, family.replace(/\s+/g, "-") + ".png");
  writeFileSync(assPath, assFor(family), "utf8");
  const fontsDir = path.join(process.cwd(), "public", "fonts");
  const result = spawnSync(
    "ffmpeg",
    ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=0x0E1107:s=1080x1920:d=1",
      "-vf", "subtitles=" + assPath + ":fontsdir=" + fontsDir, "-frames:v", "1", pngPath],
    { encoding: "utf8" },
  );
  if (result.status !== 0) {
    console.error("[caption-marks] ffmpeg failed for " + family + ": " + (result.stderr || result.error));
    process.exit(1);
  }
  return pngPath;
}

/** Ink bounds of a frame, so two renders of the same string are compared on the same box. */
function inkBox(png) {
  let minX = png.width, maxX = -1, minY = png.height, maxY = -1;
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const p = (y * png.width + x) * 4;
      const lum = (png.data[p] * 299 + png.data[p + 1] * 587 + png.data[p + 2] * 114) / 1000;
      if (lum > 110) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return maxX < 0 ? null : { minX, maxX, minY, maxY };
}

function grayOf(png, box) {
  const w = box.maxX - box.minX + 1;
  const h = box.maxY - box.minY + 1;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const p = ((box.minY + y) * png.width + (box.minX + x)) * 4;
      out[y * w + x] = Math.round((png.data[p] * 299 + png.data[p + 1] * 587 + png.data[p + 2] * 114) / 1000);
    }
  }
  return { w, h, out };
}

/** Share of the reference's ink pixels that are not ink in the candidate, at the same place. */
function mismatch(reference, candidate) {
  if (reference.w !== candidate.w || reference.h !== candidate.h) return 1;
  let ink = 0;
  let missed = 0;
  for (let i = 0; i < reference.out.length; i += 1) {
    const refInk = reference.out[i] > 110;
    const candInk = candidate.out[i] > 110;
    if (refInk) ink += 1;
    if (refInk !== candInk) missed += 1;
  }
  return ink === 0 ? 1 : missed / ink;
}

if (!existsSync(REFERENCE)) {
  console.error("[caption-marks] no reference frame at " + REFERENCE);
  process.exit(1);
}
const shippedFile = captionFontFileFor(SHIPPED_FAMILY);
if (!shippedFile || !existsSync(path.join(process.cwd(), "public", "fonts", shippedFile))) {
  console.error("[caption-marks] the shipped Quran family " + SHIPPED_FAMILY + " has no vendored file; families: " +
    Object.keys(CAPTION_FONT_FILES).join(", "));
  process.exit(1);
}

const dir = mkdtempSync(path.join(tmpdir(), "caption-marks-"));
const referenceBox = inkBox(PNG.sync.read(readFileSync(REFERENCE)));
if (!referenceBox) {
  console.error("[caption-marks] the reference frame has no ink; it cannot be a reference.");
  process.exit(1);
}
const referenceGray = grayOf(PNG.sync.read(readFileSync(REFERENCE)), referenceBox);

const shippedPng = PNG.sync.read(readFileSync(render(SHIPPED_FAMILY, dir)));
const shippedBox = inkBox(shippedPng);
if (!shippedBox) {
  console.error("[caption-marks] the " + SHIPPED_FAMILY + " render has no ink at all.");
  process.exit(1);
}
const shippedMismatch = mismatch(referenceGray, grayOf(shippedPng, shippedBox));

const brokenPng = PNG.sync.read(readFileSync(render(BROKEN_FAMILY, dir)));
const brokenBox = inkBox(brokenPng);
const brokenMismatch = brokenBox ? mismatch(referenceGray, grayOf(brokenPng, brokenBox)) : 1;

console.log("[caption-marks] " + SHIPPED_FAMILY + " vs reference: " + (shippedMismatch * 100).toFixed(1) + "% of ink differs");
console.log("[caption-marks] " + BROKEN_FAMILY + " vs reference: " + (brokenMismatch * 100).toFixed(1) + "% of ink differs");

if (brokenMismatch <= MATCH_TOLERANCE) {
  console.error("[caption-marks] the face that shipped detached harakat matches the reference, so this check cannot fail. Fix the check, not the threshold.");
  process.exit(1);
}
if (shippedMismatch > MATCH_TOLERANCE) {
  console.error(
    "[caption-marks] the Quran caption face does not render the reference verse the way it was verified: " +
      (shippedMismatch * 100).toFixed(1) + "% of its ink is not where the known-good render has it. " +
      "Either the family changed, the font file changed, or libass is no longer attaching the marks.",
  );
  process.exit(1);
}
console.log("[caption-marks] ok - " + SHIPPED_FAMILY + " renders the reference verse, and the broken face does not match it.");
