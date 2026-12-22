import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { dueDispatches } from "../../src/features/videos/services/publish-slot-schedule";
import {
  countRequestsByType,
  dayModes,
  minuteOfLocalTime,
  resolveProgrammeSlotTime,
  studioSlotKey,
  studioSlotPlans,
  swappedDayTypes,
  typedMinutesForWeekday,
} from "../../src/features/videos/services/studio-slot-schedule";

// The time column stores a clock, and a clock that cannot be read must not become midnight.
assert.equal(minuteOfLocalTime("08:00"), 480);
assert.equal(minuteOfLocalTime("8:05"), 485);
assert.equal(minuteOfLocalTime("20:30:00"), 1230);
assert.equal(minuteOfLocalTime("24:00"), null, "an hour past the day is not a time");
assert.equal(minuteOfLocalTime("08:60"), null, "a minute past the hour is not a time");
assert.equal(minuteOfLocalTime(""), null);
assert.equal(minuteOfLocalTime(null), null);

// A typed slot's id is stable and readable, and it is what the dispatch row keys on.
assert.equal(studioSlotKey("hadith", 3, "18:00:00"), "studio:hadith:3:18:00");

const plans = studioSlotPlans({
  slots: [
    { type_slug: "hadith", weekday: 3, time_local: "18:00", active: true },
    { type_slug: "dua", weekday: 3, time_local: "06:30", active: true },
    { type_slug: "dhikr", weekday: 3, time_local: "09:00", active: false },
    { type_slug: "stories", weekday: 3, time_local: "not a time", active: true },
  ],
  leads: [
    { type_slug: "hadith", generation_lead_minutes: 90, active: true },
    { type_slug: "dua", generation_lead_minutes: null, active: true },
  ],
});

assert.equal(plans.length, 2, "a switched-off type and an unreadable time contribute no plan");
const hadith = plans.find((plan) => plan.slotId.startsWith("studio:hadith"));
const dua = plans.find((plan) => plan.slotId.startsWith("studio:dua"));
assert.ok(hadith && dua, "both active typed slots must produce a plan");
assert.equal(hadith.minuteOfDay, 18 * 60);
assert.deepEqual(hadith.daysOfWeek, [3]);
assert.equal(hadith.leadMinutes, 90, "the type's own lead is carried on its plan");
assert.equal(dua.leadMinutes, undefined, "a type that sets no lead carries none, so the derived one applies");

// One tick, two typed slots publishing at different times with different leads. The hadith slot starts
// 90 minutes before 18:00, so at 16:30 it is due; the dua slot has no lead of its own and uses the
// scheduler's derived one, which is far too short to have started it yet.
const localNow = { date: "2026-12-23", weekday: 3, minuteOfDay: 16 * 60 + 30 };
const due = dueDispatches({ slots: plans, leadMinutes: 20, localNow, windowMinutes: 10, dispatched: new Set() });
assert.deepEqual(due.map((item) => item.slotId), ["studio:hadith:3:18:00"]);
assert.equal(due[0].startMinuteOfDay, 18 * 60 - 90);
assert.equal(due[0].slotDate, "2026-12-23", "a lead that does not cross midnight keys to the publish date");

// The same tick with a type that sets a lead crossing midnight: 00:30 published, 120 minutes of lead,
// so the run starts at 22:30 the day before and the dispatch is keyed to the publish date.
const overnight = studioSlotPlans({
  slots: [{ type_slug: "promo", weekday: 3, time_local: "00:30", active: true }],
  leads: [{ type_slug: "promo", generation_lead_minutes: 120, active: true }],
});
const overnightDue = dueDispatches({
  slots: overnight,
  leadMinutes: 20,
  localNow: { date: "2026-12-22", weekday: 3, minuteOfDay: 22 * 60 + 30 },
  windowMinutes: 10,
  dispatched: new Set(),
});
assert.equal(overnightDue.length, 1);
assert.equal(overnightDue[0].startsPreviousDay, true);
assert.equal(overnightDue[0].slotDate, "2026-12-23", "an overnight slot is keyed to the day it publishes");

// No typed slots at all is the state that must leave today's schedule exactly as it is.
assert.deepEqual(studioSlotPlans({ slots: [], leads: [] }), []);


// A day is four films: the batch is capped by the number of publish moments both schedules can express.
const MODES = [0, 1, 2, 3, 4, 5];
const PROGRAMME_MINUTES = [8 * 60, 6 * 60 + 30, 20 * 60, 18 * 60];
const typed = typedMinutesForWeekday(
  [
    { type_slug: "hadith", weekday: 3, time_local: "12:00", active: true },
    { type_slug: "hadith", weekday: 3, time_local: "21:00", active: true },
    { type_slug: "story", weekday: 5, time_local: "17:00", active: true },
  ],
  3,
);
assert.deepEqual(typed.get("hadith"), [12 * 60, 21 * 60]);
assert.deepEqual(typed.get("story"), [], "a type with times on another weekday is present with none today");

// The four films of a normal day, and what one type with a time does to them: it moves, nothing else.
const day = dayModes({ modes: MODES, slotsInDay: 4, dayTypes: null });
assert.deepEqual(day, [0, 1, 2, 3]);
const taken = new Map<string, number>();
const dayMinutes = day.map((mode, index) => {
  const resolved = resolveProgrammeSlotTime({ index, mode, programmeMinutes: PROGRAMME_MINUTES, typedMinutesByType: typed, takenByType: taken });
  taken.set(resolved.typeSlug ?? "", (taken.get(resolved.typeSlug ?? "") ?? 0) + 1);
  return resolved;
});
assert.deepEqual(dayMinutes.map((slot) => slot.minuteOfDay), [8 * 60, 12 * 60, 20 * 60, 18 * 60],
  "only hadith moves to its own time; the other three keep the programme's minutes");
