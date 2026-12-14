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
import { buildCanonicalMarkProbeAss, buildProbeAss, canonicalMarkProbePosition } from "../../src/features/videos/services/caption-render-probe";

// Five frames, one path, one style block, one string, one frame each. Two are drawn with complex
// shaping, which applies the mark offsets; three with the shaping the shipped renderer used, which
// does not. The check has to separate them, and it has to do it on more than one verse:
//
//   amiri-attached.png         108:1, Amiri, complex shaping   -> marks on their letters
//   amiri-3017-attached.png    30:17, Amiri, complex shaping   -> marks on their letters
//   amiri-1081-production.png  108:1, Amiri, shipped shaping   -> marks in a row above the words
//   amiri-3017-production.png  30:17, Amiri, shipped shaping   -> marks in a row above the words
//   naskh-detached.png         108:1, Noto Naskh, shipped       -> marks in a row above the words
//
// The third line is the lesson. It is the frame that passed the first calibration, because that
// reference was read off a shipped-shaping frame: a check calibrated on the defect calls the defect
// correct. With the reference read from complex shaping, the same frame fails.

const videoWorkerSource = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

// The probe frame has to be the frame the references were read from. The first real render after
// the shaping fix failed a correct frame because the probe used the request's own caption style:
// a boxed caption merges its background with the letter bodies and moves the band the marks are
// measured against. These assertions are what stop that drifting back.
const canonical = buildCanonicalMarkProbeAss({
  family: "Amiri",
  size: 64,
  text: "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ",
  width: 1080,
  height: 1920,
});
assert.ok(
  canonical.includes("Style: Verse,Amiri,64,&H00FFFFFF,&H00000000,&H00101513,&H9A07110E,0,0,0,0,100,100,0,0,1,3,2,5,100,100,190,1"),
  "the canonical probe style is the style the fixtures were drawn with",
);
assert.ok(canonical.includes("\\pos(540,989)"), "the canonical probe sits where the fixtures sit");
// The probe rebuilds the ASS dialogue, and the first version dropped the override block with it, so
// the canonical frame was drawn at the style's default position instead of the reference's. That is
// what refused a correct render twice. The position has to survive the rebuild.
const rebuilt = buildProbeAss(canonical, "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ", canonicalMarkProbePosition(1080, 1920));
assert.ok(
  rebuilt.ass.includes("\\pos(540,989)"),
  "the probe line keeps the position the reference was read at",
);
assert.ok(
  videoWorkerSource.includes("override: canonicalMarkProbePosition(width, height)"),
  "the mark probe passes the reference position through",
);

assert.ok(
  videoWorkerSource.includes("assSource: buildCanonicalMarkProbeAss("),
  "the mark probe renders the canonical frame rather than the request's composition",
);
assert.ok(
  !/assSource: await readFile\(assPath, "utf8"\)[\s\S]{0,400}?caption-mark/.test(videoWorkerSource),
  "the mark probe must not measure the request's own style",
);
assert.ok(
  !/reference\.text === PROBE_ARABIC_TEXT[\s\S]{0,80}?\? probe/.test(videoWorkerSource),
  "no mark reference reuses the glyph probe: that frame carries the request's own caption style",
);

const fixtureDir = path.join(process.cwd(), "scripts", "tests", "fixtures", "caption-marks");

function frame(name: string) {
  const png = PNG.sync.read(readFileSync(path.join(fixtureDir, name)));
  const gray = new Uint8Array(png.width * png.height);
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) gray[i] = png.data[p];
  return { width: png.width, height: png.height, gray };
}

const byText = (text: string) => {
  const found = QURAN_CAPTION_MARK_REFERENCES.find((r) => r.text === text);
  assert.ok(found, "a reference exists for " + text);
  return found!.layout;
};
const reference1081 = byText("إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ");
const reference3017 = byText("فَسُبْحَانَ اللَّهِ حِينَ تَمْسُونَ");

const ATTACHED: Array<[string, ReturnType<typeof frame>, typeof reference1081]> = [
  ["amiri-attached.png", frame("amiri-attached.png"), reference1081],
  ["amiri-3017-attached.png", frame("amiri-3017-attached.png"), reference3017],
];
const DETACHED: Array<[string, ReturnType<typeof frame>, typeof reference1081]> = [
  ["amiri-1081-production.png", frame("amiri-1081-production.png"), reference1081],
  ["amiri-3017-production.png", frame("amiri-3017-production.png"), reference3017],
  ["naskh-detached.png", frame("naskh-detached.png"), reference1081],
];

// Each reference is its attached frame's own layout, so the two cannot drift apart: a regenerated
// fixture that moved the marks fails here rather than quietly redefining what "attached" means.
for (const [name, image, reference] of ATTACHED) {
  const layout = markLayout(image);
  assert.ok(layout, name + " draws something");
  assert.ok(layout!.marks.length >= 20, "a verse with its diacritics has many marks: " + layout!.marks.length);
  const report = compareMarkLayout(image, reference);
  assert.equal(report!.attached, true, "the committed reference still describes " + name);
  assert.equal(report!.moved, 0, "every mark in " + name + " matches its reference");
  assert.doesNotThrow(() => assertCaptionMarksAttached(image, reference, "Amiri"));
}

// Every shipped-shaping frame is refused, on both verses and in both faces, and by a wide margin
// rather than on one edge case.
for (const [name, image, reference] of DETACHED) {
  const report = compareMarkLayout(image, reference);
  assert.ok(report, name + " draws something, so the check has a verdict on it");
  assert.equal(report!.attached, false, name + " is refused");
  assert.ok(
    report!.moved > reference.marks.length / 2,
    "most of its marks are off their letter in " + name + ": " + report!.moved + " of " + reference.marks.length,
  );
  assert.ok(
    report!.worst > MARK_TOLERANCE * 2,
    "the worst mark in " + name + " is far outside tolerance: " + report!.worst.toFixed(2),
  );
  assert.throws(
    () => assertCaptionMarksAttached(image, reference, "Amiri"),
    /detached-mark defect/,
    "the render path refuses " + name,
  );
}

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
assert.equal(compareMarkLayout(frame("amiri-3017-attached.png"), inflated)!.attached, false, "a frame with half the expected marks is refused");

// Only the face that was looked at has references. Anything else is a gap, not a pass.
assert.deepEqual(captionMarkReferencesFor("Amiri"), QURAN_CAPTION_MARK_REFERENCES);
assert.equal(captionMarkReferencesFor("Noto Naskh Arabic"), null);
assert.equal(captionMarkReferencesFor("Comic Sans"), null);
assert.equal(QURAN_CAPTION_MARK_REFERENCES.length, 2, "both verses are asserted on every render");

const counts = DETACHED.map(([name, image, reference]) => {
  const report = compareMarkLayout(image, reference)!;
  return name + " " + report.moved + "/" + reference.marks.length;
});
console.log("caption-mark-attachment: ok — refused " + counts.join(", ") + "; both attached frames pass with 0 moved");
