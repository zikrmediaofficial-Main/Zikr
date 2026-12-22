// The cron Worker is the scheduler for seven workflows, and its death is invisible: every symptom
// reads as GitHub's scheduler being flaky. So the check that watches it must be red when the Worker
// stops, green when it dispatches, and must not be fooled by a GitHub cron firing on its own.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  CRON_WORKER_NAME,
  CRON_WORKER_SCHEDULE,
  WORKER_ONLY_WORKFLOWS,
  WORKER_STARTED_WORKFLOWS,
  evaluateCronWorkerLiveness,
  livenessFailureMessage,
} from "../jobs/cron-worker-liveness.mjs";

const NOW = Date.parse("2026-12-22T10:30:00Z");
const minutesAgo = (minutes) => new Date(NOW - minutes * 60000).toISOString();
const run = (workflow, minutes, event = "workflow_dispatch") => ({
  workflow,
  id: Math.round(minutes * 1000),
  event,
  createdAt: minutesAgo(minutes),
});

test("a Worker dispatch inside the window is alive", () => {
  const verdict = evaluateCronWorkerLiveness({
    runs: [run("publish-site-content.yml", 8), run("publish-social.yml", 12)],
    now: NOW,
    windowMinutes: 45,
  });
  assert.equal(verdict.alive, true);
  assert.equal(verdict.minutesSinceLastDispatch, 8);
});

test("no Worker dispatch inside the window is red, and says so with the Worker's name and cron", () => {
  const verdict = evaluateCronWorkerLiveness({
    runs: [run("publish-site-content.yml", 90), run("publish-social.yml", 120)],
    now: NOW,
    windowMinutes: 45,
  });
  assert.equal(verdict.alive, false);
  const message = livenessFailureMessage(verdict);
  assert.match(message, new RegExp(CRON_WORKER_NAME));
  assert.match(message, new RegExp(CRON_WORKER_SCHEDULE.replace(/[*]/g, "\\*")));
  assert.match(message, /Last dispatch: /);
  assert.match(message, /90 minutes ago/);
  // It must not describe the problem as a workflow failure.
  assert.doesNotMatch(message, /workflow failed|run failed/i);
});

test("a GitHub cron firing for one of the seven is not evidence about the Worker", () => {
  const verdict = evaluateCronWorkerLiveness({
    runs: [
      // The video worker's own GitHub cron, which does arrive sometimes and says nothing about
      // whether the Worker is alive.
      run("generate-ai-video.yml", 3, "schedule"),
      run("site-health.yml", 5, "schedule"),
      run("publish-site-content.yml", 300),
    ],
    now: NOW,
    windowMinutes: 45,
  });
  assert.equal(verdict.alive, false);
});

test("no runs at all is red rather than an empty pass", () => {
  const verdict = evaluateCronWorkerLiveness({ runs: [], now: NOW, windowMinutes: 45 });
  assert.equal(verdict.alive, false);
  assert.match(livenessFailureMessage(verdict), /No dispatch was found/);
});

test("the two workflows it counts really have no cron of their own", () => {
  // The whole premise: if one of these gains a schedule, a run of it stops being proof that the
  // Worker dispatched, and this check would go green on a dead Worker.
  for (const workflow of WORKER_ONLY_WORKFLOWS) {
    const source = readFileSync(`.github/workflows/${workflow}`, "utf8");
    const onBlock = source.slice(source.indexOf("\non:"), source.indexOf("\npermissions:") > -1 ? source.indexOf("\npermissions:") : undefined);
    assert.doesNotMatch(onBlock, /schedule:/, `${workflow} must have no cron of its own, or the liveness check stops proving anything`);
    assert.match(onBlock, /workflow_dispatch:/, `${workflow} must be dispatchable`);
  }
});

test("the watch list is the seven the Worker starts", () => {
  assert.deepEqual(WORKER_STARTED_WORKFLOWS, [
    "publish-site-content.yml",
    "publish-social.yml",
    "publish-stall-guard.yml",
    "video-publish-scheduler.yml",
    "site-health.yml",
    "scheduler-watchdog.yml",
    "generate-ai-video.yml",
  ]);
});

test("the Worker's own target list is the same seven, read from its source", () => {
  // If the Worker starts a workflow this check does not watch, a dead Worker is still caught by the
  // two dispatch-only ones - but a NEW workflow added to the Worker and not here would be watched
  // by nothing. This keeps the two lists from drifting apart silently.
  const worker = readFileSync("workers/cron-trigger/index.mjs", "utf8");
  const targets = [...worker.matchAll(/workflow:\s*"([^"]+\.yml)"/g)].map((match) => match[1]);
  assert.deepEqual([...targets].sort(), [...WORKER_STARTED_WORKFLOWS].sort());
});
