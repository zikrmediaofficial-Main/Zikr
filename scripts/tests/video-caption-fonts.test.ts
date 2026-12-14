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
