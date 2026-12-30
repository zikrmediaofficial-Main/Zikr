import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canReserveVideoPublishAt,
  resolveNextVideoPublishAt,
  type VideoPublishSlot,
} from "../../src/features/social/services/video-publishing-schedule";
import { videoPublishSlotsFromRows } from "../../src/features/social/services/video-publish-slots";
import { VIDEO_DAY_GRID, gridMinutesForWeekday } from "../../src/features/videos/services/video-day-grid";

// Every hour the worker's programme lists must be an hour the schedule holds.
//
// This is the invariant that was missing on 2026-12-18, when a Friday row was queued for 16:00 Cairo: a
// real programme hour, and not one of the schedule's four, so the control centre could never have shown
// that publish. The worker now refuses a time the table does not hold, but a refusal alone would quietly
// move the Friday programme onto the daily hours, so the table has to carry the programme's hours too.
//
// The programme's times used to be two arrays inside the worker and the minutes live in migrations, so
// this check read the worker's source and compared them. On 2026-12-30 the arrays became the day grid -
// one table the worker, the scheduler and the migrations all describe - so the check reads the grid and
// compares it to the migration row by row. A new hour, or a day list that drifts, fails here first.

const seed = readFileSync("supabase/migrations/20261216193000_seed_video_publish_slots.sql", "utf8");
const friday = readFileSync("supabase/migrations/20261217200000_friday_programme_publish_slots.sql", "utf8");

