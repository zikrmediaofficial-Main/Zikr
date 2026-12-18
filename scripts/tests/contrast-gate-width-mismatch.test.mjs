import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The gate compares two measurements of the same page. If the two artifacts were taken at different
 * widths they are measurements of different layouts, and subtracting one from the other reports a
 * viewport change as a regression. The deploy is gaining a second admin invocation at another width,
 * so this is not hypothetical: without the guard, the 1280 run would be compared against the 390
 * reference and every deploy would fail on a page that did not change.
 *
 * The artifact now records the width it measured. These assertions hold both halves: a mismatch is
 * named and not compared, and a genuine shrink at the same width is still caught.
 */

const gate = fileURLToPath(new URL("../contrast-gate.mjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "contrast-gate-width-"));

const page = (elements) => ({
  path: "/admin/video",
  elements,
  below: 0,
  unreadElements: 0,
  hiddenElements: 0,
  unverifiedElements: 0,
  unverifiedDetail: [],
  belowNormal: 0,
  belowLarge: 0,
  belowInk: 0,
  belowPixels: 0,
  disagreements: 0,
  failing: [],
  axeBelow: 0,
  elementRatios: [{ key: "s|a", ratio: 7.9 }],
});

const artifact = (width, elements) => ({
  floor: 4.5,
  viewport: { width, sliceHeight: 900 },
  pages: [page(elements)],
  unmeasured: [],
  notHtml: [],
  verdict: { fail: false, reasons: [], unmeasured: [] },
});

const write = (name, value) => {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(value, null, 2));
  return path;
};

const run = (prodPath, previewPath) => {
  const result = spawnSync(process.execPath, [gate, "--prod", prodPath, "--preview", previewPath], {
    encoding: "utf8",
    cwd: dir,
  });
  return `${result.stdout ?? ""}${result.stderr ?? ""}`;
};

const prod = write("prod-390.json", artifact(390, 44));
const preview1280 = write("preview-1280.json", artifact(1280, 10));
const preview390 = write("preview-390.json", artifact(390, 10));

// 1. Different widths: named, and not compared.
const mismatched = run(prod, preview1280);
assert.match(
  mismatched,
  /measured at 390px and this build at 1280px/,
  "the gate must name the two widths instead of comparing them",
);
assert.ok(
  !/not the page that was measured before/.test(mismatched),
  "a width change must not be reported as the page shrinking",
);

// 2. Same width: the shrink rule still fires. This is the half that keeps the guard from
//    becoming a way to switch the comparison off.
const sameWidth = run(prod, preview390);
assert.match(
  sameWidth,
  /not the page that was measured before/,
  "a genuine shrink at the same width must still be caught",
);

console.log("contrast-gate-width-mismatch: ok");
