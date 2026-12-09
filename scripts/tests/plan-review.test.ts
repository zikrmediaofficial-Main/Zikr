import assert from "node:assert/strict";
import { generatePlan } from "../../src/lib/plans/generate";

const start = "2026-12-07";

// A memorised plan gets a review day after every five content days.
const surah = generatePlan({ kind: "surah", surah: 1, ayahs: 7 }, { kind: "ayahs_per_day", ayahs: 1 }, start, { reviewEveryDays: 5 });
assert.equal(surah.length, 8, "7 content days plus one review after day 5");
assert.equal(surah[4].review, undefined);
assert.equal(surah[5].review, true);
assert.match(surah[5].label, /^مراجعة ٥ أيام/);
assert.equal(surah[5].amount, 5, "the review repeats the five days before it");
assert.equal(surah[6].review, undefined);

// Dates stay in order and shift by the inserted day.
assert.equal(surah[5].date, "2026-12-12");
assert.equal(surah[7].date, "2026-12-14", "the days after the review shift by one");
surah.forEach((day, index) => assert.equal(day.index, index + 1));

// Reading plans are not turned into review plans.
const khatm = generatePlan({ kind: "khatm" }, { kind: "days", days: 30 }, start);
assert.equal(khatm.filter((day) => day.review).length, 0);
assert.equal(khatm.length, 30);

// A plan shorter than the interval is left exactly as it was.
const short = generatePlan({ kind: "surah", surah: 1, ayahs: 7 }, { kind: "ayahs_per_day", ayahs: 1 }, start, { reviewEveryDays: 10 });
assert.equal(short.length, 7);
assert.equal(short.filter((day) => day.review).length, 0);

console.log("plan review contract: ok");
