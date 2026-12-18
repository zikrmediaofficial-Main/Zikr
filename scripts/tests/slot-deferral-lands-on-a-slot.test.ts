import assert from "node:assert/strict";
import { nextPublishSlotAfter } from "../../src/features/social/services/video-publishing-schedule";
import { MAX_SAME_REASON_DEFERRALS, planSlotDeferral } from "../../src/features/social/services/slot-deferral";

// What happens to a row the preflight declines. These cases pin the defect measured on
// 2026-12-17: a declined row was moved six hours forward from the moment of the decline, so it
// published at 09:01, 09:16, 09:31 and 22:47 Cairo, none of which is a slot, while the slots it
// had been reserved for went by with a green run in the log.
//
// 17 Dec 2026 is a Thursday, and Cairo is UTC+02:00 in December, so 06:30 Cairo is 04:30Z.

const CAIRO_SLOTS = [
  { hour: 6, minute: 30 },
  { hour: 8, minute: 0 },
  { hour: 18, minute: 0 },
  { hour: 20, minute: 0 },
];
const SLOT_MINUTES = new Set([390, 480, 1080, 1200]);

function scheduledAtOf(plan: ReturnType<typeof planSlotDeferral>): string {
  assert.equal(plan.action, "reschedule", "expected the deferral to name a slot");
  return plan.action === "reschedule" ? plan.scheduledAt : "";
}

function cairoMinuteOfDay(iso: string): number {
  const instant = new Date(iso);
  const cairo = new Date(instant.getTime() + 2 * 60 * 60 * 1000);
  return cairo.getUTCHours() * 60 + cairo.getUTCMinutes();
}

// The regression, in one line: a decline at 08:10 Cairo on a Thursday used to schedule the row for
// 14:10 Cairo, an hour no slot contains. It must go to 18:00 Cairo instead.
const regression = planSlotDeferral({
  now: new Date("2026-12-17T06:10:00Z"),
  slots: CAIRO_SLOTS,
  kind: "render_unchanged",
  deferrals: [],
});
assert.equal(scheduledAtOf(regression), "2026-12-17T16:00:00.000Z", "a decline at 08:10 Cairo belongs to the 18:00 slot");
assert.notEqual(scheduledAtOf(regression), "2026-12-17T12:10:00.000Z", "the six-hour slide is the defect, not the fix");
assert.equal(cairoMinuteOfDay(scheduledAtOf(regression)), 1080);

// Before the first slot of the day the row takes that slot rather than tomorrow's.
assert.equal(
  scheduledAtOf(planSlotDeferral({ now: new Date("2026-12-17T03:00:00Z"), slots: CAIRO_SLOTS, kind: "audio_needs_refetch", deferrals: [] })),
  "2026-12-17T04:30:00.000Z",
);

// After the last slot the row takes the first slot of the next Cairo day.
assert.equal(
  scheduledAtOf(planSlotDeferral({ now: new Date("2026-12-17T19:00:00Z"), slots: CAIRO_SLOTS, kind: "audio_needs_refetch", deferrals: [] })),
  "2026-12-18T04:30:00.000Z",
);

// The weekday travels with the slot: a Friday-only hour is never offered on a Thursday.
assert.equal(
  scheduledAtOf(planSlotDeferral({
    now: new Date("2026-12-17T12:00:00Z"),
    slots: [{ hour: 6, minute: 30, daysOfWeek: [5] }],
    kind: "render_unchanged",
    deferrals: [],
  })),
  "2026-12-18T04:30:00.000Z",
);

// Every answer is a time the schedule holds. This is the property the old rule could not have:
// walk a whole Cairo day in quarter hours and no deferral may leave the grid.
for (let quarter = 0; quarter < 96; quarter += 1) {
  const now = new Date(Date.parse("2026-12-17T00:00:00Z") + quarter * 15 * 60 * 1000);
  const plan = planSlotDeferral({ now, slots: CAIRO_SLOTS, kind: "render_unchanged", deferrals: [] });
  assert.ok(SLOT_MINUTES.has(cairoMinuteOfDay(scheduledAtOf(plan))), "deferral left the slot grid at " + now.toISOString());
}

// The same reason declining the same row stops being a schedule and becomes a person's job.
const twice = [{ kind: "audio_needs_refetch" }, { kind: "audio_needs_refetch" }];
const third = planSlotDeferral({ now: new Date("2026-12-17T06:10:00Z"), slots: CAIRO_SLOTS, kind: "audio_needs_refetch", deferrals: twice });
assert.equal(MAX_SAME_REASON_DEFERRALS, 3);
assert.equal(third.action, "escalate");
assert.equal(third.count, 3);

// A different reason is a different question, so it does not spend the same allowance.
const mixed = planSlotDeferral({
  now: new Date("2026-12-17T06:10:00Z"),
  slots: CAIRO_SLOTS,
  kind: "render_unchanged",
  deferrals: [{ kind: "audio_needs_refetch" }, { kind: "render_unchanged" }],
});
assert.equal(mixed.action, "reschedule", "two declines of two different reasons are not three of one");

// A schedule that cannot be read is a hold: the row keeps the time it already has, so the stall
// guard counts it as due. Naming an invented time would hide the outage, and counting the hold as
// a decline would spend the row's allowance on a fault that is not the row's.
const hold = planSlotDeferral({ now: new Date("2026-12-17T06:10:00Z"), slots: [], kind: "render_unchanged", deferrals: [{ kind: "render_unchanged" }] });
assert.equal(hold.action, "hold");
assert.equal(hold.count, 1, "a hold does not count as a decline");

// And the helper itself refuses to invent anything.
assert.equal(nextPublishSlotAfter({ now: new Date("2026-12-17T06:10:00Z"), slots: [] }), null);
assert.equal(nextPublishSlotAfter({ now: new Date("2026-12-17T06:10:00Z"), slots: CAIRO_SLOTS, searchDays: 0 }), "2026-12-17T16:00:00.000Z");

console.log("slot deferral: all assertions passed");
