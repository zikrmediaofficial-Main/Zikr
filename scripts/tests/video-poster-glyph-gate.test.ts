import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { POSTER_TOFU_MIN_LINE_SHARE, POSTER_TOFU_MIN_ROW, scorePosterGlyphs } from "../../src/features/videos/services/poster-glyph-gate";

// Real frames from the live channel: 3 known-bad renders whose captions asked for
// a font the fonts directory did not have, and 9 known-good ones that render
// Arabic correctly. The gate has to separate them, not a synthetic drawing.
const dir = path.join(process.cwd(), "scripts", "tests", "fixtures", "poster-glyphs");
const files = readdirSync(dir).filter((f) => f.endsWith(".png"));
assert.ok(files.length >= 19, "fixture set present: " + files.length);

const results: { file: string; boxRow: number; lineShare: number; tofu: boolean }[] = [];
for (const file of files) {
  const png = PNG.sync.read(readFileSync(path.join(dir, file)));
  const gray = new Uint8Array(png.width * png.height);
  for (let i = 0, p = 0; i < gray.length; i += 1, p += 4) gray[i] = png.data[p];
  const report = scorePosterGlyphs({ width: png.width, height: png.height, gray });
  results.push({ file, boxRow: report.boxRow, lineShare: report.lineShare, tofu: report.tofu });
}

const bad = results.filter((r) => r.file.startsWith("bad-"));
const good = results.filter((r) => r.file.startsWith("good-"));
assert.ok(bad.length >= 3, "at least three known-bad frames: " + bad.length);
assert.ok(good.length >= 9, "at least nine known-good frames: " + good.length);

for (const r of bad) {
  assert.equal(r.tofu, true, "known-bad frame is flagged: " + r.file + " row=" + r.boxRow + " share=" + r.lineShare);
  assert.ok(r.boxRow >= POSTER_TOFU_MIN_ROW, "bad frame has a full line of boxes: " + r.file);
  assert.ok(r.lineShare >= POSTER_TOFU_MIN_LINE_SHARE, "bad frame's line is mostly boxes: " + r.file);
}
for (const r of good) {
  assert.equal(r.tofu, false, "known-good frame is not flagged: " + r.file + " row=" + r.boxRow + " share=" + r.lineShare);
}

// A frame too small to judge is not a pass by accident: it is a non-verdict.
const tiny = scorePosterGlyphs({ width: 8, height: 8, gray: new Uint8Array(64) });
assert.equal(tiny.tofu, false);
assert.equal(tiny.boxRow, 0);

console.log(
  "video-poster-glyph-gate: ok — bad rows " + bad.map((r) => r.boxRow).join(",") +
    "; good rows " + good.map((r) => r.boxRow).join(","),
);
