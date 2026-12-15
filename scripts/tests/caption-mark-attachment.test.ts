import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  NASKH_REGULAR_CAPTION_MARK_REFERENCES,
  QURAN_CAPTION_MARK_REFERENCES,
  captionMarkReferencesFor,
} from "../../src/features/videos/services/caption-mark-reference";
import { buildCanonicalMarkProbeAss, buildProbeAss, canonicalMarkProbePosition } from "../../src/features/videos/services/caption-render-probe";

// One face, one weight, one style block, one string per verse, two shaping modes. The Quran caption
// face is Noto Naskh Bold at the preset's size, which is what the channel publishes; the marks were
// never this face's fault, they were the shaping mode's. The check has to separate the modes on both
// verses:
//
//   naskh-bold-attached.png      108:1, Naskh Bold, complex shaping -> marks on their letters
//   naskh-bold-3017-attached.png 30:17, Naskh Bold, complex shaping -> marks on their letters
//   naskh-bold-1081-simple.png   108:1, Naskh Bold, SIMPLE shaping  -> marks in a row above the words
//   naskh-bold-3017-simple.png   30:17, Naskh Bold, SIMPLE shaping  -> marks in a row above the words
//   naskh-detached.png           30:17, plain Naskh, SIMPLE shaping -> marks in a row above the words
//
// The last line is the lesson. It is the frame that published the defect, and it passed the first
// calibration because that reference was read off a shipped-shaping frame: a check calibrated on the
// defect calls the defect correct. With the reference read from complex shaping, the same frame fails.

const videoWorkerSource = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

// The probe frame has to be the frame the references were read from. The first real render after
// the shaping fix failed a correct frame because the probe used the request's own caption style:
// a boxed caption merges its background with the letter bodies and moves the band the marks are
// measured against. These assertions are what stop that drifting back.
const canonical = buildCanonicalMarkProbeAss({
  family: "Noto Naskh Arabic",
  bold: 1,
  size: 64,
  text: "إِنَّا أَعْطَيْنَاكَ الْكَوْثَرَ",
  width: 1080,
  height: 1920,
});
assert.ok(
  canonical.includes("Style: Verse,Noto Naskh Arabic,64,&H00FFFFFF,&H00000000,&H00101513,&H9A07110E,1,0,0,0,100,100,0,0,1,3,2,5,100,100,190,1"),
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
  ["naskh-bold-attached.png", frame("naskh-bold-attached.png"), reference1081],
  ["naskh-bold-3017-attached.png", frame("naskh-bold-3017-attached.png"), reference3017],
];
const DETACHED: Array<[string, ReturnType<typeof frame>, typeof reference1081]> = [
  ["naskh-bold-1081-simple.png", frame("naskh-bold-1081-simple.png"), reference1081],
  ["naskh-bold-3017-simple.png", frame("naskh-bold-3017-simple.png"), reference3017],
  ["naskh-detached.png", frame("naskh-detached.png"), reference3017],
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
  assert.doesNotThrow(() => assertCaptionMarksAttached(image, reference, "Noto Naskh Arabic"));
}

// Every shipped-shaping frame is refused, on both verses and in both faces, and by a wide margin
// rather than on one edge case.
for (const [name, image, reference] of DETACHED) {
  const report = compareMarkLayout(image, reference);
  assert.ok(report, name + " draws something, so the check has a verdict on it");
  assert.equal(report!.attached, false, name + " is refused");
  // Measured on these frames: the two attached frames sit at 0 moved at every tolerance down to
  // 0.10, while the SIMPLE-shaping frames move 12/22 and 7/23 at the calibrated 0.25 and 14/23 and
  // 18/22 at 0.15. The separation is clean; the margin at 0.25 is the thinnest of it, so this
  // asserts a real gap over the allowance rather than "most".
  assert.ok(
    report!.moved >= Math.max(2, Math.ceil(reference.marks.length * 0.2)) + 2,
    "the moved marks clear the allowance in " + name + ": " + report!.moved + " of " + reference.marks.length,
  );
  assert.ok(
    report!.worst > MARK_TOLERANCE * 2,
    "the worst mark in " + name + " is far outside tolerance: " + report!.worst.toFixed(2),
  );
  assert.throws(
    () => assertCaptionMarksAttached(image, reference, "Noto Naskh Arabic"),
    /detached-mark defect/,
    "the render path refuses " + name,
  );
}

