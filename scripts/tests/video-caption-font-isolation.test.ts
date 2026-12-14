import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";

// The one assertion that does not need the runner to answer.
//
// A restricted fontconfig with a Latin face but no Arabic one does not draw boxes:
// it draws Arabic with broken shaping, so "glyphs appeared" passes while a surah
// label is the wrong word. The property that settles it is that the render is
// identical whichever fontconfig the machine has, because that is only true when
// the vendored fontsdir is the source of the glyphs and nothing comes from the
// machine at all.
//
// These three frames were rendered from one ASS and one string:
//   vendored-normal-fontconfig      fontsdir=public/fonts, normal fontconfig
//   vendored-restricted-fontconfig  fontsdir=public/fonts, fontconfig with no Arabic face
//   fallback-restricted-fontconfig  no fontsdir, fontconfig with no Arabic face
// The first two must be identical. The third must differ, or this test would pass
// on a render that never used the vendored font at all.

const dir = path.join(process.cwd(), "scripts", "tests", "fixtures", "caption-font-isolation");
const gray = (file: string): Uint8Array => {
  const png = PNG.sync.read(readFileSync(path.join(dir, file)));
  const out = new Uint8Array(png.width * png.height);
  for (let i = 0, p = 0; i < out.length; i += 1, p += 4) out[i] = png.data[p];
  return out;
};

const normal = gray("vendored-normal-fontconfig.png");
const restricted = gray("vendored-restricted-fontconfig.png");
const fallback = gray("fallback-restricted-fontconfig.png");

assert.equal(normal.length, 640 * 360);
let differs = 0;
for (let i = 0; i < normal.length; i += 1) if (normal[i] !== restricted[i]) differs += 1;
assert.equal(differs, 0, "the vendored directory renders the same glyphs whatever the machine has (" + differs + " pixels differ)");

let fallbackDiffers = 0;
for (let i = 0; i < normal.length; i += 1) if (normal[i] !== fallback[i]) fallbackDiffers += 1;
assert.ok(fallbackDiffers > 1000, "the fallback frame is visibly different, so this comparison can fail: " + fallbackDiffers + " pixels differ");

console.log("video-caption-font-isolation: ok — vendored frames identical, fallback differs by " + fallbackDiffers + " pixels");
