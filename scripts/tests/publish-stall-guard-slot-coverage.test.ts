import assert from "node:assert/strict";
import { clockLabel, slotCoverageStates, slotOccurrences, uncoveredSlots } from "../jobs/publish-stall-guard";

/**
 * The second alarm: a slot that passed with nothing planned for it.
 *
 * This is the failure of 2026-12-18, when the Friday 16:00 Cairo slot produced nothing, no row was
 * overdue, and the guard was green. The lateness rule asks "was something due and not published".
 * These assertions are about the other question, "was anything due at all", and they are kept apart
 * from it on purpose: one verdict could not tell the two apart, which is how the slot went missing
 * under a green light.
 *
 * Two rules changed on 2026-12-19, at the operator's instruction:
 *
 * 1. A slot is covered by a PLAN, never by a publish. A film created and published at once fills the
 *    channel and leaves the slot empty, and counting the publish made those indistinguishable - which
 *    is how #1128 closed on a row that published 1m51s after its slot with nothing scheduled for it.
 * 2. Coverage has three states, not two. Publishing nulls the queue row's `scheduled_at` on success,
 *    so the row that worked stops carrying its slot time; the record that survives is
 *    `video_generation_requests.publish_slot_id`. That stamp only exists from 2026-12-14, so a slot
 *    older than it with no row is UNJUDGED rather than uncovered: missing evidence is not a defect.
 */

// The schedule as video_publish_slots holds it: id, minute_of_day in Africa/Cairo, Friday-only for three.
const slots = [
  { id: "slot-0630", hour: 6, minute: 30 },
  { id: "slot-0800", hour: 8, minute: 0 },
  { id: "slot-1800", hour: 18, minute: 0 },
  { id: "slot-2000", hour: 20, minute: 0 },
  { id: "slot-1130", hour: 11, minute: 30, daysOfWeek: [5] },
  { id: "slot-1330", hour: 13, minute: 30, daysOfWeek: [5] },
  { id: "slot-1600", hour: 16, minute: 0, daysOfWeek: [5] },
];

// Friday 18 December 2026, ten minutes after the 16:00 Cairo slot would have published.
const now = Date.parse("2026-12-18T14:10:00Z");
const from = now - 24 * 3_600_000;
const timeZone = "Africa/Cairo";

const occurrences = slotOccurrences(slots, from, now, timeZone);
assert.deepEqual(
  occurrences.map((occurrence) => new Date(occurrence.at).toISOString()),
  [
    "2026-12-17T16:00:00.000Z", // Thu 18:00 Cairo
    "2026-12-17T18:00:00.000Z", // Thu 20:00 Cairo
    "2026-12-18T04:30:00.000Z", // Fri 06:30 Cairo
    "2026-12-18T06:00:00.000Z", // Fri 08:00 Cairo
    "2026-12-18T09:30:00.000Z", // Fri 11:30 Cairo
    "2026-12-18T11:30:00.000Z", // Fri 13:30 Cairo
    "2026-12-18T14:00:00.000Z", // Fri 16:00 Cairo
  ],
  "the window holds every slot that passed, and the Friday-only ones only on the Friday",
);
assert.equal(
  occurrences.some((occurrence) => occurrence.at === Date.parse("2026-12-17T11:30:00Z")),
  false,
  "a Friday-only slot does not occur on a Thursday",
);
assert.equal(occurrences[0].slotId, "slot-1800", "each occurrence carries the slot id the stamp is matched on");

// Three rows were scheduled for three slots, and the 16:00 slot had none.
const rows = [
  { id: "planned-0800", scheduled_at: "2026-12-18T06:00:00Z", status: "published" },
  { id: "planned-1130", scheduled_at: "2026-12-18T09:30:00Z", status: "published" },
  { id: "planned-1330", scheduled_at: "2026-12-18T11:30:00Z", status: "published" },
];
const uncovered = uncoveredSlots({ slots, rows, fromMs: from, toMs: now, timeZone });
assert.deepEqual(
  uncovered.map((slot) => slot.at),
  [
    "2026-12-17T16:00:00.000Z",
    "2026-12-17T18:00:00.000Z",
    "2026-12-18T04:30:00.000Z",
    "2026-12-18T14:00:00.000Z",
  ],
  "the slots with no plan are the empty ones, and a row scheduled for a slot still covers it",
);

