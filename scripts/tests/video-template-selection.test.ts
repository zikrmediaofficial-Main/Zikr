import assert from "node:assert/strict";
import {
  applyAutomatedVideoTemplateBinding,
  selectAutomatedVideoTemplate,
  templatePinVerdict,
  type VideoTemplateCandidateInput,
  type VideoTemplateUsage,
} from "../../src/features/videos/services/video-template-selection";

function candidate(
  templateId: string,
  slug: string,
  audience: "general" | "kids",
  versionId = `version-${templateId}`,
): VideoTemplateCandidateInput {
  return {
    templateId,
    slug,
    audience,
    versionId,
    version: 1,
    config: {
      assetKey: slug,
      defaultFormat: "vertical",
      motion: "slow",
    },
  };
}

const quranCandidates = [
  candidate("general-calm", "calm", "general"),
  candidate("general-manuscript", "manuscript-library", "general"),
  candidate("general-paper", "paper", "general"),
  candidate("kids-space", "kids-space", "kids"),
];

const baseInput = {
  candidates: quranCandidates,
  usage: [] as VideoTemplateUsage[],
  audience: "general" as const,
  category: "quran",
  automationKey: "quran:day-100:slot-0",
};

const first = selectAutomatedVideoTemplate(baseInput);
assert.ok(first);
assert.equal(first.templateId, "general-manuscript", "Quran should prefer a manuscript-oriented general template.");
assert.deepEqual(
  selectAutomatedVideoTemplate(baseInput),
  first,
  "The same automation key and catalog snapshot must always select the same template version.",
);

// A type's own template wins when it is eligible, and changes nothing when it is not. The pin is a
// fact rather than a weight: the named template is chosen even though the ranking would have preferred
// the manuscript, and a pin that names nothing eligible leaves the ranking's own answer untouched.
// The ranking is pushed away from the manuscript by usage, so the pin has something to override.
const pushedAway = { ...baseInput, usage: [{ templateId: "general-manuscript", category: "quran" }] as VideoTemplateUsage[] };
const rankedAway = selectAutomatedVideoTemplate(pushedAway);
assert.ok(rankedAway);
assert.notEqual(rankedAway.templateId, "general-manuscript", "the ranking must move once the manuscript is used");
const pinned = selectAutomatedVideoTemplate({ ...pushedAway, preferredTemplateSlug: "manuscript-library" });
assert.ok(pinned);
assert.equal(pinned.templateId, "general-manuscript", "an eligible pin must win over the ranking");
assert.deepEqual(
  Object.keys(pinned).sort(),
  Object.keys(rankedAway).sort(),
  "a pinned selection must carry the same shape as a ranked one - the binder reads every field",
);
assert.ok(
  typeof pinned.templateVersion === "string" && pinned.templateVersion.length > 0 && typeof pinned.resolution === "string",
  "a pinned selection must be described, not returned half-built",
);
const unpinnedUnknown = selectAutomatedVideoTemplate({ ...pushedAway, preferredTemplateSlug: "no-such-template" });
assert.deepEqual(unpinnedUnknown, rankedAway, "a pin that names no candidate must leave the ranking unchanged");
const pinnedKidsTemplate = selectAutomatedVideoTemplate({ ...pushedAway, preferredTemplateSlug: "kids-space" });
assert.deepEqual(
  pinnedKidsTemplate,
  rankedAway,
  "a pin for another audience must be refused by the same eligibility check as any other candidate",
);

const balanced = selectAutomatedVideoTemplate({
  ...baseInput,
  usage: [{ templateId: "general-manuscript", category: "quran" }],
});
assert.ok(balanced);
assert.equal(
  balanced.templateId,
  "general-paper",
  "The selector must rotate away from a recently used template within the same category.",
);

const kids = selectAutomatedVideoTemplate({
  candidates: quranCandidates,
  usage: [],
  audience: "kids",
  category: "other",
  automationKey: "kids-series:day-100:slot-5",
});
assert.ok(kids);
assert.equal(kids.templateAudience, "kids");
assert.equal(kids.templateAssetKey, "kids-space");
assert.notEqual(kids.templateAudience, "general", "Kids selection must never fall back to general-audience assets.");

const invalidOnly = selectAutomatedVideoTemplate({
  candidates: [{
    ...candidate("bad-general", "calm", "general"),
    config: { assetKey: "kids-space", defaultFormat: "vertical", motion: "slow" },
  }],
  usage: [],
  audience: "general",
  category: "quran",
  automationKey: "invalid:1",
});
assert.equal(invalidOnly, null, "Invalid or audience-mismatched configs must not be selected.");


