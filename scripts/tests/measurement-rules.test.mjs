import assert from "node:assert/strict";
import test from "node:test";
import {
  AA_FLOOR,
  COLLECT_TEXT_BOXES_SOURCE,
  DISABLED_FLOOR,
  MEASUREMENT_RULES_VERSION,
} from "../contrast/measurement-rules.mjs";

// The instrument is in the repository now, so its rules can be tested instead of trusted. What these
// pin is the exclusion rule that made every earlier contrast number cover enabled elements only.

test("the rules carry a version, so a number can be traced to the code that produced it", () => {
  assert.equal(typeof MEASUREMENT_RULES_VERSION, "string");
  assert.ok(MEASUREMENT_RULES_VERSION.length > 0);
});

test("the AA floor is the text floor and the disabled floor is lower, because 1.4.3 exempts inactive controls", () => {
  assert.equal(AA_FLOOR, 4.5);
  assert.equal(DISABLED_FLOOR, 3);
  assert.ok(DISABLED_FLOOR < AA_FLOOR);
});

test("the collector marks disabled controls instead of skipping them", () => {
  assert.match(COLLECT_TEXT_BOXES_SOURCE, /disabled: true/, "a disabled box must carry the flag");
  assert.match(COLLECT_TEXT_BOXES_SOURCE, /aria-disabled/, "aria-disabled is a disabled control too");
});

test("the navigation shell is excluded by its marker, not by every aside", () => {
  // The regression: excluding every <aside> skipped the OMNIS pages list and create form, which live in
  // one, so a clean report covered less than the page.
  assert.match(COLLECT_TEXT_BOXES_SOURCE, /closest\("\[data-admin-nav\]"\).*continue/s);
  assert.doesNotMatch(COLLECT_TEXT_BOXES_SOURCE, /closest\("aside"\)/);
});

test("the opacity skip does not apply to disabled controls", () => {
  // The regression this exists for: an unconditional opacity filter dropped every disabled button from
  // the report while the summary still read "all elements at or above 4.5:1".
  assert.match(COLLECT_TEXT_BOXES_SOURCE, /if \(!disabled && Number\(cs\.opacity\) < MIN_OPACITY\) continue;/);
  assert.doesNotMatch(COLLECT_TEXT_BOXES_SOURCE, /display === "none" \|\| Number\(cs\.opacity\) < MIN_OPACITY\) continue;/);
});