const latest = occurrences[occurrences.length - 1];
assert.equal(new Date(latest.at).toISOString(), "2026-12-18T14:00:00.000Z");
assert.equal(
  uncovered.some((slot) => slot.at === new Date(latest.at).toISOString()),
  true,
  "the most recent slot is the uncovered one, so the alarm fires",
);

// THE STAMP: the record that survives publishing. A slot with no queue row at all is covered when a
// generation request carries its id for that slot's Cairo day.
const stamped = slotCoverageStates({
  slots,
  rows: [],
  requests: [
    { publish_slot_id: "slot-0800", created_at: "2026-12-18T04:05:00Z", status: "completed" }, // Fri 08:00 Cairo, made ahead
    { publish_slot_id: "slot-1600", created_at: "2026-12-18T13:10:00Z", status: "completed" }, // Fri 16:00 Cairo, made ahead
  ],
  fromMs: from,
  toMs: now,
  timeZone,
});
const stateOf = (states: ReturnType<typeof slotCoverageStates>, at: string) => states.find((slot) => slot.at === at);
assert.equal(stateOf(stamped, "2026-12-18T06:00:00.000Z")?.state, "covered", "a stamped request covers the 08:00 Cairo slot");
assert.equal(stateOf(stamped, "2026-12-18T14:00:00.000Z")?.state, "covered", "and the 16:00 Cairo slot");
assert.equal(stateOf(stamped, "2026-12-18T04:30:00.000Z")?.state, "uncovered", "a slot with no stamp and no row is uncovered");

// A stamp for another slot, or for another day, covers nothing.
const wrongStamp = slotCoverageStates({
  slots,
  rows: [],
  requests: [
    { publish_slot_id: "slot-0630", created_at: "2026-12-18T06:10:00Z", status: "completed" }, // stamped 06:30, made at 08:10 Cairo
    { publish_slot_id: "slot-0800", created_at: "2026-12-19T04:05:00Z", status: "completed" }, // right slot, next day
  ],
  fromMs: from,
  toMs: now,
  timeZone,
});
assert.equal(
  stateOf(wrongStamp, "2026-12-18T06:00:00.000Z")?.state,
  "uncovered",
  "a request stamped with a different slot id does not cover this one",
);
assert.equal(
  stateOf(wrongStamp, "2026-12-18T04:30:00.000Z")?.state,
  "uncovered",
  "a request created on the wrong day does not cover the slot either",
);

// UNJUDGED, the third state. Before the stamp existed, a slot with no queue row cannot be called
// empty: the evidence is missing, not the plan.
const beforeTheStamp = slotCoverageStates({
  slots,
  rows: [],
  requests: [],
  fromMs: Date.parse("2026-12-11T00:00:00Z"),
  toMs: Date.parse("2026-12-11T20:00:00Z"),
  timeZone,
  stampFloorMs: Date.parse("2026-12-14T00:00:00Z"),
});
assert.ok(beforeTheStamp.length > 0, "the window has slots");
assert.equal(
  beforeTheStamp.every((slot) => slot.state === "unjudged"),
  true,
  "every slot before the stamp floor is unjudged, not uncovered",
);
assert.equal(
  uncoveredSlots({
    slots,
    rows: [],
    requests: [],
    fromMs: Date.parse("2026-12-11T00:00:00Z"),
    toMs: Date.parse("2026-12-11T20:00:00Z"),
    timeZone,
    stampFloorMs: Date.parse("2026-12-14T00:00:00Z"),
  }).length,
  0,
  "and an unjudged slot never appears on the issue as an empty one",
);
assert.match(
  String(beforeTheStamp[0].unjudgedReason),
  /before the slot stamp existed/,
  "the state carries its reason, so the line on the issue explains itself",
);