// Whole-catalog rotation: every active general template can be chosen, best fits first, no tight repeats.
import { VIDEO_TEMPLATE_ASSETS } from "../../src/features/videos/services/template-config";
const allGeneral = VIDEO_TEMPLATE_ASSETS.filter((asset) => !asset.startsWith("kids-")).map((asset) => candidate(`t-${asset}`, asset, "general"));
for (const category of ["quran", "hadith", "dua"]) {
  const usage: VideoTemplateUsage[] = [];
  const picks: string[] = [];
  for (let index = 0; index < 24; index += 1) {
    const pick = selectAutomatedVideoTemplate({ candidates: allGeneral, usage, audience: "general", category, automationKey: `${category}:${index}` });
    assert.ok(pick);
    assert.notEqual(pick.templateAssetKey, "layl", "The specialised Layl show template is never picked by the generic selector.");
    picks.push(pick.templateAssetKey);
    usage.push({ templateId: pick.templateId, category });
  }
  assert.ok(new Set(picks).size >= 10, `${category} should rotate across many templates, got ${new Set(picks).size}`);
  assert.equal(new Set(picks.slice(0, 5)).size, 5, `${category}: first five picks must all differ`);
}
const quranTop = selectAutomatedVideoTemplate({ candidates: allGeneral, usage: [], audience: "general", category: "quran", automationKey: "q:0" });
assert.ok(quranTop && ["manuscript-library", "andalusian-arch", "geometric-mosaic", "sunlit-arch", "mosaic-blue"].includes(quranTop.templateAssetKey));

const bound = applyAutomatedVideoTemplateBinding({ textAr: "نص موثق", audience: "general" }, first);
assert.equal(bound.templateBindingMode, "studio");
assert.equal(bound.templateVersionId, first.templateVersionId);
assert.equal(bound.templateVersion, first.templateVersion);
assert.equal(bound.templateAssetKey, first.templateAssetKey);
assert.deepEqual(bound.templateConfigSnapshot, first.templateConfigSnapshot);
assert.equal(bound.videoFormat, "vertical");
assert.equal(bound.resolution, "1080x1920");

import { inspectVideoAssetUse } from "../../src/features/videos/services/video-asset-registry";
for (const category of ["hadith", "dua", "quran", "adhkar"]) {
  const slugs = ["satin-night", "midnight-skyline", "cinematic", "mountain-dawn", "calm", "paper", "dawn", "library", "moonlit-sea", "lantern-glow"];
  for (let day = 0; day < 12; day += 1) {
    const picked = selectAutomatedVideoTemplate({
      candidates: slugs.map((slug) => candidate("id-" + slug, slug, "general")),
      usage: [],
      audience: "general",
      category,
      automationKey: category + ":day-" + day + ":slot-0",
    });
    assert.ok(picked);
    for (const destination of ["public_site", "social"] as const) {
      assert.equal(
        inspectVideoAssetUse({ assetKey: picked.templateAssetKey, audience: "general", destination, topic: category }).allowed,
        true,
        category + " must not pick " + picked.templateAssetKey + " (not approved for this topic on " + destination + ").",
      );
    }
  }
}
// The types screen offers exactly the templates automation accepts, from this one function. A control that
// offers a choice the worker silently ignores is worse than no control.
assert.equal(templatePinVerdict("paper", "general").pinnable, true, "a bright general background is pinnable");
assert.equal(templatePinVerdict("calm", "general").pinnable, false, "a near-black background is not pinnable");
assert.match(String(templatePinVerdict("calm", "general").reasonAr), /السواد/);
assert.equal(templatePinVerdict("layl", "general").pinnable, false, "a background excluded from automation is not pinnable");
assert.match(String(templatePinVerdict("layl", "general").reasonAr), /مستبعدة/);
assert.equal(templatePinVerdict("kids-garden", "general").pinnable, false, "a kids background is not pinnable for a general type");
assert.equal(templatePinVerdict("kids-garden", "kids").pinnable, true, "a kids background is pinnable for a kids type");
assert.equal(templatePinVerdict("", "general").pinnable, false, "an unknown background is never pinnable");

console.log("✅ Automated template selection is deterministic, audience-safe, balanced, and pins immutable Studio versions.");
