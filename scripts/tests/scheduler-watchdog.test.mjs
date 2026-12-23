import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WATCHDOG_TARGETS, isStale, scheduledFailuresByConclusion } from "../check-workflow-heartbeats.mjs";

const watchdog = readFileSync(".github/workflows/scheduler-watchdog.yml", "utf8");

// Every workflow with a cron in this repository must be watched.
const cronWorkflows = [
  "publish-social.yml",
  "auto-publish-android-release.yml",
  "generate-ai-video.yml",
  "generate-written-content.yml",
  "publish-site-content.yml",
  "expand-held-articles.yml",
  "english-content-sync.yml",
  "storage-retention.yml",
  "sync-social-insights.yml",
  "supabase-production-health.yml",
  "migration-coverage-full-sweep.yml",
  "audit-video-media.yml",
  "served-commit-check.yml",
];
const watched = new Set(WATCHDOG_TARGETS.map((target) => target.workflow));
const offlineWorkflow = readFileSync(".github/workflows/refresh-offline-content.yml", "utf8");
const offlineTriggers = offlineWorkflow.match(/^on:\n([\s\S]*?)(?=^\S)/m)?.[1]?.trim();
// Manual means no automatic trigger. Optional dispatch inputs (the release-baseline SHA that
// scopes the migration-coverage check) do not change that: the workflow still runs only when a
// person dispatches it, so assert the absence of every automatic trigger rather than an exact
// string that breaks the moment an input is added.
assert.match(offlineTriggers, /^workflow_dispatch:/, "the snapshot must remain manual until production migration lineage is verified");
assert.ok(!/^\s*(schedule|push|pull_request|repository_dispatch|workflow_call):/m.test(offlineTriggers), "the snapshot must have no automatic trigger");
assert.ok(!watched.has("refresh-offline-content.yml"), "the watchdog must not dispatch a deliberately manual offline snapshot");
const publisherTarget = WATCHDOG_TARGETS.find((target) => target.workflow === "publish-social.yml");
// The window was eight minutes while this watchdog also ran every five. Measured on 2026-12-13,
// that pair started the publisher 958 times in eighty hours and cost 1,212 minutes: a five-minute
// guarantee that only held because another workflow polled every five minutes. Twenty minutes
// matches the watchdog's own fifteen-minute cadence, so a dropped tick is still picked up inside
// one watchdog tick and a due publish row waits at most that long. The bound is a product
// decision, so the test pins the window the design chose rather than a tolerance around it.
assert.ok(publisherTarget, "the watchdog must watch the publisher");
assert.equal(publisherTarget.maxGapMinutes, 20, "the publisher window must match the fifteen-minute watchdog cadence, not a five-minute one");
for (const workflow of cronWorkflows) {
  assert.ok(watched.has(workflow), "watchdog must cover " + workflow);
}

// Gaps must be positive and must leave room past the cron interval.
for (const target of WATCHDOG_TARGETS) {
  assert.ok(Number.isInteger(target.maxGapMinutes) && target.maxGapMinutes > 0, "invalid gap for " + target.workflow);
  assert.ok(target.maxGapMinutes >= 8, "gap must exceed the tightest cron interval for " + target.workflow);
}

// Staleness is a pure function of the last run and the window.
const now = Date.parse("2026-12-02T18:40:00Z");
assert.equal(isStale(null, 30, now), true, "a workflow that never ran is stale");
assert.equal(isStale("2026-12-02T18:30:00Z", 30, now), false, "a recent run is fresh");
assert.equal(isStale("2026-12-02T16:30:00Z", 30, now), true, "an old run is stale");
assert.equal(isStale("not-a-date", 30, now), true, "an unparseable timestamp is stale");

