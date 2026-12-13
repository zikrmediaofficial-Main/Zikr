// The capture pass has one job it must not get wrong: never write a number it did not measure.
// On 2026-12-12 the panel answered Cloudflare Error 1027 for every route, and a pass that
// recorded those pages would have looked like a complete sweep of sixty-four failing screens.
// The same day, headless Chrome laid a "390px" capture out at 980px because the page had no
// viewport meta tag, which would have produced sixty-four confident measurements of the wrong
// layout.
//
// This holds the two refusals, end to end, on real files: a capture that is not the app and a
// capture whose layout width disagrees with its label both stop the run, exit non-zero, and
// leave no baseline behind. A clean capture still writes one, so the guard cannot pass by
// refusing everything.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "contrast-capture-"));
const run = (records) => {
  const captures = join(dir, "captures.jsonl");
  const baseline = join(dir, `baseline-${Math.random().toString(36).slice(2)}.json`);
  writeFileSync(captures, records.map((record) => JSON.stringify(record)).join("\n") + "\n");
  const result = spawnSync(
    process.execPath,
    ["scripts/contrast-admin-capture.mjs", "--captures", captures, "--baseline", baseline, "--json-out", join(dir, "out.json")],
    { encoding: "utf8" },
  );
  return { status: result.status, stderr: result.stderr, baseline, wroteBaseline: existsSync(baseline) };
};

const box = { label: "p.lead", text: "نص", x: 8, y: 8, w: 60, h: 20 };

// A real PNG for the clean case: white paper with a dark block where the text sits, so the
// measurement has something honest to read.
const { PNG } = await import("pngjs");
const png = new PNG({ width: 80, height: 40 });
for (let y = 0; y < 40; y++) {
  for (let x = 0; x < 80; x++) {
    const i = (40 * y + x) << 2;
    const inked = x >= 10 && x < 60 && y >= 10 && y < 26;
    png.data[i] = inked ? 18 : 255;
    png.data[i + 1] = inked ? 33 : 255;
    png.data[i + 2] = inked ? 28 : 255;
    png.data[i + 3] = 255;
  }
}
const imagePath = join(dir, "shot.png");
writeFileSync(imagePath, PNG.sync.write(png));

// A rate-limit page: right shape, wrong page.
const blocked = run([
  { route: "/admin/health", width: 1280, innerWidth: 1280, image: "package.json", status: 200, pageTitle: "Attention Required", pageText: "Error 1027 - this website has been temporarily rate limited", boxes: [box] },
]);
assert.equal(blocked.status, 1, "a rate-limit page must fail the run");
assert.match(blocked.stderr, /not the admin app/, "the refusal must say the page is not the app");
assert.equal(blocked.wroteBaseline, false, "a refused run must not write a baseline");

// The wrong layout under the right label.
const wrongWidth = run([
  { route: "/admin/health", width: 390, innerWidth: 980, image: "package.json", status: 200, pageTitle: "admin", pageText: "لوحة", boxes: [box] },
]);
assert.equal(wrongWidth.status, 1, "a capture that laid out at another width must fail the run");
assert.match(wrongWidth.stderr, /labelled 390px but the page laid out at 980px/, "the refusal must name both widths");
assert.equal(wrongWidth.wroteBaseline, false, "a refused run must not write a baseline");

// A capture that says nothing about its layout width is refused too, rather than assumed.
const silentWidth = run([
  { route: "/admin/health", width: 390, image: "package.json", status: 200, pageTitle: "admin", pageText: "لوحة", boxes: [box] },
]);
assert.equal(silentWidth.status, 1, "a capture without innerWidth must fail the run");

// A page that reported no text boxes cannot measure anything, so it is not a clean screen.
const noBoxes = run([
  { route: "/admin/health", width: 1280, innerWidth: 1280, image: "package.json", status: 200, pageTitle: "admin", pageText: "لوحة", boxes: [] },
]);
assert.equal(noBoxes.status, 1, "a page with no boxes must fail the run");

// And the other direction: a capture of the app at the width it claims still records, so the
// guard cannot pass by refusing everything.
const clean = run([
  { route: "/admin/health", width: 1280, innerWidth: 1280, image: imagePath, status: 200, pageTitle: "admin", pageText: "لوحة", boxes: [box] },
]);
assert.equal(clean.status, 0, "a clean capture must be accepted");
assert.equal(clean.wroteBaseline, true, "a clean capture must write the baseline");

// A page that is wider than the viewport scrolls sideways: that is the clipped right edge a
// screenshot shows, and it is refused at any colour.
const overflowing = run([
  { route: "/admin/health", width: 390, innerWidth: 390, scrollWidth: 512, image: imagePath, status: 200, pageTitle: "admin", pageText: "لوحة", boxes: [box] },
]);
assert.equal(overflowing.status, 1, "a page wider than its viewport must fail the run");
assert.match(overflowing.stderr, /wider than the 390px viewport/, "the refusal must name the overflow");

console.log("contrast-admin-capture-refusal: a rate-limit page and a mislabelled width both stop the run and write nothing");