// A publish is still not coverage. The 18 December rows that published with no scheduled time are
// exactly the case this rule exists for: the channel got the films, the slots never had a plan.
const publishedWithoutPlan = uncoveredSlots({
  slots,
  rows: [
    { id: "maun", scheduled_at: null, published_at: "2026-12-18T06:16:26Z", status: "published" },
    { id: "jumuah-1", scheduled_at: null, published_at: "2026-12-18T09:31:49Z", status: "published" },
  ],
  fromMs: from,
  toMs: now,
  timeZone,
});
const slot0800 = publishedWithoutPlan.find((slot) => slot.at === "2026-12-18T06:00:00.000Z");
assert.ok(slot0800, "a publish with no plan leaves the slot empty");
assert.deepEqual(
  slot0800?.latePublishes,
  ["2026-12-18T06:16:26.000Z"],
  "and the publish is recorded as a late publish, so the issue can say an outcome landed with no plan",
);

// The #1128 case, exactly: a row created at the slot it missed and published a minute and a half later.
// Its scheduled_at falls AFTER the slot, so it was not planned for the slot, and the slot stays empty.
const createdAtTheSlot = uncoveredSlots({
  slots,
  rows: [{ id: "b716de90", scheduled_at: "2026-12-18T04:31:51Z", published_at: "2026-12-18T04:31:51Z", status: "published" }],
  fromMs: from,
  toMs: now,
  timeZone,
});
assert.equal(
  createdAtTheSlot.some((slot) => slot.at === "2026-12-18T04:30:00.000Z"),
  true,
  "a row scheduled after the slot does not cover it, however promptly it published",
);
assert.deepEqual(
  createdAtTheSlot.find((slot) => slot.at === "2026-12-18T04:30:00.000Z")?.latePublishes,
  ["2026-12-18T04:31:51.000Z"],
  "and the publish is named as an outcome with no plan",
);

// A row scheduled BEFORE the slot is a plan for it, and the band is bounded.
const scheduledEarly = uncoveredSlots({
  slots,
  rows: [{ id: "early", scheduled_at: "2026-12-18T13:56:00Z", status: "queued" }],
  fromMs: from,
  toMs: now,
  timeZone,
});
assert.equal(
  scheduledEarly.some((slot) => slot.at === "2026-12-18T14:00:00.000Z"),
  false,
  "a row scheduled four minutes before the slot covers it",
);

// A publish outside the cover window is not that slot's outcome at all, so it is not even recorded.
const farTooLate = uncoveredSlots({
  slots,
  rows: [{ id: "late", scheduled_at: null, published_at: "2026-12-18T15:45:00Z", status: "published" }],
  fromMs: from,
  toMs: now,
  timeZone,
});
assert.deepEqual(
  farTooLate.find((slot) => slot.at === "2026-12-18T14:00:00.000Z")?.latePublishes,
  [],
  "a publish past the cover window is not attributed to the slot",
);

// Fill the slot with a row and the same window goes quiet: the only thing that closes the issue.
const filled = uncoveredSlots({
  slots,
  rows: [...rows, { id: "queued-1600", scheduled_at: "2026-12-18T14:00:00Z", status: "queued" }],
  fromMs: from,
  toMs: now,
  timeZone,
});
assert.equal(
  filled.some((slot) => slot.at === "2026-12-18T14:00:00.000Z"),
  false,
  "a row scheduled for the slot covers it, whatever its status",
);

// And a row for a different time covers nothing.
const elsewhere = uncoveredSlots({
  slots,
  rows: [{ id: "queued-tomorrow", scheduled_at: "2026-12-19T14:00:00Z", status: "queued" }],
  fromMs: from,
  toMs: now,
  timeZone,
});
assert.equal(elsewhere.some((slot) => slot.at === "2026-12-18T14:00:00.000Z"), true, "another day's row covers nothing");

// The title reads like a clock, because the issue is read by a person at 18:00 Cairo.
assert.equal(clockLabel(960), "16:00");
assert.equal(clockLabel(690), "11:30");
assert.equal(clockLabel(0), "00:00");

console.log("publish stall guard slot coverage: covered, uncovered, or unjudged - a publish covers none of them");
