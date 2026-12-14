import assert from "node:assert/strict";
import { generatePlan, nextDay } from "../../src/lib/plans/generate.ts";

const khatm30 = generatePlan({ kind: "khatm" }, { kind: "days", days: 30 }, "2026-12-05");
assert.equal(khatm30.length, 30);
assert.equal(khatm30.reduce((s, d) => s + d.amount, 0), 604);

const khatm90 = generatePlan({ kind: "khatm" }, { kind: "days", days: 90 }, "2026-12-05");
assert.equal(khatm90.length, 90);
assert.equal(khatm90[0].amount, 7);

const juz = generatePlan({ kind: "juz", juz: 3 }, { kind: "pages_per_day", pages: 4 }, "2026-12-05");
assert.equal(juz.length, 5);
assert.equal(juz.reduce((s, d) => s + d.amount, 0), 20);
assert.match(juz[0].label, /الجزء 3/);

const surah = generatePlan({ kind: "surah", surah: 2, ayahs: 286 }, { kind: "ayahs_per_day", ayahs: 5 }, "2026-12-05");
assert.equal(surah.length, 58);

const range = generatePlan({ kind: "range", surah: 2, from: 255, to: 257 }, { kind: "days", days: 2 }, "2026-12-05");
assert.equal(range.length, 2);
assert.equal(range[0].label, "الآيات 255–256");

const kids = generatePlan({ kind: "surah", surah: 112, ayahs: 4 }, { kind: "days", days: 4 }, "2026-12-05");
assert.equal(kids.length, 4);

const days = generatePlan({ kind: "khatm" }, { kind: "days", days: 10 }, "2026-12-05");
const carried = nextDay(days, [1], "2026-12-08");
assert.match(carried.label, /مرحّل/);
assert.equal(carried.amount, days[3].amount + days[2].amount + days[1].amount);

assert.throws(() => generatePlan({ kind: "juz", juz: 31 }, { kind: "days", days: 5 }, "2026-12-05"));
assert.throws(() => generatePlan({ kind: "range", surah: 2, from: 5, to: 2 }, { kind: "days", days: 5 }, "2026-12-05"));
console.log("plans: all assertions passed");
