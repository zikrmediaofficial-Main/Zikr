import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { stripComments } from "../lib/source-code.mjs";

// A row blocked by the video catalog gate is not claimed, so nothing tries it and nothing errors: on
// 2026-12-21 three finished films sat in exactly that state and no run could say so. The line that
// reports them is right. What was wrong was the other half: when the COUNT itself failed, the run
// printed nothing and the only trace was a console.error in a log nobody opens - indistinguishable,
// from the run page, from a run that counted zero.
//
// These assertions pin both halves: the count is reported when it is above zero, and a count that
// could not be read says so where a person looks.

const source = stripComments(readFileSync("scripts/jobs/social-publishing.ts", "utf8"));

assert.match(
  source,
  /"\[social-worker\] Rows blocked by the video catalog gate: " \+ blockedRows\.length/,
  "the blocked-row count must still be printed when there are blocked rows",
);
assert.match(
  source,
  /videoCatalogApprovalBlocked=eq\.true&status=in\.\(queued,failed,partial\)/,
  "and it must count the rows that are actually blocked rather than a proxy",
);
assert.match(
  source,
  /catch \(error\) \{[\s\S]{0,600}::warning::\[social-worker\] Could not count rows blocked by the video catalog gate/,
  "a count that could not be read must say so on the run page, so 'no line' means zero and not 'unknown'",
);
assert.match(
  source,
  /::warning::\[social-worker\] Could not count rows blocked by the video catalog gate[\s\S]{0,200}detail/,
  "and the warning must carry the reason it failed, not only that it did",
);

console.log("blocked rows: the count is reported, and a count that failed is not a zero");
