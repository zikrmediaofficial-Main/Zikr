import assert from "node:assert/strict";
import { adhkarData } from "../../src/features/adhkar/data/adhkar-data";
import {
  ADHKAR_ANY_HOUR_FORMS,
  ADHKAR_TIME_OF_DAY_CORRECTIONS,
  ADHKAR_TIME_OF_DAY_TEXT_CORRECTIONS,
  adhkarTimeOfDayFor,
  adhkarTimeOfDayReason,
} from "../../src/features/videos/data/adhkar-time-of-day";

// A tag must describe what the text says, not the category its author had in mind. Four curated "any"
// tags belonged to named times and every one of them widened the pool; two would have let an
// after-prayer dhikr play at six in the morning. The any-hour forms are marked here for a recorded
// reason instead of by the category they sit in.

// ---- the four corrections, by curated id and by the text the row carries ------------------------
assert.equal(ADHKAR_TIME_OF_DAY_CORRECTIONS.length, 4);
for (const correction of ADHKAR_TIME_OF_DAY_CORRECTIONS) {
  assert.ok(correction.reason.trim().length > 20, `${correction.id} must say why, not just what`);
  assert.equal(adhkarTimeOfDayFor({ id: correction.id, text: "", timeOfDay: "any" }), correction.to);
}
assert.equal(ADHKAR_TIME_OF_DAY_TEXT_CORRECTIONS.length, 4, "the row the slot draws is corrected too, not only the curated entry");

// A text that contains «سبحان الله» is not automatically a tasbih: the post-prayer form is corrected first.
assert.equal(
  adhkarTimeOfDayFor({ text: "سبحان الله، والحمد لله، والله أكبر — ثلاثاً وثلاثين بعد كل صلاة مكتوبة", timeOfDay: "any" }),
  "evening",
  "the post-prayer form must not be read as an any-hour tasbih",
);
assert.equal(
  adhkarTimeOfDayFor({ text: "بسم الله الذي لا يضر مع اسمه شيء في الأرض ولا في السماء وهو السميع العليم.", timeOfDay: "any" }),
  "morning",
);

// ---- the any-hour forms, each judged on its own words -------------------------------------------
for (const form of ADHKAR_ANY_HOUR_FORMS) {
  assert.ok(form.reason.trim().length > 10, `«${form.match}» must carry its reason`);
  assert.equal(adhkarTimeOfDayFor({ text: form.match, timeOfDay: "evening" }), "any", `«${form.match}» is an any-hour form`);
}

// The corpus texts that are any-hour, including the ones filed under sleep and after-prayer.
const anyTexts = [
  adhkarData.morning.items[3].text, // سبحان الله وبحمده ×100
  adhkarData.morning.items[4].text, // التهليل ×100
  adhkarData.afterPrayer.items[2].text, // سبحان الله ×33
  adhkarData.afterPrayer.items[3].text, // الحمد لله ×33
  adhkarData.afterPrayer.items[4].text, // الله أكبر ×33
  adhkarData.sleep.items[3].text, // آية الكرسي
  adhkarData.sleep.items[4].text, // الإخلاص والمعوذتين
];
for (const text of anyTexts) {
  assert.equal(adhkarTimeOfDayFor({ text, timeOfDay: "afterPrayer" }), "any", `${text.slice(0, 24)}… is any-hour`);
}

// ---- and the ones that name their time stay where they are --------------------------------------
const timeBound: Array<[string, string]> = [
  [adhkarData.morning.items[0].text, "morning"],
  [adhkarData.morning.items[1].text, "morning"],
  [adhkarData.evening.items[0].text, "evening"],
  [adhkarData.sleep.items[0].text, "morning"],
  [adhkarData.wakeup.items[0].text, "morning"],
  [adhkarData.afterPrayer.items[1].text, "morning"],
];
for (const [text, declared] of timeBound) {
  assert.equal(adhkarTimeOfDayFor({ text, timeOfDay: declared }), declared, "a time-bound dhikr keeps its time");
}
assert.ok((adhkarTimeOfDayReason({ text: adhkarData.morning.items[4].text }) ?? "").includes("تهليل"));

console.log("adhkar-time-of-day: ok");
