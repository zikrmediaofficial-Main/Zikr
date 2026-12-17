import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canReserveVideoPublishAt,
  resolveNextVideoPublishAt,
  type VideoPublishSlot,
} from "../../src/features/social/services/video-publishing-schedule";
import { videoPublishSlotsFromRows } from "../../src/features/social/services/video-publish-slots";

// Every hour the worker's programme lists must be an hour the schedule holds.
//
// This is the invariant that was missing on 2026-12-18, when a Friday row was queued for 16:00 Cairo: a
// real programme hour, and not one of the schedule's four, so the control centre could never have shown
// that publish. The worker now refuses a time the table does not hold, but a refusal alone would quietly
// move the Friday programme onto the daily hours, so the table has to carry the programme's hours too.
//
// The two programme lists live in the worker and the minutes live in migrations, so the check reads both
// and compares them. A new hour added to either side fails here before it can fail on the channel.

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
const seed = readFileSync("supabase/migrations/20261216193000_seed_video_publish_slots.sql", "utf8");
const friday = readFileSync("supabase/migrations/20261217200000_friday_programme_publish_slots.sql", "utf8");

function minutesFromSource(source: string, name: string): number[] {
  const match = new RegExp(`const ${name} = (\\[\\[.*?\\]\\]) as const;`).exec(source);
  assert.ok(match, `${name} must stay a literal list, or this check cannot read it`);
  const pairs = [...match![1].matchAll(/\[(\d+),\s*(\d+)\]/g)].map((pair) => Number(pair[1]) * 60 + Number(pair[2]));
  assert.equal(pairs.length, 4, `${name} should hold four hours`);
  return pairs;
}

const dailyProgramme = minutesFromSource(worker, "PROGRAM_PUBLISH_SLOTS");
const fridayProgramme = minutesFromSource(worker, "FRIDAY_PROGRAM_PUBLISH_SLOTS");
assert.deepEqual(dailyProgramme, [480, 390, 1200, 1080], "the daily programme is 08:00, 06:30, 20:00, 18:00 in batch order");
assert.deepEqual(fridayProgramme, [480, 690, 810, 960], "the Friday programme is 08:00, 11:30, 13:30, 16:00 in batch order");

const seededMinutes = [...seed.matchAll(/\((\d{2,4})::smallint/g)].map((match) => Number(match[1]));
const fridayMinutes = [...friday.matchAll(/\((\d{2,4})::smallint/g)].map((match) => Number(match[1]));
assert.deepEqual(seededMinutes, [390, 480, 1080, 1200], "the seed still holds the four daily hours");
assert.deepEqual(fridayMinutes, [690, 810, 960], "the Friday migration adds 11:30, 13:30 and 16:00");
assert.deepEqual(
  [...new Set([...seededMinutes, ...fridayMinutes])].sort((left, right) => left - right),
  [390, 480, 690, 810, 960, 1080, 1200],
  "the table holds every hour either programme can name, and no hour twice",
);

for (const minute of dailyProgramme) {
  assert.ok(seededMinutes.includes(minute), `the daily programme hour ${minute} must be a seeded daily slot`);
}
for (const minute of fridayProgramme) {
  assert.ok(
    seededMinutes.includes(minute) || fridayMinutes.includes(minute),
    `the Friday programme hour ${minute} must exist in the schedule, or the row is refused and the programme silently moves`,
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
