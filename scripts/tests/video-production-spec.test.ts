import assert from "node:assert/strict";
import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";
import {
  SPEC_CHARACTER_ZONE,
  checkCompositionAgainstSpec,
  captionBlockInSpec,
  cornerMarkBox,
  markAvoidsContent,
  panelIntersectsFace,
  shotDurationInSpec,
} from "../../src/features/videos/services/video-production-spec";

const categories = ["quran", "hadith", "dua", "adhkar", "story", "kids", "general"];
const audiences: Record<string, string> = { kids: "kids" };

// Every composition the renderer can resolve has to satisfy the spec, or the spec is a document
// about a video the pipeline does not make.
for (const category of categories) {
  for (const [width, height] of [[1080, 1920], [1920, 1080]] as const) {
    const profile = resolveVideoComposition({ category, audience: audiences[category] ?? "general", seed: "spec", width, height });
    const violations = checkCompositionAgainstSpec(profile);
    assert.deepEqual(violations, [], `${category} ${width}x${height} breaks the production spec: ${JSON.stringify(violations)}`);
  }
}

// The panel never reaches the character zone. This is the rule that stops text landing on a face
// before any face box exists, and the tighter rule below takes over once the art carries one.
const quran = resolveVideoComposition({ category: "quran", seed: "spec", width: 1080, height: 1920 });
assert.ok(quran.panelY + quran.panelHeight <= SPEC_CHARACTER_ZONE.top);

// A face box in the lower third does not touch the panel; a face box in the panel does.
const faceLow = { x: 0.35, y: 0.80, width: 0.3, height: 0.16 };
const faceOnPanel = { x: 0.35, y: quran.panelY + 0.05, width: 0.3, height: 0.18 };
assert.equal(panelIntersectsFace(quran, faceLow), false);
assert.equal(panelIntersectsFace(quran, faceOnPanel), true);

// Length comes from the content: a forty-second dhikr scene is a complete video, so there is a
// floor and no ceiling.
assert.equal(shotDurationInSpec(6), true);
assert.equal(shotDurationInSpec(40), true);
assert.equal(shotDurationInSpec(180), true);
assert.equal(shotDurationInSpec(1), false);
assert.equal(shotDurationInSpec(Number.NaN), false);

// The caption block sits where the measured reference puts it, and nowhere else.
assert.equal(captionBlockInSpec({ top: 0.831, bottom: 0.872, lines: 2 }), true);
assert.equal(captionBlockInSpec({ top: 0.40, bottom: 0.45, lines: 2 }), false);
assert.equal(captionBlockInSpec({ top: 0.831, bottom: 0.872, lines: 4 }), false);

// A profile that leaves the band is refused with the rule named, not silently corrected.
const broken = { ...quran, panelY: 0.75, panelHeight: 0.2 };
const brokenViolations = checkCompositionAgainstSpec(broken);
assert.ok(brokenViolations.some((violation) => violation.rule === "character-zone"), "a panel in the character zone must be named");
assert.ok(brokenViolations.some((violation) => violation.rule === "text-band"));

console.log("video-production-spec: all seven compositions satisfy the spec, and the spec refuses what leaves it");

// The brand mark is placed by the template and checked, not trusted: it must clear both the caption
// band and the text panel, or the render fails rather than shipping a mark over the words.
const mark = cornerMarkBox();
assert.deepEqual(markAvoidsContent(mark, { caption: { x: 0.11, y: 0.831, width: 0.78, height: 0.05 } }), { ok: true });
// It clears the recited panel in the preset's own geometry, and would fail if it were placed there.
assert.equal(markAvoidsContent(mark, { panel: { x: quran.panelX, y: quran.panelY, width: quran.panelWidth, height: quran.panelHeight } }).ok, true);
assert.equal(
  markAvoidsContent({ x: quran.panelX, y: quran.panelY, width: 0.06, height: 0.06 }, { panel: { x: quran.panelX, y: quran.panelY, width: quran.panelWidth, height: quran.panelHeight } }).collision,
  "text panel",
);
const bad = markAvoidsContent({ x: 0.1, y: 0.83, width: 0.06, height: 0.06 }, { caption: { x: 0.11, y: 0.831, width: 0.78, height: 0.05 } });
assert.equal(bad.ok, false);
assert.equal(bad.collision, "caption band");
