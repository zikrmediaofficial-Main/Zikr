import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dueDispatches } from "../../src/features/videos/services/publish-slot-schedule";

// A disabled slot must never be dispatched, and the guard has to exist in two independent places: the
// scheduler's read filters disabled rows out at the query, and dueDispatches skips them again. Either one
// alone is a single point of failure - a row that never arrives cannot be dispatched by a loop that later
// forgets the if, and a loop that still checks cannot dispatch a row the query handed it by mistake.

const scheduler = readFileSync("scripts/jobs/publish-slot-scheduler.ts", "utf8");
assert.match(
  scheduler,
  /video_publish_slots\?[^"]*enabled=eq\.true/,
  "the scheduler's read filters disabled slots in the query, not only in the loop",
);

const schedule = readFileSync("src/features/videos/services/publish-slot-schedule.ts", "utf8");
assert.match(schedule, /if \(!slot\.enabled\) continue;/, "dueDispatches keeps its own disabled check");

// The behaviour the two guards protect: an enabled slot is due inside its window, a disabled one never is.
const slots = [
  { slotId: "enabled", minuteOfDay: 600, daysOfWeek: [0, 1, 2, 3, 4, 5, 6], enabled: true },
  { slotId: "disabled", minuteOfDay: 600, daysOfWeek: [0, 1, 2, 3, 4, 5, 6], enabled: false },
];
const due = dueDispatches({
  slots,
  leadMinutes: 30,
  localNow: { date: "2026-12-15", weekday: 2, minuteOfDay: 580 },
  windowMinutes: 10,
  dispatched: new Set(),
});
assert.deepEqual(due.map((item) => item.slotId), ["enabled"], "only the enabled slot is due");

console.log("publish slot disabled guard: the query and the loop both refuse a disabled slot");