/** The minutes and days a grid migration states, as the rows it writes. */
function gridRowsFromMigration(file: string): Map<number, number[]> {
  const text = readFileSync(file, "utf8");
  const values = /insert into video_grid_slot_days \(minute_of_day, days_of_week\) values([\s\S]*?);/.exec(text);
  assert.ok(values, `${file} must state the grid's slot table, or this check cannot read it`);
  const rows = new Map<number, number[]>();
  for (const match of values![1].matchAll(/\((\d+),\s*'\{([\d,]+)\}'/g)) {
    rows.set(Number(match[1]), match[2].split(",").map(Number));
  }
  return rows;
}

/** The days the code's grid gives each minute. */
function gridDaysByMinute(): Map<number, number[]> {
  const days = new Map<number, Set<number>>();
  for (const slot of VIDEO_DAY_GRID) {
    const set = days.get(slot.minuteOfDay) ?? new Set<number>();
    for (const day of slot.days) set.add(day);
    days.set(slot.minuteOfDay, set);
  }
  return new Map([...days].map(([minute, set]) => [minute, [...set].sort((a, b) => a - b)]));
}

const dailyProgramme = gridMinutesForWeekday(1);
const fridayProgramme = gridMinutesForWeekday(5);
assert.deepEqual(dailyProgramme, [390, 480, 960, 1080, 1200], "a normal day publishes at 06:30, 08:00, 16:00, 18:00 and 20:00");
assert.deepEqual(fridayProgramme, [390, 480, 690, 810, 960, 1080, 1200], "Friday keeps those five and adds 11:30 and 13:30");

// The grid in code and the grid in the migration, row by row: every minute, with the days it runs on.
const gridDays = gridDaysByMinute();
const statedDays = gridRowsFromMigration("supabase/migrations/20261230130000_add_friday_slots.sql");
assert.deepEqual(
  [...statedDays.keys()].sort((left, right) => left - right),
  [...gridDays.keys()].sort((left, right) => left - right),
  "the migration must state every minute the grid names, and no minute it does not",
);
for (const [minute, days] of gridDays) {
  assert.deepEqual(statedDays.get(minute), days, `the migration must give ${minute} the days the grid gives it`);
}

const seededMinutes = [...seed.matchAll(/\((\d{2,4})::smallint/g)].map((match) => Number(match[1]));
const fridayMinutes = [...friday.matchAll(/\((\d{2,4})::smallint/g)].map((match) => Number(match[1]));
assert.deepEqual(seededMinutes, [390, 480, 1080, 1200], "the seed still holds the four daily hours");
assert.deepEqual(fridayMinutes, [690, 810, 960], "the Friday migration adds 11:30, 13:30 and 16:00");
assert.deepEqual(
  [...new Set([...seededMinutes, ...fridayMinutes])].sort((left, right) => left - right),
  [390, 480, 690, 810, 960, 1080, 1200],
  "the table holds every hour either programme can name, and no hour twice",
);

for (const minute of new Set([...dailyProgramme, ...fridayProgramme])) {
  assert.ok(
    statedDays.has(minute),
    `the grid's ${minute} must be a minute the schedule holds, or the row is refused and the programme silently moves`,
  );
}

// The Friday rows are Friday-only, and the daily rows stay daily: this migration adds a day, it does not
// move the week.
assert.equal((friday.match(/'\{5\}'::smallint\[\]/g) ?? []).length >= 3, true, "each Friday slot is Friday-only");
assert.match(friday, /where not exists \(\s*select 1\s*\n?\s*from public\.video_publish_slots existing/, "the insert cannot duplicate a time on a rerun");
assert.match(friday, /not exists \(\s*select 1 from public\.video_publish_slot_versions/, "the new slots carry their baseline history row");
assert.match(friday, /raise exception 'the four daily slots must survive this migration unchanged/, "the migration asserts the daily schedule is untouched");

console.log("friday programme slots: every programme hour the worker can name is an hour the schedule holds");

// A Friday hour must be a Friday hour. The schedule now holds rows that belong to one day, and the
// reservation must not offer them on the other six.
const schedule: VideoPublishSlot[] = videoPublishSlotsFromRows([
  { minute_of_day: 390, days_of_week: [0, 1, 2, 3, 4, 5, 6] },
  { minute_of_day: 480, days_of_week: [0, 1, 2, 3, 4, 5, 6] },
  { minute_of_day: 690, days_of_week: [5] },
  { minute_of_day: 810, days_of_week: [5] },
  { minute_of_day: 960, days_of_week: [5] },
  { minute_of_day: 1080, days_of_week: [0, 1, 2, 3, 4, 5, 6] },
  { minute_of_day: 1200, days_of_week: [0, 1, 2, 3, 4, 5, 6] },
]);
assert.equal(schedule.length, 7, "the schedule holds seven times");
assert.deepEqual(
  schedule.filter((slot) => slot.daysOfWeek).map((slot) => slot.hour * 60 + slot.minute),
  [690, 810, 960],
  "only the three programme hours are day-scoped, and the four daily times stay daily",
);

const cairoMinute = (iso: string) => {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(iso));
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? "0");
  return (pick("hour") % 24) * 60 + pick("minute");
};

// Tuesday 2026-12-22, 04:00 Cairo: the next free publish must be a daily time, never a Friday one.
const tuesday = new Date("2026-12-22T02:00:00.000Z");
const tuesdayNext = resolveNextVideoPublishAt({
  now: tuesday,
  rows: [],
  targetPlatforms: ["youtube", "facebook_reels"],
  slots: schedule,
  searchDays: 7,
});
assert.ok(tuesdayNext, "a Tuesday always has a next slot");
assert.ok(
  [390, 480, 1080, 1200].includes(cairoMinute(tuesdayNext!)),
  `a Tuesday must not be offered a Friday hour, got ${cairoMinute(tuesdayNext!)}`,
);
assert.equal(
  canReserveVideoPublishAt({
    scheduledAt: "2026-12-22T14:00:00.000Z",
    now: tuesday,
    rows: [],
    targetPlatforms: ["youtube", "facebook_reels"],
    slots: schedule,
  }),
  false,
  "16:00 Cairo on a Tuesday is the Friday programme's hour and must be refused",
);

// Friday 2026-12-18: the same hours are the right ones, and the already-queued 16:00 row is legitimate.
assert.equal(
  canReserveVideoPublishAt({
    scheduledAt: "2026-12-18T14:00:00.000Z",
    now: new Date("2026-12-17T22:00:00.000Z"),
    rows: [],
    targetPlatforms: ["youtube", "facebook_reels"],
    slots: schedule,
  }),
  true,
  "16:00 Cairo on a Friday is a Friday slot and must be reservable",
);
assert.equal(
  canReserveVideoPublishAt({
    scheduledAt: "2026-12-18T09:30:00.000Z",
    now: new Date("2026-12-17T22:00:00.000Z"),
    rows: [],
    targetPlatforms: ["youtube", "facebook_reels"],
    slots: schedule,
  }),
  true,
  "11:30 Cairo on a Friday is reservable",
);

// The loader keeps the day list, and drops it when a slot runs every day, so a plain daily slot reads the
// same as it did before day-scoped rows existed.
assert.equal(videoPublishSlotsFromRows([{ minute_of_day: 480, days_of_week: [0, 1, 2, 3, 4, 5, 6] }])[0].daysOfWeek, undefined);
assert.deepEqual(videoPublishSlotsFromRows([{ minute_of_day: 960, days_of_week: [5] }])[0].daysOfWeek, [5]);
assert.equal(videoPublishSlotsFromRows([{ minute_of_day: 480 }])[0].daysOfWeek, undefined, "a row without days runs every day");
