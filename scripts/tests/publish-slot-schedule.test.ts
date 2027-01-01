import assert from "node:assert/strict";
import { dueDispatches, reconcileDispatch, slotDispatchKey, type PublishSlotPlan } from "../../src/features/videos/services/publish-slot-schedule";

// What the scheduler does on one tick. These cases pin the window edges, the weekday filter, the
// once-per-date rule, and the wrap past midnight that the evening-before run depends on.

const everyDay = [0, 1, 2, 3, 4, 5, 6];
const slot = (over: Partial<PublishSlotPlan> = {}): PublishSlotPlan => ({
  slotId: "slot-1",
  minuteOfDay: 7 * 60, // 07:00
  daysOfWeek: everyDay,
  enabled: true,
  ...over,
});

// 07:00 slot with a 27 minute lead starts at 06:33. A tick at 06:33 is due, and so is one that arrives
// late, because a late start still finishes before 07:00.
const base = { slots: [slot()], leadMinutes: 27, windowMinutes: 1, dispatched: new Set<string>() };
const at = (minuteOfDay: number, weekday = 1) => ({ date: "2026-12-14", weekday, minuteOfDay });

assert.deepEqual(dueDispatches({ ...base, localNow: at(6 * 60 + 33) }).map((d) => d.slotId), ["slot-1"]);
assert.equal(dueDispatches({ ...base, localNow: at(6 * 60 + 34) }).length, 1, "a late tick still dispatches");
assert.equal(dueDispatches({ ...base, localNow: at(6 * 60 + 59) }).length, 1, "still before the publish moment");
assert.deepEqual(dueDispatches({ ...base, localNow: at(7 * 60) }), [], "the publish moment has arrived; a run now is too late to matter");
assert.equal(dueDispatches({ ...base, localNow: at(6 * 60 + 33) })[0].startMinuteOfDay, 6 * 60 + 33);

// A slot created for later today whose start has already gone dispatches immediately, which is the case
// that would otherwise look like a quiet day.
assert.equal(dueDispatches({ ...base, localNow: at(6 * 60 + 50) }).length, 1);

// Disabled slots and slots that do not run on this weekday are skipped.
assert.equal(dueDispatches({ ...base, slots: [slot({ enabled: false })], localNow: at(6 * 60 + 33) }).length, 0);
assert.equal(dueDispatches({ ...base, slots: [slot({ daysOfWeek: [5] })], localNow: at(6 * 60 + 33, 1) }).length, 0);
assert.equal(dueDispatches({ ...base, slots: [slot({ daysOfWeek: [1] })], localNow: at(6 * 60 + 33, 1) }).length, 1);

// A slot already dispatched for its date is skipped even though the window is still open.
const key = slotDispatchKey("slot-1", "2026-12-14");
assert.equal(dueDispatches({ ...base, windowMinutes: 10, localNow: at(6 * 60 + 34), dispatched: new Set([key]) }).length, 0);

// The evening-before case: a 00:30 slot with an hour lead starts at 23:30 the previous day, and the
// dispatch key stays on the slot's own publish date.
const overnight = dueDispatches({
  slots: [slot({ minuteOfDay: 30 })],
  leadMinutes: 60,
  windowMinutes: 10,
  localNow: at(23 * 60 + 32, 1),
  dispatched: new Set(),
});
assert.equal(overnight.length, 1);
assert.equal(overnight[0].startsPreviousDay, true);
assert.equal(overnight[0].slotDate, "2026-12-15", "the publish date is the day after an overnight start");
assert.equal(
  dueDispatches({
    slots: [slot({ minuteOfDay: 30 })],
    leadMinutes: 60,
    windowMinutes: 10,
    localNow: at(23 * 60 + 32, 1),
    dispatched: new Set([slotDispatchKey("slot-1", "2026-12-15")]),
  }).length,
  0,
  "an overnight slot already dispatched for its publish date is skipped",
);

// A lead of zero means the run starts at the slot time, which is the edge case the derived lead never
// produces but the arithmetic must still handle.
assert.equal(dueDispatches({ ...base, leadMinutes: 0, windowMinutes: 10, localNow: at(7 * 60 + 2) }).length, 1);

console.log("publish slot schedule: window, weekday, dedupe and wrap-around passed.");

// Reconciliation, added after the retry rule was corrected: a failed dispatch call is not proof that no
// run started, so the outcome is checked before anything is retried.
assert.deepEqual(reconcileDispatch({ hasDispatchRow: true, existingRows: 0 }), {
  dispatch: false,
  reason: "dispatch row already recorded",
});
assert.equal(reconcileDispatch({ hasDispatchRow: false, existingRows: 2 }).dispatch, false, "rows exist, so a run already happened");
assert.match(reconcileDispatch({ hasDispatchRow: false, existingRows: 2 }).reason, /reconciled/);
assert.equal(reconcileDispatch({ hasDispatchRow: false, existingRows: 0 }).dispatch, true, "nothing there, so the dispatch is safe");
assert.equal(
  reconcileDispatch({ hasDispatchRow: false, existingRows: 1, existingStatuses: ["cancelled"] }).dispatch,
  true,
  "a cancelled request did not produce the slot, so it must not be mistaken for coverage",
);
assert.equal(
  reconcileDispatch({ hasDispatchRow: false, existingRows: 1, existingStatuses: ["completed"] }).dispatch,
  false,
  "a completed request covers the slot and must not trigger a second run",
);
