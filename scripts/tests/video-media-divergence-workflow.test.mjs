import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const workflow = readFileSync(".github/workflows/audit-video-media.yml", "utf8");
const audit = stripComments(readFileSync("scripts/jobs/audit-video-media.ts", "utf8"));
const divergence = stripComments(readFileSync("scripts/jobs/check-video-media-divergence.ts", "utf8"));
const summary = stripComments(readFileSync("scripts/jobs/video-media-audit-summary.ts", "utf8"));
const packageJson = JSON.parse(readFileSync("package.json", "utf8"));

assert.match(workflow, /Check catalog against confirmed YouTube queue state \(read-only\)/);
assert.match(workflow, /run: pnpm video:media:divergence/);
assert.match(workflow, /run: pnpm video:media:audit/);
assert.match(workflow, /steps\.divergence\.outputs\.repairable == 'true'/);
assert.match(workflow, /Fail after attempted stale-catalog reconciliation/);
assert.match(workflow, /Fail on unresolved queue\/catalog divergence/);
assert.match(workflow, /missing queue publications need review/);

// This used to assert the job's header comment - "Write-capable catalog reconciler, not a
// publication-discovery job" - which is documentation, not behaviour, and was satisfied by the
// sentence alone. What makes the job write-capable is the compare-and-set PATCH below, and that is
// what is asserted: a write with the row version in the filter, and the divergence checker without
// one.
assert.match(audit, /method: "PATCH"/, "the audit job must write, not only discover");
assert.match(audit, /&updated_at=eq\./, "the write must carry the row version as a compare-and-set filter");
assert.match(audit, /appendAuditSummary\(rows\.length, summary, blockingResults, now\)/);
assert.match(audit, /appendAuditTopLevelFailure/);
assert.match(divergence, /inspectVideoMediaDivergence/);
assert.match(divergence, /appendGithubStepSummary/);
assert.match(divergence, /reportGithubOutput\("has_findings"/);
assert.doesNotMatch(divergence, /method:\s*["']PATCH["']/);
assert.match(summary, /GITHUB_STEP_SUMMARY/);
assert.match(packageJson.scripts["video:media:divergence"], /check-video-media-divergence\.ts/);

console.log("Video media audit summaries, read-only divergence gate and queue-authority boundary passed");
