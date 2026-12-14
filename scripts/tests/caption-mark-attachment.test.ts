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
import {
  QURAN_CAPTION_MARK_REFERENCES,
  captionMarkReferencesFor,
} from "../../src/features/videos/services/caption-mark-reference";

// Four frames, one path, one style block, one libass run each, changing only the family, the verse
// and the renderer. The check has to separate the frames where the marks are on their letters from
// the frames where they are not, and it has to do it on a verse that reproduces the defect:
//
//   amiri-attached.png         108:1, Amiri, shipped renderer        -> marks look right
//   naskh-detached.png         108:1, Noto Naskh, shipped renderer   -> marks float above
//   amiri-3017-production.png  30:17, Amiri, shipped renderer        -> marks float above
//   amiri-3017-attached.png    30:17, Amiri, renderer with mark offsets applied -> marks on letters
//
// The third line is the lesson. The first two frames were the whole calibration until a real verse
// shipped with detached marks while this check was green, because 108:1 is the one verse that comes
// out acceptable in Amiri on the shipped renderer.

const fixtureDir = path.join(process.cwd(), "scripts", "tests", "fixtures", "caption-marks");

function frame(name: string) {
  const png = PNG.sync.read(readFileSync(path.join(fixtureDir, name)));
  const gray = new Uint8Array(png.width * png.height);
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) gray[i] = png.data[p];
  return { width: png.width, height: png.height, gray };
}

const verse1081Amiri = frame("amiri-attached.png");
const verse1081Naskh = frame("naskh-detached.png");
const verse3017Production = frame("amiri-3017-production.png");
const verse3017Attached = frame("amiri-3017-attached.png");

const byText = (text: string) => {
  const found = QURAN_CAPTION_MARK_REFERENCES.find((r) => r.text === text);
  assert.ok(found, "a reference exists for " + text);
  return found!;
};
const reference1081 = byText("إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ").layout;
const reference3017 = byText("فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ").layout;

// Each reference is the attached frame's own layout, so the two cannot drift apart: a regenerated
// fixture that moved the marks would fail here rather than quietly redefining "attached".
for (const [name, image, reference] of [
  ["amiri-attached.png", verse1081Amiri, reference1081],
  ["amiri-3017-attached.png", verse3017Attached, reference3017],
] as const) {
  const layout = markLayout(image);
  assert.ok(layout, name + " draws something");
  assert.ok(layout!.marks.length >= 20, "a verse with its diacritics has many marks: " + layout!.marks.length);
  const report = compareMarkLayout(image, reference);
  assert.equal(report!.attached, true, "the committed reference still describes " + name);
  assert.equal(report!.moved, 0, "every mark in " + name + " matches its reference");
}

// 30:17 on the shipped renderer is refused, and by a wide margin rather than on one edge case.
const production = compareMarkLayout(verse3017Production, reference3017);
assert.ok(production, "the shipped 30:17 frame draws something, so the check has a verdict on it");
assert.equal(production!.attached, false, "30:17 on the shipped renderer is refused");
assert.ok(
  production!.moved > reference3017.marks.length / 2,
  "most of its marks are off their letter: " + production!.moved + " of " + reference3017.marks.length,
);
assert.ok(production!.worst > MARK_TOLERANCE * 2, "the worst mark is far outside tolerance: " + production!.worst.toFixed(2));
assert.throws(
  () => assertCaptionMarksAttached(verse3017Production, reference3017, "Amiri"),
  /detached-mark defect/,
  "the render path refuses a verse whose marks are detached, in the face it ships with",
);

// The Noto Naskh frame from 2026-12-14 is refused on the probe verse too.
const naskh = compareMarkLayout(verse1081Naskh, reference1081);
assert.ok(naskh, "the detached frame draws something, so the check has a verdict on it");
assert.equal(naskh!.attached, false, "the Noto Naskh frame is refused");
assert.ok(naskh!.moved > reference1081.marks.length / 2, "most marks are off their letter: " + naskh!.moved);
assert.ok(naskh!.worst > MARK_TOLERANCE * 4, "the worst mark is far outside tolerance: " + naskh!.worst.toFixed(2));

// And the reason this file has four frames instead of two: the same renderer, the same face, one
// verse passes and the other does not. If this ever stops being true, the second verse can go.
assert.equal(
  compareMarkLayout(verse1081Amiri, reference1081)!.attached,
  true,
  "108:1 in Amiri passes on the shipped renderer, which is why one verse was not a check",
);

// A frame with no ink is not a pass: it proves nothing about the marks.
const blank = { width: 200, height: 120, gray: new Uint8Array(200 * 120).fill(10) };
assert.equal(compareMarkLayout(blank, reference3017), null);
assert.throws(() => assertCaptionMarksAttached(blank, reference3017, "Amiri"), /proves nothing/);

// A frame that lost most of its marks is refused too: an unmarked verse is as wrong as a
// misplaced one, so a face that drops diacritics cannot pass by drawing fewer of them.
const inflated = {
  letters: reference3017.letters,
  marks: [...reference3017.marks, ...reference3017.marks.map((m) => ({ x: m.x + 3, y: m.y }))],
};
assert.equal(compareMarkLayout(verse3017Attached, inflated)!.attached, false, "a frame with half the expected marks is refused");

// Only the face that was looked at has references. Anything else is a gap, not a pass.
assert.deepEqual(captionMarkReferencesFor("Amiri"), QURAN_CAPTION_MARK_REFERENCES);
assert.equal(captionMarkReferencesFor("Noto Naskh Arabic"), null);
assert.equal(captionMarkReferencesFor("Comic Sans"), null);
assert.equal(QURAN_CAPTION_MARK_REFERENCES.length, 2, "both verses are asserted on every render");

console.log(
  "caption-mark-attachment: ok — 30:17 refuses " + production!.moved + " of " + reference3017.marks.length +
    " marks on the shipped renderer, 108:1 refuses " + naskh!.moved + " of " + reference1081.marks.length +
    " in Naskh, and both attached frames pass with 0",
);
