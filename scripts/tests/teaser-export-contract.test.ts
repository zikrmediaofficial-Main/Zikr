/**
 * The teaser export contract, pinned.
 *
 * The rule that matters: a teaser may drop the eyebrow when the eyebrow repeats the title,
 * and must never drop it when the eyebrow is the attribution line. Attribution is not
 * negotiable elsewhere in this product, and a teaser travels off our page, so it cannot
 * become the one place a source quietly goes missing.
 */
import assert from "node:assert/strict";
import {
  TEASER_DROPPED_LAYERS,
  TEASER_MIN_CAPTION_STROKE_PX,
  checkTeaserCaptionStroke,
  planTeaserCaptions,
  planTeaserLayers,
} from "../../src/features/videos/services/teaser-export-contract";

// The eyebrow is the title: dropping it is the whole point of the drop list.
const titleCase = planTeaserLayers("title");
assert.equal(titleCase.allowed, true, "a title eyebrow may be dropped");
assert.deepEqual([...titleCase.droppedLayers], [...TEASER_DROPPED_LAYERS]);
assert.match(titleCase.reason, /card draws at full resolution/);

// The eyebrow is the attribution: never dropped.
const attribution = planTeaserLayers("attribution");
assert.equal(attribution.allowed, false, "an attribution eyebrow must not be dropped");
assert.deepEqual([...attribution.droppedLayers], [], "nothing may be dropped when the eyebrow carries the source");
assert.match(attribution.reason, /names the source/, "the refusal must say why, at the line");

// Unless the export can draw it at teaser scale, in which case it renders rather than refuses.
const attributionRendered = planTeaserLayers("attribution", { canRenderEyebrow: true });
assert.equal(attributionRendered.allowed, true);
assert.deepEqual([...attributionRendered.droppedLayers], [], "a rendered eyebrow is still not a dropped eyebrow");
assert.match(attributionRendered.reason, /teaser scale/);

// The stroke rule the contract exists for: 3px at 1080 is the floor, and the card shows it at 390.
const pass = checkTeaserCaptionStroke(3, 1080);
assert.equal(pass.ok, true);
assert.ok(Math.abs(pass.displayPxAt1x - (3 / 1080) * 390) < 1e-9);
const fail = checkTeaserCaptionStroke(2, 1080);
assert.equal(fail.ok, false, "a 2px stroke at 1080 smears in the card and must not pass");
assert.equal(fail.requiredPx, TEASER_MIN_CAPTION_STROKE_PX);

// A 720 export is judged on the same rule, scaled to its own width.
assert.equal(checkTeaserCaptionStroke(2, 720).ok, true, "2px at 720 normalises to 3px at 1080");

const plan = planTeaserCaptions({
  frameWidth: 1080,
  platformBodyFontSize: 59,
  platformLineChars: 28,
  platformLinesPerPage: 2,
  panelWidthRatio: 0.8,
  panelHeightRatio: 0.18,
  text: "a".repeat(120),
});
assert.ok(plan.bodyFontSize >= Math.ceil(1080 * 0.0815));
assert.ok(plan.pages >= 1);
assert.deepEqual([...plan.droppedLayers], [...TEASER_DROPPED_LAYERS]);

console.log("teaser export: stroke floor, re-pagination, and the attribution eyebrow that may not be dropped");
