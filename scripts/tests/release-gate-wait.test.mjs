// A release must wait for its gates to exist before it judges them.
//
// On 2026-12-21 the release was dispatched on main's tip while that commit's ZIKR Quality Gate and
// CI Mirror were still queued behind the pull requests that had just merged. The release's first
// gate step found no statuses on the commit and failed with "Missing: ci/circleci: ...". The commit
// was fine and the gates were fine; the run was red because the workflow asked a question whose
// answer did not exist yet. The fix is ordering: wait for the gates, then judge them.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// Comments stripped, because these assertions are about what the workflow and the waiter DO, not
// about words that appear in them. Read raw, a comment saying a check "must know" a name satisfies
// the assertion about that name, and the guard passes over a waiter that never mentions it. The
// repository's own guard for this is scripts/tests/source-text-guards-strip-comments.test.mjs, and
// it caught this file on 2026-12-21: this test was one of the guards that read source text whole.
const read = (path) => stripComments(readFileSync(path, "utf8"));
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
// An expired wait must fail the run rather than hand the judgement what it happens to have. A
// bounded wait that proceeds on timeout is a wait that turns "not yet posted" into "not checked".
assert.match(
  waiter,
  /gave up after[\s\S]{0,300}process\.exit\(1\)/,
  "an expired wait must exit non-zero, not proceed to the judgement with what it has",
);
// And it can never turn a red gate green: the only exit 0 in the file is the all-present-and-green
// branch, so nothing else can report success.
const zeroExits = waiter.match(/process\.exit\(0\)/g) ?? [];
assert.equal(zeroExits.length, 1, "there must be exactly one success exit: the all-green branch");
const successBlock = waiter.slice(waiter.indexOf("all required gates are posted and green"));
assert.ok(
  successBlock.indexOf("process.exit(0)") === successBlock.indexOf("process.exit("),
  "the success exit must belong to the all-green branch",
);

// 5. A read that fails is retried, and only the deadline turns it into a failure. The gate check
//    itself keeps its own hard failure, so a GitHub outage still ends the release rather than
//    passing it.
assert.match(waiter, /catch \(error\)[\s\S]{0,400}Date\.now\(\) >= deadline/, "a failed read must retry until the deadline");

console.log("release-gate-wait: the release waits for its gates before it judges them");
