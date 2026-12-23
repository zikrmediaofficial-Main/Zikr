// The contrast reference used to be recaptured by the deploy's own `baseline` job
// (`needs: [freshness, deploy]`, `if: always() && ...`), which ran even when the deploy
// failed. That shape is gone on purpose: the deploy no longer sweeps a fixed set, so it
// must not publish a reference either — a regression deployed at 06:30 could otherwise be
// captured as the new reference minutes later and judge itself green. The schedule owns
// the reference now, and only moves it forward on a clean measurement.
//
// What must still hold:
//   1. The deploy workflow carries no job that publishes the contrast reference, whatever that
//      job is called. The reference is the `contrast-baseline` artifact, so the guard looks at
//      what each parsed job uploads. A guard that named the old job, or matched the old line of
//      YAML, would pass a new job that uploads the same artifact under another name — and that is
//      the shape a regression would take to capture itself as the new normal.
//   2. The scheduled sweep captures the reference only after its own sweep succeeded, on the daily
//      fire (or an explicit dispatch), never from a sweep that never gated. Asserted on the parsed
//      `if:` value, because a condition is a value in this file: as text, a comment that mentions
//      `always()` is indistinguishable from a job that runs on it.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";

const REFERENCE_ARTIFACT = "contrast-baseline";

function readWorkflow(path) {
  const doc = parseYaml(readFileSync(path, "utf8"));
  assert.ok(doc && typeof doc === "object" && doc.jobs, `${path} must parse as a workflow with jobs`);
  return doc;
}

/** The jobs that publish the contrast reference: an artifact upload named for it. */
function publishingJobs(doc) {
  return Object.entries(doc.jobs).filter(([, job]) =>
    (job.steps ?? []).some(
      (step) =>
        String(step.uses ?? "").includes("upload-artifact") &&
        String(step.with?.name ?? "").trim() === REFERENCE_ARTIFACT,
    ),
  );
}

const deploy = readWorkflow(".github/workflows/deploy-cloudflare.yml");

// 1. The deploy publishes no reference at all. 2026-12-17 is the reason: deploy #6 failed its
// admin sweep, recorded no baseline, and every sweep after it compared against an empty file.
// Removing the capture from the deploy removes that failure mode at the root instead of
// re-conditioning it, and this holds for any job that tries to bring it back.
assert.deepEqual(
  publishingJobs(deploy).map(([name]) => name),
  [],
  "the deploy must not publish the contrast reference from the build it just shipped, whatever the job is called",
);

const schedule = readWorkflow(".github/workflows/deployed-contrast-schedule.yml");

// 2. The schedule publishes it, from a job that requires the sweep to have concluded green.
const schedulePublishers = publishingJobs(schedule);
assert.equal(schedulePublishers.length, 1, "exactly one job in the scheduled sweep may publish the contrast reference");
const [captureName, capture] = schedulePublishers[0];

const needs = Array.isArray(capture.needs) ? capture.needs : [capture.needs].filter(Boolean);
assert.ok(needs.includes("sweep"), `the reference capture (${captureName}) must depend on the sweep, so its result is a fact it can be held to`);

const condition = String(capture.if ?? "");
assert.ok(condition.length > 0, `the reference capture (${captureName}) must state a condition, or it runs on every fire including one whose sweep failed`);
assert.match(
  condition,
  /needs\.sweep\.result\s*==\s*'success'/,
  `the reference capture (${captureName}) must require a clean sweep before publishing; its condition is "${condition}"`,
);
assert.doesNotMatch(condition, /always\(\)/, `the reference capture (${captureName}) must not publish on always(): a failed sweep would republish the regression it found as the new reference`);

console.log("✅ The contrast reference only moves on a clean measurement, and only from the schedule");
