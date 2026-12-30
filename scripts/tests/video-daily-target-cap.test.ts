import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_VIDEO_DAILY_TARGET, MAX_VIDEO_DAILY_TARGET, MAX_VIDEO_DAILY_TARGET_OVERRIDE, effectiveVideoDailyTarget, effectiveVideoDailyTargetForDay, resolveWorkerDailyTarget } from "../../src/features/videos/config/daily-target";
import { getIntegerAdminSettingDefinition } from "../../src/features/admin/config/settings-registry";

assert.equal(MAX_VIDEO_DAILY_TARGET, 50);
assert.equal(DEFAULT_VIDEO_DAILY_TARGET, 50);
assert.equal(effectiveVideoDailyTarget(500), 50, "a larger stored target is clamped to the worker cap");
assert.equal(effectiveVideoDailyTarget(0), 1);
assert.equal(effectiveVideoDailyTarget("nope"), 50);
const def = getIntegerAdminSettingDefinition("video_automation_daily_target");
assert.equal(def?.maximum, MAX_VIDEO_DAILY_TARGET, "Admin maximum equals the worker cap");
assert.equal(def?.formFallback, MAX_VIDEO_DAILY_TARGET);
assert.equal(MAX_VIDEO_DAILY_TARGET_OVERRIDE, 100, "a dated override may lift one day to a hundred");
assert.equal(
  effectiveVideoDailyTargetForDay(50, { date: "2026-12-04", value: 100, today: "2026-12-04" }),
  100,
  "a dated override applies on its own Cairo day",
);
assert.equal(
  effectiveVideoDailyTargetForDay(50, { date: "2026-12-04", value: 100, today: "2026-12-05" }),
  50,
  "the same override is inert on any other day",
);
assert.equal(effectiveVideoDailyTargetForDay(50, { date: "", value: 100, today: "2026-12-04" }), 50);
assert.equal(
  effectiveVideoDailyTargetForDay(50, { date: "2026-12-04", value: 999, today: "2026-12-04" }),
  MAX_VIDEO_DAILY_TARGET_OVERRIDE,
  "an override cannot exceed its own ceiling",
);
assert.equal(effectiveVideoDailyTargetForDay(50, { date: "2026-12-04", value: "nope", today: "2026-12-04" }), 50);
assert.equal(resolveWorkerDailyTarget(100), 100, "the worker accepts a validated override target");
assert.equal(resolveWorkerDailyTarget(999), MAX_VIDEO_DAILY_TARGET_OVERRIDE, "the worker bounds an absurd target");
assert.equal(resolveWorkerDailyTarget("nope"), DEFAULT_VIDEO_DAILY_TARGET);
const worker = readFileSync(new URL("../jobs/template-video-automation.ts", import.meta.url), "utf8");
assert.ok(worker.includes("resolveWorkerDailyTarget(process.env.DAILY_VIDEO_TARGET)"), "worker uses the shared cap resolver");
assert.ok(worker.includes("const seedBudget = Math.max(0, dailyTarget - alreadySeededToday)"), "the all-types seed is bounded by the daily target, not by the mode list alone");
assert.ok(worker.includes("expressiblePublishSlots"), "the seed is bounded by the publish slots the schedule can express");
// The count is the day the grid names now: five every day, seven on Friday. The old assertion pinned
// the expression that compared two arrays, and the arrays are gone - the grid is what both the
// scheduler and the worker read, so that is what this holds them to.
assert.ok(worker.includes("const expressiblePublishSlots = gridDay.length;"), "the schedule and the publisher must agree on how many slots exist");
const runner = readFileSync(new URL("../run-background-jobs.ts", import.meta.url), "utf8");
assert.ok(runner.includes("MAX_VIDEO_DAILY_TARGET,"), "runner bounds the setting by the shared cap");
assert.ok(runner.includes("effectiveVideoDailyTargetForDay("), "runner applies a dated override only on its own day");
assert.ok(runner.includes("video_automation_daily_target_override_date"), "runner reads the override date setting");
console.log("Video daily target cap contract passed: Admin, runner and worker agree on 50/day, with a dated one-day override up to 100.");
