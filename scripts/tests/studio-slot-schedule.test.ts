import assert from "node:assert/strict";

import { dueDispatches } from "../../src/features/videos/services/publish-slot-schedule";
import {
  minuteOfLocalTime,
  studioSlotKey,
  studioSlotPlans,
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

console.log("✅ A type's publish times and its own lead become the scheduler's plans, and nothing else changes.");