assert.deepEqual(dayMinutes.map((slot) => slot.source), ["programme", "type", "programme", "programme"]);
assert.equal(dayMinutes[1].fellBack, false);

// A type with times that do not reach today keeps the programme time and says it fell back.
const storySlot = resolveProgrammeSlotTime({ index: 4, mode: 4, programmeMinutes: PROGRAMME_MINUTES, typedMinutesByType: typed });
assert.equal(storySlot.source, "programme");
assert.equal(storySlot.fellBack, true, "a type with times and none today is a visible fallback");
assert.equal(storySlot.minuteOfDay, PROGRAMME_MINUTES[0], "past the schedule's length the first minute is used, as before");

// A type with no times at all is not a fallback - that is simply today's behaviour.
const duaSlot = resolveProgrammeSlotTime({ index: 2, mode: 2, programmeMinutes: PROGRAMME_MINUTES, typedMinutesByType: typed });
assert.equal(duaSlot.source, "programme");
assert.equal(duaSlot.fellBack, false);

// Two films of one type take its two times in order; a third falls back rather than repeating one.
const twice = [
  resolveProgrammeSlotTime({ index: 1, mode: 1, programmeMinutes: PROGRAMME_MINUTES, typedMinutesByType: typed, takenByType: new Map([["hadith", 0]]) }),
  resolveProgrammeSlotTime({ index: 1, mode: 1, programmeMinutes: PROGRAMME_MINUTES, typedMinutesByType: typed, takenByType: new Map([["hadith", 1]]) }),
  resolveProgrammeSlotTime({ index: 1, mode: 1, programmeMinutes: PROGRAMME_MINUTES, typedMinutesByType: typed, takenByType: new Map([["hadith", 2]]) }),
];
assert.deepEqual(twice.map((slot) => slot.minuteOfDay), [12 * 60, 21 * 60, PROGRAMME_MINUTES[1]]);
assert.equal(twice[2].fellBack, true);

// A swap is one out, one in, and the count never changes.
assert.deepEqual(
  swappedDayTypes({ modes: MODES, slotsInDay: 4, dayTypes: null, outSlug: "dua", inSlug: "story" }),
  ["quran", "hadith", "story", "adhkar"],
);
assert.equal(swappedDayTypes({ modes: MODES, slotsInDay: 4, dayTypes: null, outSlug: "story", inSlug: "promo" }), null,
  "a type that is not in the day cannot give way");
assert.equal(swappedDayTypes({ modes: MODES, slotsInDay: 4, dayTypes: null, outSlug: "dua", inSlug: "quran" }), null,
  "a type already in the day cannot come in twice");
assert.equal(swappedDayTypes({ modes: MODES, slotsInDay: 4, dayTypes: null, outSlug: "dua", inSlug: "kids" }), null,
  "a slug no mode makes cannot come in");

// A stored day list is honoured, and a broken one leaves the day on its default rather than emptying it.
assert.deepEqual(dayModes({ modes: MODES, slotsInDay: 4, dayTypes: ["quran", "story", "dua", "adhkar"] }), [0, 4, 2, 3]);
assert.deepEqual(dayModes({ modes: MODES, slotsInDay: 4, dayTypes: ["quran", "nonsense"] }), [0, 1, 2, 3]);
assert.deepEqual(dayModes({ modes: MODES, slotsInDay: 4, dayTypes: ["quran", "story", "dua", "ghost"] }), [0, 1, 2, 3],
  "a slug nobody recognises leaves the day as it was");


// The readers exist. A setting the pipeline does not read is the defect this whole page is about, so the
// wiring is asserted against the source the pipeline runs rather than against a claim in a comment.
const workerSource = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.match(workerSource, /studio_programme_days\?day=eq\./, "the worker must read the day's own types");
assert.match(workerSource, /studio_publish_slots\?select=type_slug,weekday,time_local,active&active=eq\.true/,
  "the worker must read the type publish times");
assert.match(workerSource, /resolveProgrammeSlotTime\(/, "the worker must use a type's time through the shared decision");
assert.match(workerSource, /fellBack/, "a type whose times do not reach a film must be reported, not silent");
const schedulerSource = readFileSync("scripts/jobs/publish-slot-scheduler.ts", "utf8");
assert.match(schedulerSource, /typedMinutesForWeekday\(/, "the scheduler must read the type publish times");
assert.match(schedulerSource, /studio_type_settings\?select=type_slug,generation_lead_minutes,active/,
  "the scheduler must read the per-type lead");
assert.match(schedulerSource, /leadMinutes: effectiveLead/, "the per-type lead must reach the plan it judges");

// A type's own daily target is counted from rows the worker already reads, and a failed row is not a film.
const counted = countRequestsByType([
  { category: "quran", status: "completed" },
  { category: "quran", status: "failed" },
  { category: "hadith", status: "queued" },
  { category: null, status: "completed" },
  { category: "dua", status: "cancelled" },
]);
assert.equal(counted.get("quran"), 1, "a failed request does not spend the type's day");
assert.equal(counted.get("hadith"), 1);
assert.equal(counted.get("dua"), undefined, "a cancelled request is not a film either");
assert.equal(counted.size, 2);
assert.match(workerSource, /studio_type_settings\?select=type_slug,daily_target,active/, "the worker must read the per-type target");
assert.match(workerSource, /perTypeToday/, "the worker must count today's films per type");

console.log("✅ A type's publish times and its own lead become the scheduler's plans, and nothing else changes.");
