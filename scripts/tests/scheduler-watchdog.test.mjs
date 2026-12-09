import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WATCHDOG_TARGETS, isStale } from "../check-workflow-heartbeats.mjs";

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
  "refresh-offline-content.yml",
  "storage-retention.yml",
  "sync-social-insights.yml",
  "supabase-production-health.yml",
  "audit-video-media.yml",
];
const watched = new Set(WATCHDOG_TARGETS.map((target) => target.workflow));
const publisherTarget = WATCHDOG_TARGETS.find((target) => target.workflow === "publish-social.yml");
assert.ok(publisherTarget && publisherTarget.maxGapMinutes <= 10, "the publisher must be dispatched within one five-minute window, not half an hour later");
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

// The watchdog must only start runs: no writes to contents, no PR comments.
assert.match(watchdog, /actions: write/);
assert.doesNotMatch(watchdog, /contents: write/);
assert.match(watchdog, /node scripts\/check-workflow-heartbeats\.mjs/);
assert.match(watchdog, /cron: "4,9,14,19,24,29,34,39,44,49,54,59 \* \* \* \*"/);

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
assert.match(cronConfig, /"crons":\s*\["\*\/5 \* \* \* \*"\]/, "the external trigger must run every five minutes");
assert.ok(
  cronWorker.includes('"scheduler-watchdog.yml"'),
  "the external trigger must dispatch the watchdog, which decides what is stale",
);
assert.ok(
  cronWorker.includes("env.GH_TOKEN") && cronWorker.includes("x-trigger-secret"),
  "the external trigger reads its token from a secret and guards its manual path",
);

console.log("scheduler-watchdog: ok");
