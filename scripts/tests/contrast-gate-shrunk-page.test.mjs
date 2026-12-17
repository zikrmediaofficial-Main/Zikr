// A page that renders a fraction of what the reference rendered is a finding, whatever the cause.
//
// On 2026-12-17 the admin dashboard measured 34 elements against 196, and the video request queue
// 50 against 1156, between two green deploys on bytes that changed neither page: both fill from a
// data read that resolves after the shell paints, and the sweep photographed the skeleton. The
// gate called both clean, because a page with nothing on it has nothing below 4.5:1. A contrast
// rule cannot catch that by looking at contrast; it has to notice that it is not looking at the
// same page any more.
//
// This holds the line at both ends: a page that shrinks to a skeleton fails, a page that shrinks a
// little is reported and does not, and a page that keeps its size is untouched.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "contrast-shrink-"));

const run = (previewPages) => {
  const baseline = join(dir, "baseline.json");
  const preview = join(dir, "preview.json");
  writeFileSync(
    baseline,
    JSON.stringify({
      floor: 4.5,
      pages: Object.fromEntries(previewPages.map((page) => [page.path, 0])),
      elements: Object.fromEntries(previewPages.map((page) => [page.path, page.referenceElements])),
    }),
  );
  writeFileSync(
    preview,
    JSON.stringify({
      floor: 4.5,
      unmeasured: [],
      pages: previewPages.map((page) => ({ path: page.path, elements: page.elements, below: 0, belowNormal: 0, belowLarge: 0 })),
    }),
  );
  const result = spawnSync(process.execPath, ["scripts/contrast-gate.mjs", "--preview", preview, "--baseline", baseline], {
    encoding: "utf8",
  });
  return { status: result.status, out: `${result.stdout}${result.stderr}` };
};

// 1. A skeleton: four percent of the page the reference measured.
const skeleton = run([{ path: "/admin/video/requests", elements: 50, referenceElements: 1156 }]);
assert.equal(skeleton.status, 1, "a page measured at four percent of its reference must fail the gate");
assert.match(skeleton.out, /measured 50 element\(s\) against 1156/);
assert.match(skeleton.out, /so this is not the page that was measured before/);

// 2. A real content change: a queue that emptied, or counters that moved. Reported, not fatal.
const shrunk = run([{ path: "/admin", elements: 70, referenceElements: 100 }]);
assert.equal(shrunk.status, 0, "a page at seventy percent is a notice, not a failure");
assert.match(shrunk.out, /measured-less \/admin: 70 element\(s\) against 100/);

// 3. The ordinary case, so the rule cannot pass by failing everything.
const steady = run([{ path: "/admin", elements: 98, referenceElements: 100 }]);
assert.equal(steady.status, 0, "a page that held its size must not be reported");
assert.doesNotMatch(steady.out, /measured-less/);

console.log("contrast gate: a skeleton fails, a real shrink is a notice, a steady page is untouched");
