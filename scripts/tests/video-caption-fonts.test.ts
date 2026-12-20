import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { CAPTION_FONT_FILES, assertCaptionFontAvailable, captionFontFileFor } from "../../src/features/videos/services/caption-font-availability";

// Every family the renderer can ask libass for must exist in the directory the
// render points fontsdir at. Three published videos shipped with notdef boxes
// because the directory held one font and the style asked for another.
const fontDir = path.join(process.cwd(), "public", "fonts");
for (const [family, file] of Object.entries(CAPTION_FONT_FILES)) {
  const full = path.join(fontDir, file);
  assert.ok(statSync(full).size > 50_000, family + " font is present and not a stub: " + file);
  const head = readFileSync(full).subarray(0, 4);
  const magic = head.toString("latin1");
  assert.ok(
    head[0] === 0x00 && head[1] === 0x01 && head[2] === 0x00 && head[3] === 0x00 || magic === "true" || magic === "OTTO",
    family + " font is a real TrueType/OpenType file: " + file,
  );
}

assert.equal(captionFontFileFor("Noto Naskh Arabic"), "NotoNaskhArabic-Regular.ttf");
// The Quran face, vendored 2026-12-14 with its OFL licence beside it: Amiri seats its marks on
// the letters where Noto Naskh leaves them in a row above (see caption-mark-attachment).
assert.equal(captionFontFileFor("Amiri"), "Amiri-Regular.ttf");
assert.ok(statSync(path.join(fontDir, "Amiri-OFL.txt")).size > 1000, "the Amiri licence ships beside the file");
assert.equal(captionFontFileFor("Noto Sans Arabic"), "NotoSansArabic-Regular.ttf");
// Scheherazade New is no longer offered: on 2026-12-13 the vendored file was proved to draw
// notdef boxes for the whole of 2:255 through libass while Noto Naskh drew it correctly. The
// assertion is inverted rather than removed, so a reintroduction of the broken face fails here.
assert.equal(captionFontFileFor("Scheherazade New"), null);
assert.equal(captionFontFileFor("Comic Sans"), null);

assert.equal(
  assertCaptionFontAvailable("Noto Naskh Arabic", "/fonts", () => true),
  path.join("/fonts", "NotoNaskhArabic-Regular.ttf"),
  "returns the vendored path when the file is there",
);
assert.throws(
  () => assertCaptionFontAvailable("Noto Naskh Arabic", "/fonts", () => false),
  /needs NotoNaskhArabic-Regular\.ttf/,
  "a missing font fails the render instead of falling back to notdef",
);
assert.throws(
  () => assertCaptionFontAvailable("Comic Sans", "/fonts", () => true),
  /not a family the renderer vendors/,
  "an unvendored family is refused by name",
);
console.log("video-caption-fonts: ok");

// The Quran style asks for Noto Naskh Arabic at Bold 1. With only the Regular vendored, libass
// fakes the weight and thickens the harakat with the strokes: on 2026-12-20 the same verse card
// was drawn both ways and the synthetic frame is the one where the marks sit on the shoulders of
// the letters as blobs. A real Bold is vendored beside the Regular so the style gets the weight
// it asks for, and the file is only useful if libass can match it as the same family - so the
// name table must still say "Noto Naskh Arabic" and only the weight may differ.
const boldFile = path.join(fontDir, "NotoNaskhArabic-Bold.ttf");
assert.ok(statSync(boldFile).size > 50_000, "the real Noto Naskh Arabic Bold is vendored, not a stub");
assert.ok(
  readFileSync(boldFile).subarray(0, 4).toString("latin1").startsWith("\u0000\u0001"),
  "NotoNaskhArabic-Bold.ttf is a real TrueType file",
);
const boldProvenance = path.join(fontDir, "NotoNaskhArabic-Bold.PROVENANCE.txt");
assert.ok(
  statSync(boldProvenance).size > 500,
  "the Bold's provenance ships beside it: source, hash, the instancing command and the fontTools version",
);
const provenanceText = readFileSync(boldProvenance, "utf8");
assert.match(provenanceText, /fontTools \d+\.\d+\.\d+/, "the provenance names the fontTools version it was made with");
assert.match(provenanceText, /67b5a525a661b607971fbd3f96a81b89d3a768e74534fca84f18ac97e6fab72f/, "and the source file's hash");

// The file is only reached if the Quran path still asks for the bold weight. If that flag is
// changed, this test says so here rather than leaving an unused font in the directory.
const composition = readFileSync(
  path.join(process.cwd(), "src", "features", "videos", "services", "video-composition.ts"),
  "utf8",
);
assert.match(
  composition,
  /captionBold:\s*0 \| 1 = quranFace && fontFamily === "Noto Naskh Arabic" \? 1 : 0/,
  "the Quran path asks libass for Bold 1, which is what selects NotoNaskhArabic-Bold.ttf",
);
