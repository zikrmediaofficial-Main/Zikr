import assert from "node:assert/strict";
import { BY_DESIGN, census, report } from "../lib/branch-census.mjs";

const base = { branches: ["main", "integration", "fix/a"], openPrHeads: ["fix/a"] };

// A branch with a PR is a lane doing its job.
assert.equal(census(base).unlisted.length, 0, "a branch with an open PR is not reported");

// main and integration are the two refs the census never asks about.
assert.deepEqual(census({ branches: ["main", "integration"], openPrHeads: [] }).openWithoutPr, []);

// A branch with no PR and no exception is the thing this exists to catch.
const stray = census({ branches: ["fix/orphan"], openPrHeads: [] });
assert.deepEqual(stray.unlisted, ["fix/orphan"], "an unlisted branch without a PR is reported");
assert.equal(stray.counts.openWithoutPr, 1);

// The two exceptions are reported with their reasons rather than filtered out silently.
const designed = census({ branches: BY_DESIGN.map((entry) => entry.branch), openPrHeads: [] });
assert.equal(designed.unlisted.length, 0, "the by-design branches are not verdicts owed");
assert.equal(designed.byDesign.length, 2, "and both are still named in the output");
assert.ok(designed.byDesign.every((entry) => entry.reason.length > 20), "each carries its reason");

// The heartbeat is a store, not a lane: if it ever stops being listed, this fails rather than
// the census quietly counting it as a stray branch.
assert.ok(
  BY_DESIGN.some((entry) => entry.branch === "ops/heartbeat"),
  "ops/heartbeat is a store the watchdog reads; deleting it makes a healthy workflow look stopped",
);

// The report says "plus 2 by design" rather than rounding the number to zero.
const lines = report(designed).join("\n");
assert.match(lines, /plus 2 by design/, "the count names the exceptions instead of hiding them");
