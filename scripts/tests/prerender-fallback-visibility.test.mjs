// A skipped prerender has to be visible, not just counted.
//
// The deployed build on 29 December shipped with routes that stopped prerendering because their
// build-time read failed, and nothing about the run said so: the only summary was one line with a
// count in it. A count does not name a page, so nobody can act on it and nobody notices it either.
// This asserts the text the build prints at the end, which is the part a reader can use.

import assert from "node:assert/strict";
import test from "node:test";

import {
  formatPrerenderSkipSummary,
  notePublishedReadFailure,
  prerenderSkipReport,
  readFailureMark,
  resetPrerenderSafety,
  skipPrerenderWhenReadFailed,
} from "../../src/lib/data/prerender-safety.ts";

test("a build that skipped nothing prints nothing", () => {
  resetPrerenderSafety();
  assert.equal(formatPrerenderSkipSummary(), null, "no skips means no block, so the line stays worth reading");
});

test("the end-of-build block names each route, its reason, and what the skip costs", () => {
  resetPrerenderSafety();

  let mark = readFailureMark();
  notePublishedReadFailure("/rest/v1/videos");
  skipPrerenderWhenReadFailed("/videos/[slug]", mark, [{ slug: "al-hilal" }, { slug: "nur" }]);

  mark = readFailureMark();
  notePublishedReadFailure("/rest/v1/kids_content");
  skipPrerenderWhenReadFailed("/kids/videos/[slug]", mark, [{ slug: "series-1" }]);

  const summary = formatPrerenderSkipSummary();
  assert.ok(summary, "two skipped routes must produce a block");
  assert.match(summary, /2 route\(s\) were NOT prerendered/, "the count is still there, first");
  assert.match(summary, /\/videos\/\[slug\]: 2 page\(s\)/, "each route is named with how many pages it lost");
  assert.match(summary, /\/kids\/videos\/\[slug\]: 1 page\(s\)/);
  assert.match(summary, /\/rest\/v1\/videos/, "the failed read is named, so the cause travels with the effect");
  assert.match(summary, /1102/, "the block has to say what a per-request render costs on the Free plan");
  assert.equal(prerenderSkipReport().skippedRoutes, 2);
});

test("the block is sorted, so two builds of the same commit print the same text", () => {
  resetPrerenderSafety();
  for (const route of ["/stories/[slug]", "/battles/[slug]", "/dua/[slug]"]) {
    const mark = readFailureMark();
    notePublishedReadFailure(`/rest/v1/${route}`);
    skipPrerenderWhenReadFailed(route, mark, [{ slug: "x" }]);
  }
  const summary = formatPrerenderSkipSummary() ?? "";
  const order = [...summary.matchAll(/\[prerender\] {3}(\S+):/g)].map((match) => match[1]);
  assert.deepEqual(order, ["/battles/[slug]", "/dua/[slug]", "/stories/[slug]"]);
});
