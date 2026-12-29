import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { CRON_TRIGGER_TARGETS, dueTargets } from "../../workers/cron-trigger/index.mjs";

// The workflow's own schedule is a fallback now, not the cadence: the Worker dispatches the four
// slots punctually, and on 2026-12-16 GitHub's fires arrived 42 to 103 minutes late and produced a
// duplicate run with zero claims nine minutes after the Worker's dispatch had already worked. So
// the invariant is no longer equality. Read the cron from the workflow rather than restating it.
const workflow = readFileSync(".github/workflows/generate-ai-video.yml", "utf8");
const cronMatch = workflow.match(/^\s*-\s*cron:\s*"([^"]+)"/m);
assert.ok(cronMatch, "generate-ai-video.yml must declare a schedule cron for the Worker slots to mirror");

const [minuteField, hourField] = cronMatch[1].trim().split(/\s+/);
const cronMinutes = Number(minuteField);
const cronHours = hourField.split(",").map(Number);
assert.ok(Number.isInteger(cronMinutes), `cron minute must be a plain integer, got "${minuteField}"`);
assert.ok(cronHours.every(Number.isInteger), `cron hours must be a plain integer list, got "${hourField}"`);

const videoTarget = CRON_TRIGGER_TARGETS.find((target) => target.workflow === "generate-ai-video.yml");
assert.ok(videoTarget, "the Worker must target generate-ai-video.yml: its own cron is the only thing starting it");

assert.equal(
  cronHours.length,
  1,
  "the fallback is one fire a day: a second hour is a second duplicate of a punctual dispatch",
);
assert.ok(
  videoTarget.slotsUtc.includes(cronHours[0]),
  "the fallback hour must be a slot the Worker also dispatches, or it fires at a time production does not expect",
);
assert.equal(
  cronHours[0],
  Math.min(...videoTarget.slotsUtc),
  "the fallback is the first slot of the day, which is the quiet one for both the site and the runner pool",
);
assert.equal(
  videoTarget.slotMinuteOfHour,
  cronMinutes,
  "the Worker's slot minute must be the workflow's cron minute",
);
assert.equal(
  videoTarget.slotWindowMinutes,
  5,
  "the slot window must be one five-minute boundary wide, so a slot cannot dispatch twice",
);

// Walk a full UTC day of Worker boundaries and count what the video workflow would get.
const dispatches = [];
for (let minuteOfDay = 0; minuteOfDay < 24 * 60; minuteOfDay += 5) {
  const boundary = new Date(Date.UTC(2026, 11, 16, 0, minuteOfDay));
  if (dueTargets(boundary).some((target) => target.workflow === "generate-ai-video.yml")) {
    dispatches.push(boundary.toISOString().slice(11, 16));
  }
}

assert.deepEqual(
  dispatches,
  ["03:20", "09:20", "15:20", "21:20"],
  "the video workflow must be dispatched once in each scheduled hour, on the first Worker boundary after the cron minute",
);

// Guard the guard: the same walk must still dispatch the interval targets, or a broken
// slot branch would pass by dispatching nothing at all.
const counts = new Map();
for (let minuteOfDay = 0; minuteOfDay < 24 * 60; minuteOfDay += 5) {
  const boundary = new Date(Date.UTC(2026, 11, 16, 0, minuteOfDay));
  for (const target of dueTargets(boundary)) {
    counts.set(target.workflow, (counts.get(target.workflow) ?? 0) + 1);
  }
}
assert.equal(counts.get("scheduler-watchdog.yml"), 96, "the 15-minute watchdog cadence must not change");
assert.equal(counts.get("publish-social.yml"), 96, "the 15-minute social publish cadence must not change");
assert.equal(counts.get("publish-site-content.yml"), 72, "the 20-minute site publish cadence: every second boundary, and no film waits on it because films publish from the slot scheduler");
assert.equal(counts.get("publish-stall-guard.yml"), 24, "the hourly stall guard cadence must not change");

console.log("Cron-trigger video slot check passed.");
