/**
 * "Due by now" expects the publishing cadence, not the headroom.
 *
 * The check used the daily target, which is 20 - room for retries and manual dispatches - while the
 * schedule can express four slots. So from the first window of the day the seeder believed five
 * films were owed and the shortfall read as overdue until midnight.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { videoDueByNow } from "../../src/features/videos/config/daily-target";

// Four a day, arriving one per window.
assert.equal(videoDueByNow(4, 1), 1);
assert.equal(videoDueByNow(4, 2), 2);
assert.equal(videoDueByNow(4, 3), 3);
assert.equal(videoDueByNow(4, 4), 4);
// The case that was wrong: a target of twenty paced the day at five films by the first window.
assert.equal(videoDueByNow(20, 1), 5);
assert.equal(videoDueByNow(20, 4), 20);
// A missing or nonsense setting falls back to the cadence, never to the headroom.
assert.equal(videoDueByNow(undefined, 2), 2);
assert.equal(videoDueByNow("not a number", 4), 4);

// The seeder must pace on the pacing target, and the old arithmetic must be gone.
const seeder = readFileSync(join(process.cwd(), "scripts/jobs/template-video-automation.ts"), "utf8");
assert.ok(seeder.includes("videoDueByNow(pacingTarget, scheduleWindow)"), "the seeder must pace on the pacing target");
assert.equal(seeder.includes("Math.ceil((dailyTarget * scheduleWindow) / 4)"), false, "the daily target must not pace the day");
// The headroom still governs what may be made.
assert.ok(seeder.includes("resolveWorkerDailyTarget(process.env.DAILY_VIDEO_TARGET)"), "the daily target still caps the day");

// And the worker reads the setting and hands it to the seeder.
const worker = readFileSync(join(process.cwd(), "scripts/run-background-jobs.ts"), "utf8");
assert.ok(worker.includes("video_automation_pacing_target"), "the worker must fetch the pacing setting");
assert.ok(worker.includes("process.env.VIDEO_PACING_TARGET = String(settings.pacingTarget)"), "the worker must pass it through");

console.log("pacing-target: all checks passed");