// Failures are grouped by conclusion, filtered to the rolling window, and reported once per run
// attempt. A manual failure is not included in a scheduled-workflow report.
const failureGroups = scheduledFailuresByConclusion(
  [{ workflow: "served-commit-check.yml" }, { workflow: "publish-social.yml" }],
  {
    "served-commit-check.yml": [
      { id: 81, run_attempt: 1, event: "schedule", status: "completed", conclusion: "failure", created_at: "2026-12-02T01:00:00Z", html_url: "https://example.test/runs/81" },
      { id: 81, run_attempt: 1, event: "schedule", status: "completed", conclusion: "failure", created_at: "2026-12-02T01:00:00Z" },
      { id: 82, run_attempt: 1, event: "schedule", status: "completed", conclusion: "timed_out", created_at: "2026-12-02T02:00:00Z" },
      { id: 83, run_attempt: 1, event: "schedule", status: "completed", conclusion: "success", created_at: "2026-12-02T03:00:00Z" },
      { id: 84, run_attempt: 1, event: "workflow_dispatch", status: "completed", conclusion: "failure", created_at: "2026-12-02T03:00:00Z" },
      { id: 85, run_attempt: 1, event: "schedule", status: "in_progress", conclusion: null, created_at: "2026-12-02T03:00:00Z" },
      { id: 86, run_attempt: 1, event: "schedule", status: "completed", conclusion: "failure", created_at: "2026-12-01T23:59:59Z" },
    ],
    "publish-social.yml": [
      { id: 90, run_attempt: 2, event: "schedule", status: "completed", conclusion: "cancelled", created_at: "2026-12-02T02:30:00Z" },
    ],
  },
  "2026-12-02T00:00:00.000Z",
);
assert.deepEqual(failureGroups.map((group) => [group.conclusion, group.runs.map((run) => [run.id, run.streakCount, run.streakStartedAt])]), [
  ["cancelled", [[90, 1, "2026-12-02T02:30:00Z"]]],
  ["failure", [[81, 3, "2026-12-01T23:59:59Z"]]],
  ["timed_out", [[82, 3, "2026-12-01T23:59:59Z"]]],
], "scheduled failures are grouped by conclusion, deduplicated per run attempt, and carry the consecutive-failure streak");

// The watchdog must only start runs: no writes to contents, no PR comments.
assert.match(watchdog, /actions: write/);
assert.doesNotMatch(watchdog, /contents: write/);
assert.match(watchdog, /node scripts\/check-workflow-heartbeats\.mjs/);
assert.match(watchdog, /cron: "7,22,37,52 \* \* \* \*"/, "the watchdog runs every fifteen minutes, not every five");

// A watched workflow whose manual dispatch requires an input rejects a dispatch that omits it.
// That is what happened on 2026-12-09: audit-video-media answered HTTP 422 and the whole
// watchdog run went red, so the safety net was down exactly when it was needed. Every required
// dispatch input must therefore be supplied by the target that watches that workflow.
for (const target of WATCHDOG_TARGETS) {
  const workflow = readFileSync(".github/workflows/" + target.workflow, "utf8");
  const dispatchBlock = workflow.split(/^  workflow_dispatch:/m)[1]?.split(/^  [a-z]/m)[0] ?? "";
  const inputsBlock = dispatchBlock.split(/^    inputs:/m)[1] ?? "";
  const requiredInputs = [...inputsBlock.split(/\n      (?=[a-z0-9_]+:\s*$)/m)]
    // A required input that declares a default is fine: GitHub applies the default when a
    // dispatch omits it. Only a required input with no default makes the dispatch fail.
    .filter((chunk) => /required:\s*true/.test(chunk) && !/^\s+default:/m.test(chunk))
    .map((chunk) => chunk.match(/^\s*([a-z0-9_]+):\s*$/m)?.[1])
    .filter(Boolean);
  for (const input of requiredInputs) {
    assert.ok(
      target.inputs && typeof target.inputs[input] === "string" && target.inputs[input].length > 0,
      `${target.workflow} requires the dispatch input "${input}"; the watchdog must supply it`,
    );
  }
}

// The external trigger must stay wired to the workflows the watchdog covers.
const cronWorker = readFileSync("workers/cron-trigger/index.mjs", "utf8");
const cronConfig = readFileSync("workers/cron-trigger/wrangler.jsonc", "utf8");
assert.match(cronConfig, /"crons":\s*\["\*\/5 \* \* \* \*"\]/, "the external trigger fires every five minutes");
// The trigger fires every five minutes and decides each target by its own offset. A target on a
// five-minute offset is started on every fire, which is how the watchdog and the publisher were
// started 1,953 times in three days. The offset is the cadence that matters, so it is pinned here.
const targetBlock = (workflow) => {
  const at = cronWorker.indexOf('workflow: "' + workflow + '"');
  assert.ok(at > 0, "the external trigger must still cover " + workflow);
  return Number(cronWorker.slice(at).match(/everyMinutes:\s*(\d+)/)?.[1]);
};
assert.ok(targetBlock("scheduler-watchdog.yml") >= 15, "the trigger must not start the watchdog every five minutes");
assert.ok(targetBlock("publish-social.yml") >= 15, "the trigger must not start the publisher every five minutes");
assert.ok(
  cronWorker.includes('"scheduler-watchdog.yml"'),
  "the external trigger must dispatch the watchdog, which decides what is stale",
);
assert.ok(
  cronWorker.includes("env.GH_TOKEN") && cronWorker.includes("x-trigger-secret"),
  "the external trigger reads its token from a secret and guards its manual path",
);

console.log("scheduler-watchdog: ok");