// A frame with no ink is not a pass: it proves nothing about the marks.
const blank = { width: 200, height: 120, gray: new Uint8Array(200 * 120).fill(10) };
assert.equal(compareMarkLayout(blank, reference3017), null);
assert.throws(() => assertCaptionMarksAttached(blank, reference3017, "Noto Naskh Arabic"), /proves nothing/);

// A frame that lost most of its marks is refused too: an unmarked verse is as wrong as a
// misplaced one, so a face that drops diacritics cannot pass by drawing fewer of them.
const inflated = {
  letters: reference3017.letters,
  marks: [...reference3017.marks, ...reference3017.marks.map((m) => ({ x: m.x + 3, y: m.y }))],
};
assert.equal(compareMarkLayout(frame("naskh-bold-3017-attached.png"), inflated)!.attached, false, "a frame with half the expected marks is refused");

// Only the face and weight that were looked at have references. Anything else is a gap, not a pass.
assert.deepEqual(captionMarkReferencesFor("Noto Naskh Arabic", 1), {
  status: "verified",
  references: QURAN_CAPTION_MARK_REFERENCES,
});
assert.deepEqual(captionMarkReferencesFor("Noto Naskh Arabic", 0), {
  status: "verified",
  references: NASKH_REGULAR_CAPTION_MARK_REFERENCES,
});
assert.equal(captionMarkReferencesFor("Amiri", 1).status, "unverified_family");
assert.equal(captionMarkReferencesFor("Comic Sans", 0).status, "unverified_family");
assert.equal(QURAN_CAPTION_MARK_REFERENCES.length, 2, "both verses are asserted on every render");
assert.equal(NASKH_REGULAR_CAPTION_MARK_REFERENCES.length, 2, "both verses are asserted at regular weight too");

// The weight is part of the face: a regular-weight frame measured against the bold references is
// the false refusal that stalled adhkar, and it must stay measurable as such.
const regular3017 = NASKH_REGULAR_CAPTION_MARK_REFERENCES.find((r) => r.text.includes("فَسُبْحَانَ"))!;
const regularFrame = compareMarkLayout(frame("naskh-regular-3017-attached.png"), regular3017.layout)!;
assert.equal(regularFrame.attached, true, "the regular frame passes its own reference");
assert.equal(regularFrame.moved, 0, "the regular reference was read from this frame");
const regularAgainstBold = compareMarkLayout(frame("naskh-regular-3017-attached.png"), reference3017)!;
assert.equal(
  regularAgainstBold.attached,
  false,
  "a regular-weight frame measured against the bold reference reports moved marks; that difference is the weight, not the defect",
);
const boldAgainstRegular = compareMarkLayout(frame("naskh-bold-3017-attached.png"), regular3017.layout)!;
assert.equal(boldAgainstRegular.attached, false, "and the bold frame does not pass the regular reference either");

const counts = DETACHED.map(([name, image, reference]) => {
  const report = compareMarkLayout(image, reference)!;
  return name + " " + report.moved + "/" + reference.marks.length;
});

// The probe must draw at the size the reference was read at, not at the composition's size.
// Mark attachment does not change with size; the measurement does - 5 of 28 marks read as moved
// for adhkar's 58 against a 64 reference, which is quantisation being reported as detachment.
for (const reference of [...QURAN_CAPTION_MARK_REFERENCES, ...NASKH_REGULAR_CAPTION_MARK_REFERENCES]) {
  assert.equal(reference.size, 64, "every reference records the size its frame was drawn at");
}
const jobSource = readFileSync(new URL("../jobs/template-video-automation.ts", import.meta.url), "utf8");
assert.ok(
  jobSource.includes("size: reference.size,"),
  "the mark probe must draw at the reference's own size",
);
assert.ok(
  !/buildCanonicalMarkProbeAss\(\{[\s\S]{0,200}size: composition\.bodyFontSize/.test(jobSource),
  "the mark probe must not draw at the composition's size",
);

console.log("caption-mark-attachment: ok — refused " + counts.join(", ") + "; both attached frames pass with 0 moved");
