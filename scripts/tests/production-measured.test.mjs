// A production sweep that could not read the site is not a reference. On 2026-12-13 it read
// none of sixteen pages and the workflow carried on to compare the branch against nothing, then
// posted a green check. These are the shapes that must not pass again.

import assert from "node:assert/strict";

import { productionMeasurement } from "../assert-production-measured.mjs";

// Every page unreadable, which is what a challenge page from the canonical host looks like.
const allUnread = productionMeasurement({
  pages: [{ path: "/", unmeasured: true }, { path: "/en", unmeasured: true }],
  unmeasured: [
    { path: "/", error: "the page answered 403", status: 403, refused: true },
    { path: "/en", error: "the page answered 403", status: 403, refused: true },
  ],
  verdict: { fail: true, reasons: ["2 of 2 pages could not be read, above the 1-page tolerance"] },
});
assert.equal(allUnread.usable, false, "a production sweep that read nothing must not serve as a reference");
assert.equal(allUnread.measured, 0, "no page counts as measured");

// One page lost out of sixteen is the sweep's own tolerated flake. The measurement stands, and
// the lost page is named instead of being silently counted as clean.
const oneFlake = productionMeasurement({
  pages: Array.from({ length: 16 }, (_, index) => ({ path: `/p${index}` })),
  unmeasured: [{ path: "/p0", error: "Execution context was destroyed" }],
  verdict: { fail: false, reasons: [] },
});
assert.equal(oneFlake.usable, true, "a single flake leaves a usable measurement");
assert.equal(oneFlake.measured, 15, "the flake is not counted as measured");
assert.equal(oneFlake.unread.length, 1, "the flake is still named");

// A file with no pages is not a measurement of production, whatever verdict it carries.
const empty = productionMeasurement({ pages: [], unmeasured: [], verdict: { fail: false, reasons: [] } });
assert.equal(empty.usable, false, "a report that measured no pages must not pass");

// A clean measurement of every page in scope.
const clean = productionMeasurement({
  pages: [{ path: "/" }, { path: "/en" }],
  unmeasured: [],
  verdict: { fail: false, reasons: [] },
});
assert.equal(clean.usable, true);
assert.equal(clean.measured, 2);
