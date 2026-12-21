// A release must wait for its gates to exist before it judges them.
//
// On 2026-12-21 the release was dispatched on main's tip while that commit's ZIKR Quality Gate and
// CI Mirror were still queued behind the pull requests that had just merged. The release's first
// gate step found no statuses on the commit and failed with "Missing: ci/circleci: ...". The commit
// was fine and the gates were fine; the run was red because the workflow asked a question whose
// answer did not exist yet. The fix is ordering: wait for the gates, then judge them.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const workflow = read(".github/workflows/release-finalization.yml");
const waiter = read("scripts/wait-for-release-gates.mjs");

// 1. The wait step exists, and it comes before the step that judges.
const waitIndex = workflow.indexOf("scripts/wait-for-release-gates.mjs");
const judgeIndex = workflow.indexOf("Verify the approved main commit and required CI gates");
assert.ok(waitIndex > 0, "the release must run scripts/wait-for-release-gates.mjs");
assert.ok(judgeIndex > 0, "the release must keep its own gate judgement");
assert.ok(
  waitIndex < judgeIndex,
  "the wait must come before the judgement: a gate that has not been posted is not a gate that failed",
);

// 2. The waiter reads the same five things the judgement reads, by the same names.
for (const context of ["config-guard", "source-verify", "application-build-docs", "android-release-draft"]) {
  assert.ok(waiter.includes(`ci/github: ${context}`), `the waiter must know the GitHub mirror of ${context}`);
  assert.ok(waiter.includes(`ci/circleci: ${context}`), `the waiter must know the CircleCI name of ${context}`);
}
assert.ok(waiter.includes('"ZIKR / Quality Gate"'), "the waiter must know the Quality Gate by name");

// 3. It waits only for absence. A red gate is an answer, and it stops the run instead of being
//    waited out - otherwise a failing check becomes a twenty-five-minute silence followed by a
//    timeout that names the wrong thing.
assert.match(waiter, /reading\.failed\.length > 0[\s\S]{0,200}process\.exit\(1\)/, "a red gate must stop the wait immediately");
assert.ok(waiter.includes("missing.push"), "an unposted gate must be recorded as missing, not as failed");

// 4. It is bounded. A wait with no deadline turns a stalled queue into a hung release.
assert.ok(/TIMEOUT_MINUTES/.test(waiter) && /deadline/.test(waiter), "the wait must have a deadline");
assert.ok(waiter.includes("gave up after"), "a timeout must say what it was still waiting for");

// 5. A read that fails is retried, and only the deadline turns it into a failure. The gate check
//    itself keeps its own hard failure, so a GitHub outage still ends the release rather than
//    passing it.
assert.match(waiter, /catch \(error\)[\s\S]{0,400}Date\.now\(\) >= deadline/, "a failed read must retry until the deadline");

console.log("release-gate-wait: the release waits for its gates before it judges them");
