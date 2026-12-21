/**
 * The published-master ratchet: new debt fails, recorded debt may only shrink.
 *
 * On 2026-12-21, 53 of 116 published films had no master recorded. A check that fails on all 53 is
 * turned off inside a week, so the debt is a named baseline and the check fails only on growth. Both
 * directions are pinned here, because a ratchet that cannot detect a row losing its master is not a
 * ratchet - it is a list of rows that were once broken.
 */
import assert from "node:assert/strict";

import {
  assessPublishedMasterDebt,
  describeMasterDebt,
  masterUrlOf,
  type CatalogRow,
  type MasterBaseline,
} from "../../src/features/videos/services/published-master-debt";

const baseline: MasterBaseline = {
  capturedAt: "2026-12-21",
  note: "test baseline",
  slugs: ["legacy-a", "legacy-b"],
};

const row = (slug: string, master: string | null, published = true): CatalogRow => ({
  slug,
  published,
  metadata: master ? { generatedVideoUrl: master } : {},
});

// The master is read the way the film page reads it, and a blank string is not a master.
assert.equal(masterUrlOf({ generatedVideoUrl: "https://x/a.mp4" }), "https://x/a.mp4");
assert.equal(masterUrlOf({ videoUrl: " https://x/b.mp4 " }), "https://x/b.mp4");
assert.equal(masterUrlOf({ video_url: "https://x/c.mp4" }), "https://x/c.mp4");
assert.equal(masterUrlOf({ sourceVideoUrl: "https://x/d.mp4" }), "https://x/d.mp4");
assert.equal(masterUrlOf({ generatedVideoUrl: "   " }), null);
assert.equal(masterUrlOf({}), null);
assert.equal(masterUrlOf(null), null);

// The recorded debt alone passes, and says so.
const onlyDebt = assessPublishedMasterDebt([row("legacy-a", null), row("legacy-b", null)], baseline);
assert.equal(onlyDebt.ok, true);
assert.deepEqual(onlyDebt.newDebt, []);
assert.deepEqual(onlyDebt.outstanding, ["legacy-a", "legacy-b"]);
assert.match(describeMasterDebt(onlyDebt, baseline), /The ratchet holds/);

// A published row with no master that the baseline does not excuse is new debt, and fails.
const grown = assessPublishedMasterDebt(
  [row("legacy-a", null), row("legacy-b", null), row("new-film", null)],
  baseline,
);
assert.equal(grown.ok, false);
assert.deepEqual(grown.newDebt, ["new-film"]);
assert.match(describeMasterDebt(grown, baseline), /NEW DEBT: 1 published row\(s\) carry no master/);

// A baseline row that gains a master is repaid, not silently forgotten.
const repaired = assessPublishedMasterDebt(
  [row("legacy-a", "https://github.com/release/legacy-a.mp4"), row("legacy-b", null)],
  baseline,
);
assert.equal(repaired.ok, true);
assert.deepEqual(repaired.repaid, ["legacy-a"]);
assert.match(describeMasterDebt(repaired, baseline), /1 repaid \(legacy-a\)/);

// Unpublished rows are not the check's business: the debt is about what the site serves.
const unpublished = assessPublishedMasterDebt([row("legacy-a", null), row("draft", null, false)], baseline);
assert.equal(unpublished.ok, true);
assert.deepEqual(unpublished.newDebt, []);

// A row that had a master and lost it, replaced by a row the baseline never heard of, still fails:
// the count can stay level while the debt gets worse, which is why newDebt and the count are separate.
const swapped = assessPublishedMasterDebt([row("legacy-a", null), row("new-film", null)], baseline);
assert.equal(swapped.ok, false);
assert.equal(swapped.missing.length, 2);
assert.equal(swapped.missing.length <= baseline.slugs.length, true);
assert.deepEqual(swapped.newDebt, ["new-film"]);
