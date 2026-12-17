// On 2026-12-17 the admin contrast sweep reported 69 elements below 4.5:1 across four pages. Eight
// of them were not visible to anyone: 6 on /admin/video/studio and 2 on /admin/kids sat inside a
// closed <details>, which still lays its content out, so the element had a box and a colour and the
// sweep measured cream ink against the cream page around the panel. Opening the accordion showed
// the chips on the dark green panel, correct and legible.
//
// Hidden content must be neither measured nor dropped in silence: measured, it invents failures;
// dropped, it is where a real defect would go to die. So it is skipped and counted.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sweep = readFileSync("scripts/contrast-sweep.mjs", "utf8");

assert.match(sweep, /el\.closest\("details:not\(\[open\]\)"\)/, "the collector must skip the content of a closed <details>");
assert.match(sweep, /el\.closest\("\[hidden\]"\)/, "the collector must skip [hidden] subtrees");
assert.match(sweep, /el\.closest\('\[aria-hidden="true"\]'\)/, "the collector must skip aria-hidden subtrees");
assert.match(sweep, /if \(hiddenBy\) \{[\s\S]{0,200}continue;/, "a hidden element must not be stamped for measurement");
assert.match(sweep, /hiddenElements: \(stamped\.hidden \?\? \[\]\)\.length/, "the page record must carry the count");
assert.match(
  sweep,
  /element\(s\) not measured \(hidden\)/,
  "the run must say how many elements it did not measure because they were hidden, so a page of hidden content cannot read as a clean page",
);
assert.ok(
  !/if \(hiddenBy\) \{\s*continue;\s*\}/.test(sweep.replace(/hidden\.push\([^)]*\);/, "")),
  "a hidden element must be recorded, not dropped silently",
);
