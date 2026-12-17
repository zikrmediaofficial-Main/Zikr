// A row that says published while the file catalogue hides it is a page a publish cannot reach.
//
// The bake has reported this on every build for days and nobody read the report, so the
// disagreement now fails the build. These cases pin the ratchet: new disagreements fail, and a
// baselined slug that stops being hidden fails too, so the baseline can only shrink.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { hiddenRowsVerdict } from "../lib/article-catalogue-hidden.mjs";

const read = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));

// Exactly the baseline: the build passes, and it knows how many are known.
const known = ["a", "b"];
assert.deepEqual(hiddenRowsVerdict({ hidden: known, baseline: known }), {
  ok: true,
  hidden: ["a", "b"],
  newOnes: [],
  healed: [],
});

// A new one: fails and names only the new slug, not the whole list.
const grown = hiddenRowsVerdict({ hidden: ["a", "b", "c"], baseline: known });
assert.equal(grown.ok, false, "a new hidden row fails the build");
assert.deepEqual(grown.newOnes, ["c"], "the failure names the new slug");
assert.deepEqual(grown.healed, [], "and does not pretend the old ones were fixed");

// A baselined slug that is no longer hidden: the excuse is stale, and the build says so.
const shrunk = hiddenRowsVerdict({ hidden: ["a"], baseline: known });
assert.equal(shrunk.ok, false, "a baseline entry that stops offending fails the build");
assert.deepEqual(shrunk.healed, ["b"], "so the baseline can only shrink");

// Nothing hidden at all, with a baseline left over: still a failure, for the same reason.
assert.equal(hiddenRowsVerdict({ hidden: [], baseline: known }).ok, false, "an empty run with a stale baseline fails");

// The committed pair agrees today: the catalogue's own wouldPublish is exactly the baseline.
// Regenerating the catalogue without updating the baseline fails here rather than in a deploy.
const catalogue = read("content/article-catalogue.json");
const baseline = read("scripts/article-catalogue-hidden-baseline.json");
const committed = hiddenRowsVerdict({ hidden: catalogue.wouldPublish ?? [], baseline: baseline.hidden ?? [] });
assert.equal(
  committed.ok,
  true,
  `the committed catalogue and the baseline disagree: new=${committed.newOnes.join(",") || "none"} healed=${committed.healed.join(",") || "none"}`,
);
assert.equal(
  committed.hidden.length,
  (baseline.hidden ?? []).length,
  "the baseline carries exactly the hidden rows the committed catalogue records",
);

console.log(`article catalogue hidden rows: ratchet ok (${committed.hidden.length} known)`);
