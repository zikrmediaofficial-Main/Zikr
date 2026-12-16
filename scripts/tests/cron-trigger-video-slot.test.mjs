import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { CRON_TRIGGER_TARGETS, dueTargets } from "../../workers/cron-trigger/index.mjs";

// The video workflow's four-a-day cadence is the thing this covers, so the slot table and the
// workflow's own cron must agree. Read the cron from the workflow rather than restating it.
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

assert.deepEqual(
  [...videoTarget.slotsUtc].sort((a, b) => a - b),
  [...cronHours].sort((a, b) => a - b),
  "the Worker's slots must be the workflow's cron hours, or the fallback fires at times production does not expect",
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
assert.equal(counts.get("publish-site-content.yml"), 144, "the 10-minute site publish cadence must not change");
assert.equal(counts.get("publish-stall-guard.yml"), 24, "the hourly stall guard cadence must not change");

console.log("Cron-trigger video slot check passed.");
