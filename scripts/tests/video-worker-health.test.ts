import assert from "node:assert/strict";
import test from "node:test";

import {
  WORKER_STALE_AFTER_HOURS,
  resolveVideoWorkerHealth,
} from "../../src/features/admin/lib/video-worker-health";

/**
 * The three shapes the banner has to tell apart, plus the stale case. They are named after the runs
 * that produced them on 2026-12-20, because that is where the defect was found:
 *
 *  - 09:22Z: the run died with an AbortError before claiming anything - processed 0, failed 1, no
 *    film behind it. That is an outage and must stay red.
 *  - a run that refused its only film - processed 0, failed 1, a film with the gate's sentence.
 *    The worker ran and a gate said no. That must not say «متعطل».
 *  - 11:35Z: 7 processed, 2 completed, 5 refused, and the workflow concluded success. Nothing red.
 */

const NOW = Date.parse("2026-12-20T13:00:00Z");
const RUN_URL = "https://github.com/zikrmediaofficial-Main/Zikr/actions/runs/50606872982";

function note(status: string) {
  return { status, runId: "50606872982", runUrl: RUN_URL, event: "workflow_dispatch", at: "2026-12-20T09:25:26Z" };
}

function counts(over: Partial<{ startedAt: string; finishedAt: string; processed: number; failed: number; completed: number }>) {
  return {
    startedAt: over.startedAt ?? "2026-12-20T09:22:41Z",
    finishedAt: over.finishedAt ?? "2026-12-20T09:25:26Z",
    processed: over.processed ?? 0,
    failed: over.failed ?? 0,
    completed: over.completed ?? 0,
  };
}

test("a run that died before claiming a film is an outage", () => {
  // 09:22Z: processed 0, failed 1, no refused film. This is the abort, not a refusal.
  const health = resolveVideoWorkerHealth({
    note: note("failure"),
    counts: counts({ processed: 0, failed: 1, completed: 0 }),
    refusedFilm: null,
    sameRun: true,
    now: NOW,
  });
  assert.equal(health.kind, "outage");
});

test("a run that refused its only film is not an outage, and carries the gate's sentence", () => {
  // processed 0, failed 1, and a film row whose error_details names the gate.
  const health = resolveVideoWorkerHealth({
    note: note("failure"),
    counts: counts({ processed: 0, failed: 1, completed: 0 }),
    refusedFilm: {
      id: "3d06d3e1-b940-43bd-9691-0c56967b7d9f",
      reason: "adhkar card text: would draw text that is not the dhikr (empty, matched \"\")",
      status: "failed",
    },
    sameRun: true,
    now: NOW,
  });
  assert.equal(health.kind, "refusals");
  if (health.kind !== "refusals") return;
  assert.equal(health.filmId, "3d06d3e1-b940-43bd-9691-0c56967b7d9f");
  assert.match(health.reason ?? "", /not the dhikr/);
  assert.equal(health.refused, 99);
  assert.equal(health.runUrl, RUN_URL);
});

test("a batch where some films succeeded and some were refused is not an outage", () => {
  // 11:35Z: 7 processed, 2 completed, 5 refused, workflow success.
  const health = resolveVideoWorkerHealth({
    note: note("success"),
    counts: counts({ finishedAt: "2026-12-20T11:44:58Z", processed: 7, failed: 5, completed: 2 }),
    refusedFilm: { id: "x", reason: "P08 burned-in text QA rejected the render", status: "failed" },
    sameRun: true,
    now: NOW,
  });
  assert.equal(health.kind, "healthy");
});

test("a healthy run with nothing refused is healthy", () => {
  const health = resolveVideoWorkerHealth({
    note: note("success"),
    counts: counts({ finishedAt: "2026-12-20T11:44:58Z", processed: 6, failed: 0, completed: 6 }),
    refusedFilm: null,
    sameRun: true,
    now: NOW,
  });
  assert.equal(health.kind, "healthy");
});

test("a queue nobody has touched for fourteen hours is an outage even if the last film was refused", () => {
  const health = resolveVideoWorkerHealth({
    note: note("failure"),
    counts: counts({ finishedAt: "2026-12-19T20:00:00Z", processed: 1, failed: 1, completed: 0 }),
    refusedFilm: { id: "y", reason: "a gate said no", status: "failed" },
    sameRun: true,
    now: NOW,
  });
  assert.equal(health.kind, "outage");
  if (health.kind !== "outage") return;
  assert.equal(health.stale, true);
  assert.ok((health.hoursSince ?? 0) > WORKER_STALE_AFTER_HOURS);
});

test("a cancelled workflow with a refused film is a refusal, not a cancellation of the worker", () => {
  // The status note records GitHub's conclusion, and a cancelled run is not by itself an outage.
  const health = resolveVideoWorkerHealth({
    note: note("cancelled"),
    counts: counts({ processed: 1, failed: 1, completed: 0 }),
    refusedFilm: { id: "z", reason: "narration does not exactly match the published source text", status: "retry_wait" },
    sameRun: true,
    now: NOW,
  });
  assert.equal(health.kind, "refusals");
});

test("counts from the linked run are presented as that run's counts", () => {
  const health = resolveVideoWorkerHealth({
    note: note("failure"),
    counts: counts({ processed: 7, failed: 5, completed: 2 }),
    refusedFilm: { id: "z", reason: "a gate said no", status: "failed" },
    sameRun: true,
    now: NOW,
  });
  assert.equal(health.kind, "refusals");
  if (health.kind !== "refusals") return;
  assert.equal(health.countsFromLinkedRun, true);
  assert.equal(health.processed, 7);
  assert.equal(health.refused, 5);
});

test("counts from a different run are not presented as the linked run's counts", () => {
  // The note names run A; the newest queue row belongs to run B (or to none we can prove).
  // The sentence may still report the queue's numbers, but it must not call them this run's.
  const health = resolveVideoWorkerHealth({
    note: note("failure"),
    counts: counts({ processed: 7, failed: 5, completed: 2 }),
    refusedFilm: { id: "z", reason: "a gate said no", status: "failed" },
    sameRun: false,
    now: NOW,
  });
  assert.equal(health.kind, "refusals");
  if (health.kind !== "refusals") return;
  assert.equal(health.countsFromLinkedRun, false);
  assert.equal(health.processed, 7);
  assert.equal(health.runUrl, RUN_URL);
});
