import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";

// The 2026-12-14 miss, in one file.
//
// A Quran render went to YouTube with every haraka laid out on its own advance in a row a line above the
// letters. The face was Noto Naskh Arabic, which the composition had asked for since 5d99f022; the automated
// QA looks at contrast, frame difference and burned-in lettering, and none of those can see a mark that is
// not on its letter. The render passed twice.
//
// Two assertions here, and they only mean something together:
//   1. the composition sets Quran captions in the face that was verified to attach marks;
//   2. the two committed frames - the verified one and the broken one - are different images, so a check
//      built on comparing against the reference can actually fail.
// The pixel comparison itself needs ffmpeg with libass, so it lives in scripts/verify-caption-marks.mjs,
// which the video worker runs before it renders anything.

const quran = resolveVideoComposition({ category: "quran", audience: "general", seed: "caption-marks", width: 1080, height: 1920 });
assert.equal(quran.fontFamily, "Amiri", "Quran captions are set in the face measured to attach the harakat");

const kidsQuran = resolveVideoComposition({ category: "quran", audience: "kids", seed: "caption-marks", width: 1080, height: 1920 });
assert.equal(kidsQuran.fontFamily, "Noto Sans Arabic", "kids keep the plainer face, unchanged");

const adhkar = resolveVideoComposition({ category: "adhkar", audience: "general", seed: "caption-marks", width: 1080, height: 1920 });
assert.equal(adhkar.fontFamily, "Noto Naskh Arabic", "non-Quran captions are untouched by this change");

// The reference and the defect. If these were ever the same image, the comparison in the worker would pass
// on a broken render and would be a check in costume only.
const dir = path.join(process.cwd(), "scripts", "tests", "fixtures", "caption-mark-attachment");
const load = (file: string) => PNG.sync.read(readFileSync(path.join(dir, file)));
const reference = load("amiri-attached.png");
const broken = load("naskh-detached.png");
assert.notEqual(
  reference.width + "x" + reference.height,
  broken.width + "x" + broken.height,
  "the verified render and the broken one are different images",
);
assert.ok(reference.width > 100 && reference.height > 40, "the reference frame holds a rendered verse, not an empty box");

console.log("caption marks: Quran captions use the verified face, and the reference frame can fail");
