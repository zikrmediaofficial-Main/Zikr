// A page whose published read failed is not prerendered.
//
// On 2026-12-13 the build's database reads failed 384 times and every affected page was still
// written to the static output from repo fallback data. The fallback mirrors the published rows, so
// no page check can tell them apart, and stale-while-revalidate lets the edge serve the frozen copy
// for thirty days. The decision now lives in one place, so it can be tested without a database.

import assert from "node:assert/strict";
import test from "node:test";

import {
  notePublishedReadFailure,
  prerenderSkipReport,
  readFailureMark,
  resetPrerenderSafety,
  skipPrerenderWhenReadFailed,
} from "../../src/lib/data/prerender-safety.ts";

test("a route that read successfully prerenders every page", () => {
  resetPrerenderSafety();
  const mark = readFailureMark();
  const params = skipPrerenderWhenReadFailed("/prophets/[slug]", mark, [{ slug: "adam" }, { slug: "nuh" }]);
  assert.deepEqual(params, [{ slug: "adam" }, { slug: "nuh" }], "no failure means nothing is skipped");
  assert.equal(prerenderSkipReport().skippedRoutes, 0);
});

test("a route whose read failed prerenders nothing, so the page renders on demand", () => {
  resetPrerenderSafety();
  const mark = readFailureMark();
  notePublishedReadFailure("/rest/v1/prophets");
  const params = skipPrerenderWhenReadFailed("/prophets/[slug]", mark, [{ slug: "adam" }]);
  assert.deepEqual(params, [], "an empty list is the point: no page is frozen from fallback data");
  const report = prerenderSkipReport();
  assert.equal(report.skippedRoutes, 1, "the skip must be counted for the build log");
  assert.match(report.routes[0].reason, /failed read/, "the reason must name the cause");
});

test("a failure before the mark does not skip this route", () => {
  resetPrerenderSafety();
  notePublishedReadFailure("/rest/v1/earlier");
  const mark = readFailureMark();
  const params = skipPrerenderWhenReadFailed("/companions/[slug]", mark, [{ slug: "abu-bakr" }]);
  assert.deepEqual(params, [{ slug: "abu-bakr" }], "another route's failure is not this route's");
});
