import assert from "node:assert/strict";
import { generatePlan } from "../../src/lib/plans/generate";

const start = "2026-12-07";

// A daily wird keeps the same amount every day and walks the mushaf in order.
const daily = generatePlan({ kind: "wird", perDay: 1 }, { kind: "days", days: 30 }, start);
assert.equal(daily.length, 30);
assert.equal(daily[0].page, 1);
assert.equal(daily[29].page, 30);
assert.equal(daily[0].unit, "page");
assert.equal(daily[0].date, start);
assert.equal(daily[29].date, "2027-01-05");

// A quarter and a hizb are the page counts the form offers.
const quarter = generatePlan({ kind: "wird", perDay: 5 }, { kind: "days", days: 10 }, start);
assert.equal(quarter.length, 10);
assert.equal(quarter[1].page, 6);
assert.equal(quarter[1].amount, 5);

// Past page 604 the wird starts a new round instead of stopping.
const long = generatePlan({ kind: "wird", perDay: 10 }, { kind: "days", days: 62 }, start);
assert.equal(long.length, 62);
assert.equal(long[60].page, 601);
assert.equal(long[60].amount, 4, "the day that would run past 604 is shortened");
assert.equal(long[61].page, 1);
assert.match(long[61].label, /دورة ٢/);

// Bad amounts are rejected rather than producing an empty schedule.
assert.throws(() => generatePlan({ kind: "wird", perDay: 0 }, { kind: "days", days: 30 }, start));
assert.throws(() => generatePlan({ kind: "wird", perDay: 21 }, { kind: "days", days: 30 }, start));

console.log("plan wird contract: ok");
