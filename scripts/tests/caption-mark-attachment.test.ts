import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import {
  MARK_TOLERANCE,
  assertCaptionMarksAttached,
  compareMarkLayout,
  markLayout,
} from "../../src/features/videos/services/caption-mark-attachment";
import { QURAN_CAPTION_MARK_REFERENCE, captionMarkReferenceFor } from "../../src/features/videos/services/caption-mark-reference";

// Two frames, one path, one string, one libass run, one frame each, changing only the family.
// naskh-detached.png is the verse as it published on 2026-12-14: the marks float in a row above
// the words. amiri-attached.png is the same verse in the face the Quran preset now asks for, with
// every mark on its letter. The check has to separate exactly these two, or it is not a check.

const fixtureDir = path.join(process.cwd(), "scripts", "tests", "fixtures", "caption-marks");

function frame(name: string) {
  const png = PNG.sync.read(readFileSync(path.join(fixtureDir, name)));
  const gray = new Uint8Array(png.width * png.height);
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) gray[i] = png.data[p];
  return { width: png.width, height: png.height, gray };
}

const attached = frame("amiri-attached.png");
const detached = frame("naskh-detached.png");

// The reference constant is the attached frame's own layout, so the two cannot drift apart: a
// regenerated fixture that moved the marks would fail here rather than quietly redefining what
// "attached" means.
const layout = markLayout(attached);
assert.ok(layout, "the attached frame draws something");
assert.ok(layout!.marks.length >= 20, "a verse with its diacritics has many marks: " + layout!.marks.length);
assert.equal(
  compareMarkLayout(attached, QURAN_CAPTION_MARK_REFERENCE)!.attached,
  true,
  "the committed reference still describes the attached frame",
);

// The frame that shipped fails, and it fails on most of its marks rather than on one edge case.
const broken = compareMarkLayout(detached, QURAN_CAPTION_MARK_REFERENCE);
assert.ok(broken, "the detached frame draws something, so the check has a verdict on it");
assert.equal(broken!.attached, false, "the Noto Naskh frame is refused");
assert.ok(broken!.moved > QURAN_CAPTION_MARK_REFERENCE.marks.length / 2, "most marks are off their letter: " + broken!.moved);
assert.ok(broken!.worst > MARK_TOLERANCE * 4, "the worst mark is far outside tolerance: " + broken!.worst.toFixed(2));
assert.throws(
  () => assertCaptionMarksAttached(detached, QURAN_CAPTION_MARK_REFERENCE, "Noto Naskh Arabic"),
  /detached-mark defect/,
  "the render path refuses the face that shipped the defect, by name",
);

// The face the preset now selects passes.
const good = compareMarkLayout(attached, QURAN_CAPTION_MARK_REFERENCE);
assert.equal(good!.attached, true, "the Amiri frame passes");
assert.equal(good!.moved, 0);
assert.doesNotThrow(() => assertCaptionMarksAttached(attached, QURAN_CAPTION_MARK_REFERENCE, "Amiri"));

// A frame with no ink is not a pass: it proves nothing about the marks.
const blank = { width: 200, height: 120, gray: new Uint8Array(200 * 120).fill(10) };
assert.equal(compareMarkLayout(blank, QURAN_CAPTION_MARK_REFERENCE), null);
assert.throws(
  () => assertCaptionMarksAttached(blank, QURAN_CAPTION_MARK_REFERENCE, "Amiri"),
  /proves nothing/,
);

// A frame that lost most of its marks is refused too: an unmarked verse is as wrong as a
// misplaced one, so a face that drops diacritics cannot pass by drawing fewer of them.
const inflated = {
  letters: QURAN_CAPTION_MARK_REFERENCE.letters,
  marks: [
    ...QURAN_CAPTION_MARK_REFERENCE.marks,
    ...QURAN_CAPTION_MARK_REFERENCE.marks.map((m) => ({ x: m.x + 3, y: m.y })),
  ],
};
const lost = compareMarkLayout(attached, inflated);
assert.equal(lost!.attached, false, "a frame with half the expected marks is refused");
assert.match(
  (() => {
    try {
      assertCaptionMarksAttached(attached, inflated, "Amiri");
      return "";
    } catch (error) {
      return (error as Error).message;
    }
  })(),
  /away from where the verified face puts them/,
);

// Only the face that was looked at has a reference. Anything else is a gap, not a pass.
assert.equal(captionMarkReferenceFor("Amiri"), QURAN_CAPTION_MARK_REFERENCE);
assert.equal(captionMarkReferenceFor("Noto Naskh Arabic"), null);
assert.equal(captionMarkReferenceFor("Comic Sans"), null);

console.log("caption-mark-attachment: ok — " + broken!.moved + " of " + QURAN_CAPTION_MARK_REFERENCE.marks.length + " marks off on the detached frame, 0 on the attached one");
