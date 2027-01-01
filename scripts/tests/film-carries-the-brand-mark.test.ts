import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import {
  SPEC_CAPTION,
  SPEC_CORNER_MARK,
  SPEC_END_CARD_MARK,
  brandMarkPlacements,
  brandMarkSpecProblems,
  cornerMarkBox,
  endCardMarkBox,
  markAvoidsContent,
} from "../../src/features/videos/services/video-production-spec";

// The owner asked on 12 December for his channel's logo on the film, and it was never closed: the film drew
// the word «ZIKR • ذِكرٌ» as a caption line, which is a wordmark and not the logo, and the spec named an SVG
// that ffmpeg cannot decode and that nothing ever drew. So no film has carried the mark. This file pins the
// three things that make the logo real: the asset exists and is the channel's star, the render overlays it
// on every frame, and the wordmark is gone.
//
// The authority for the mark is the channel's own avatar: the YouTube avatar on @ZikrMediaOfficial is the
// eight-point star with the ring, and public/branding/zikr-mark-reversed.svg is that same geometry. The
// committed PNG beside it is that SVG rasterised, because ffmpeg has no SVG decoder. If the SVG geometry
// changes, re-rasterise the PNG: nothing here can compare the two.

// ---- the asset the spec names is in the repository -------------------------------------------------
assert.ok(
  existsSync(SPEC_CORNER_MARK.asset),
  `the brand mark the spec names must exist: ${SPEC_CORNER_MARK.asset}`,
);
assert.equal(
  SPEC_CORNER_MARK.asset.includes("lockup"),
  false,
  "the corner mark is the star alone: the lockup spells the name, and a wordmark is what the owner asked to replace",
);
assert.ok(
  !SPEC_CORNER_MARK.asset.endsWith(".svg"),
  "ffmpeg cannot decode an SVG, so the drawn asset is a raster",
);
const bytes = readFileSync(SPEC_CORNER_MARK.asset);
assert.ok(bytes.byteLength > 4096, "a placeholder is not a mark");
assert.equal(bytes.subarray(1, 4).toString("latin1"), "PNG", "the mark is a PNG the renderer can decode");
const markWidthPx = bytes.readUInt32BE(16);
const markHeightPx = bytes.readUInt32BE(20);
assert.equal(markWidthPx, markHeightPx, "the star is square, so the corner box can be a square");
assert.ok(markWidthPx >= 256, "large enough to stay clean at the corner size");

// ---- both placements, declared together ------------------------------------------------------------
const problems = brandMarkSpecProblems();
assert.deepEqual(problems, [], `the mark spec must be complete: ${problems.join("; ")}`);
const placements = brandMarkPlacements();
assert.deepEqual(placements.map((placement) => placement.kind), ["corner", "end-card"], "one corner mark and one end card, always both");
assert.ok(existsSync(SPEC_END_CARD_MARK.asset), `the end card's lockup must exist: ${SPEC_END_CARD_MARK.asset}`);
const lockup = readFileSync(SPEC_END_CARD_MARK.asset);
assert.equal(lockup.subarray(1, 4).toString("latin1"), "PNG", "the lockup is a PNG too");
const endBox = endCardMarkBox();
assert.ok(endBox.y > 0.05 && endBox.y + endBox.height < SPEC_CAPTION.minY, "the lockup sits above the closing words and inside the frame");

// ---- one placement, the same on every film ---------------------------------------------------------
const box = cornerMarkBox();
assert.equal(box.x, SPEC_CORNER_MARK.marginFraction, "the mark sits at the declared margin from the left edge");
assert.equal(box.y, SPEC_CORNER_MARK.marginFraction, "and the same margin from the top");
assert.equal(box.width, SPEC_CORNER_MARK.widthFraction);
assert.ok(box.width >= 0.05 && box.width <= 0.12, "a corner mark, not a second subject: 5-12% of the frame width");
// Against the caption band the spec actually declares, not an empty frame: a mark that lands on the
// words is worse than no mark, and the corner is only safe because the caption band starts at 80% height.
const captionBand = {
  x: SPEC_CAPTION.minX,
  y: SPEC_CAPTION.minY,
  width: SPEC_CAPTION.maxX - SPEC_CAPTION.minX,
  height: SPEC_CAPTION.maxY - SPEC_CAPTION.minY,
};
const clear = markAvoidsContent(box, { caption: captionBand });
assert.equal(clear.ok, true, `the corner box lands on the caption band: ${clear.collision ?? ""}`);

// ---- the render draws it, and refuses when it cannot -----------------------------------------------
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.match(worker, /\[2:v\]scale=\$\{markWidth\}:-1:flags=lanczos\[corner\]/, "the star is scaled into the corner box");
assert.match(worker, /\[base\]\[corner\]overlay=\$\{markX\}:\$\{markY\}:format=auto\[withcorner\]/, "and overlaid on every frame");
assert.match(worker, /"-loop", "1", "-i", markPaths\.corner/, "as a still image input, so it holds for the whole film");
assert.match(worker, /"-map", "\[v\]"/, "and the composed frame is what the encoder receives");

// ---- the lockup, large, on the closing card ---------------------------------------------------------
// The owner asked for his logo in the film, not a corner mark only: the closing card is where the logo is
// the subject. It is the same spec object, so neither placement can be set without the other.
assert.match(worker, /\[3:v\]scale=\$\{endMarkWidth\}:-1:flags=lanczos\[endmark\]/, "the lockup is scaled to the end card's width");
assert.match(
  worker,
  /\[withcorner\]\[endmark\]overlay=\(W-w\)\/2:\$\{endMarkCentreY\}-h\/2:format=auto:enable='\$\{endMarkWindow\}'\[v\]/,
  "centred on the frame, and only while the closing card is on screen",
);
assert.match(worker, /const closingCard = bookends\.closing;/, "the window comes from the bookends the captions were built from");
assert.match(worker, /"-loop", "1", "-i", markPaths\.endCard/, "the lockup is an input of its own");
assert.match(worker, /the brand mark spec is incomplete/, "a spec missing one placement refuses the film");
assert.match(
  worker,
  /the \$\{placement\} brand mark is missing at \$\{assetPath\}; a film does not publish without it/,
  "a film whose mark cannot be drawn is refused rather than published without the logo",
);

// ---- the wordmark is gone --------------------------------------------------------------------------
assert.equal(
  /,Brand,,[^\n]*ZIKR/.test(worker),
  false,
  "the ASS wordmark dialogue is removed: the logo replaces it",
);
assert.equal(
  /Brand,,0,0,0,,\{[^}]*\}[^\n]*ZIKR/.test(worker),
  false,
  "and no Brand dialogue is left drawing the wordmark text",
);

console.log("film-carries-the-brand-mark: ok (the star on every frame, the lockup on the closing card, and no film publishes without either)");
