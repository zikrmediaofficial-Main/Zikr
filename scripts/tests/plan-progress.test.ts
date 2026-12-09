import assert from "node:assert/strict";
import { planProgress } from "../../src/lib/plans/progress";

const day = (index: number, status: string, amount = 1, unit = "page") => ({ day_index: index, status, amount, unit });

// A run of finished days at the end of the plan is the streak; a gap breaks it.
assert.equal(planProgress({ kind: "khatm" }, [day(1, "done"), day(2, "done"), day(3, "done"), day(4, "pending")]).streak, 3);
assert.equal(planProgress({ kind: "khatm" }, [day(1, "done"), day(2, "missed"), day(3, "done"), day(4, "done")]).streak, 2);
assert.equal(planProgress({ kind: "khatm" }, [day(1, "pending")]).streak, 0);

// Page plans count to the next juz boundary.
const page = planProgress({ kind: "khatm" }, [day(1, "done", 8), day(2, "done", 7), day(3, "pending", 5)]);
assert.equal(page.doneDays, 2);
assert.equal(page.percent, 67);
assert.deepEqual(page.milestone, { label: "الجزء ١", remaining: 5 });

// A juz plan's milestone is the end of that juz.
assert.deepEqual(planProgress({ kind: "juz", juz: 3 }, [day(1, "done", 6)]).milestone, { label: "آخر الجزء ٣", remaining: 14 });

// Ayah plans count to the end of the surah.
const ayah = planProgress({ kind: "surah", surah: 2, ayahs: 286 }, [day(1, "done", 100, "ayah")]);
assert.deepEqual(ayah.milestone, { label: "آخر السورة", remaining: 186 });

// Nothing left means no milestone to show.
assert.equal(planProgress({ kind: "surah", surah: 1, ayahs: 7 }, [day(1, "done", 7, "ayah")]).milestone, null);

console.log("plan progress contract: ok");
