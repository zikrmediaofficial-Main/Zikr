import assert from "node:assert/strict";
import {
  CARRY_LIMIT_OPTIONS,
  DEFAULT_CARRY_LIMIT,
  carryLimitOf,
  closedPlanOf,
  planBacklog,
  planShouldClose,
} from "../../src/lib/plans/carry";

const day = (index: number, date: string, amount = 5) => ({ index, date, amount });

// Only days already due and still not done count as backlog.
const days = [day(1, "2026-12-05"), day(2, "2026-12-06"), day(3, "2026-12-07"), day(4, "2026-12-08")];
assert.deepEqual(planBacklog(days, [1], "2026-12-07"), { days: 1, amount: 5 });
assert.deepEqual(planBacklog(days, [], "2026-12-07"), { days: 2, amount: 10 });
assert.deepEqual(planBacklog(days, [1, 2], "2026-12-07"), { days: 0, amount: 0 });

// A day due today is not late yet, however long today lasts.
assert.deepEqual(planBacklog([day(1, "2026-12-07")], [], "2026-12-07"), { days: 0, amount: 0 });

// The plan closes past the limit, never at it.
assert.equal(planShouldClose({ days: 7, amount: 35 }, 7), false);
assert.equal(planShouldClose({ days: 8, amount: 40 }, 7), true);

// The limit is the user's, with a default when they never set one.
assert.equal(carryLimitOf({ kind: "days", days: 30 }), DEFAULT_CARRY_LIMIT);
assert.equal(carryLimitOf({ kind: "days", days: 30, carryLimit: 3 }), 3);
assert.equal(carryLimitOf({ carryLimit: 0 }), DEFAULT_CARRY_LIMIT, "zero would close the plan on the first missed day");
assert.equal(carryLimitOf({ carryLimit: 5.5 }), DEFAULT_CARRY_LIMIT);
assert.equal(carryLimitOf({ carryLimit: "5" }), DEFAULT_CARRY_LIMIT);
assert.equal(carryLimitOf(null), DEFAULT_CARRY_LIMIT);
for (const option of CARRY_LIMIT_OPTIONS) assert.equal(carryLimitOf({ carryLimit: option }), option);

// A closed plan is only read back when it closed for this reason.
assert.equal(closedPlanOf({ title: "ورد", pace: { reminderHour: 5 } }), null);
assert.equal(closedPlanOf(null), null);
assert.deepEqual(
  closedPlanOf({
    title: "ورد يومي · ٥ صفحة · في ٣٠ يوم",
    pace: {
      closedReason: "carry-limit",
      closedBacklogDays: 9,
      closedLimit: 7,
      closedDoneDays: 4,
      closedTotalDays: 30,
    },
  }),
  { title: "ورد يومي · ٥ صفحة · في ٣٠ يوم", doneDays: 4, totalDays: 30, backlogDays: 9, limit: 7 },
);

console.log("plan carry contract: ok");
