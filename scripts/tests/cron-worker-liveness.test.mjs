// The cron Worker is the scheduler for seven workflows, and its death is invisible: every symptom
// reads as GitHub's scheduler being flaky. So the check that watches it must be red when the Worker
// stops, green when it dispatches, and - the part that is easy to get wrong - it must not accept
// anything that merely looks like a dispatch.
//
// A run of one of the seven is not evidence. publish-social also fires on workflow_run, a person or
// a recovery script can dispatch any of them, and the runs list labels all of it workflow_dispatch.
// The Worker passes dispatch_origin=cron-worker to all seven and each workflow writes it into
// run-name, so the marker is the evidence and everything else is coincidence wearing the same shape.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  CRON_WORKER_NAME,
  CRON_WORKER_SCHEDULE,
  WORKER_DISPATCH_MARKER,
  WORKER_STARTED_WORKFLOWS,
  evaluateCronWorkerLiveness,
  livenessFailureMessage,
} from "../jobs/cron-worker-liveness.mjs";

const NOW = Date.parse("2026-12-22T10:30:00Z");
const minutesAgo = (minutes) => new Date(NOW - minutes * 60000).toISOString();
const run = (workflow, minutes, name, event = "workflow_dispatch") => ({
  workflow,
  id: Math.round(minutes * 1000),
  event,
  name,
  createdAt: minutesAgo(minutes),
});
const workerRun = (workflow, minutes) => run(workflow, minutes, `${WORKER_DISPATCH_MARKER} - ${workflow}`);
const humanRun = (workflow, minutes, event = "workflow_dispatch") => run(workflow, minutes, `unlabelled - ${workflow}`, event);

test("a Worker dispatch inside the window is alive", () => {
  const verdict = evaluateCronWorkerLiveness({
    runs: [workerRun("publish-site-content.yml", 8), workerRun("publish-social.yml", 12)],
    now: NOW,
    windowMinutes: 45,
  });
  assert.equal(verdict.alive, true);
  assert.equal(verdict.minutesSinceLastDispatch, 8);
});

test("no Worker dispatch inside the window is red, and names the Worker and its cron", () => {
  const verdict = evaluateCronWorkerLiveness({
    runs: [workerRun("publish-site-content.yml", 90), workerRun("publish-social.yml", 120)],
    now: NOW,
    windowMinutes: 45,
  });
  assert.equal(verdict.alive, false);
  const message = livenessFailureMessage(verdict);
  assert.match(message, new RegExp(CRON_WORKER_NAME));
  assert.match(message, new RegExp(CRON_WORKER_SCHEDULE.replace(/[*]/g, "\\*")));
  assert.match(message, /Last dispatch: /);
  assert.match(message, /90 minutes ago/);
  assert.match(message, /run-name/);
  assert.doesNotMatch(message, /workflow failed|run failed/i);
});

test("a person's fresh dispatch leaves it red", () => {
  // The fault a reviewer caught in the first version of this check: it counted workflow_dispatch
  // runs, so anyone could dispatch the publisher and turn a dead Worker green.
  const verdict = evaluateCronWorkerLiveness({
    runs: [humanRun("publish-site-content.yml", 4), humanRun("publish-social.yml", 6)],
    now: NOW,
    windowMinutes: 45,
  });
  assert.equal(verdict.alive, false);
});

test("a workflow_run start leaves it red", () => {
  // publish-social fires on workflow_run as well, so a run of it can arrive with no dispatch at all.
  const verdict = evaluateCronWorkerLiveness({
    runs: [humanRun("publish-social.yml", 3, "workflow_run")],
    now: NOW,
    windowMinutes: 45,
  });
  assert.equal(verdict.alive, false);
});

test("a GitHub cron firing for one of the seven leaves it red", () => {
  const verdict = evaluateCronWorkerLiveness({
    runs: [
      humanRun("generate-ai-video.yml", 3, "schedule"),
      humanRun("site-health.yml", 5, "schedule"),
      workerRun("publish-site-content.yml", 300),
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

test("every workflow the Worker starts declares dispatch_origin and writes it into run-name", () => {
  // Without both halves the marker never reaches the runs list, and the check silently loses its
  // evidence - the failure mode it exists to avoid.
  for (const workflow of WORKER_STARTED_WORKFLOWS) {
    const source = readFileSync(`.github/workflows/${workflow}`, "utf8");
    assert.match(source, /^run-name: .*github\.event\.inputs\.dispatch_origin/m, `${workflow} must put dispatch_origin in run-name`);
    assert.match(source, /^ {6}dispatch_origin:$/m, `${workflow} must declare the dispatch_origin input`);
  }
});

test("the Worker passes the marker to all seven, and the list here matches its own", () => {
  const worker = readFileSync("workers/cron-trigger/index.mjs", "utf8");
  const targets = [...worker.matchAll(/workflow:\s*"([^"]+\.yml)"([^}]*)\}/g)].map(([, name, rest]) => ({
    name,
    marked: rest.includes('dispatch_origin: "cron-worker"'),
  }));
  assert.deepEqual(targets.map((t) => t.name).sort(), [...WORKER_STARTED_WORKFLOWS].sort());
  for (const target of targets) {
    assert.equal(target.marked, true, `${target.name} must be dispatched with dispatch_origin=cron-worker`);
  }
});
