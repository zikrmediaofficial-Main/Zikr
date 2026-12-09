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

console.log("scheduler-watchdog: ok");
