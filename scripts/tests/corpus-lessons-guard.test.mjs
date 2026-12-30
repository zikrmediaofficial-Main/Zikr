import assert from "node:assert/strict";
import test from "node:test";

import { hasReference, inspectEntry, spansIn } from "../verify-lessons-quotations.mjs";

// The guard's two lines, and the two things it must not do:
//   1. a lessons station carrying «» in either body is a defect — the English body counts as much
//      as the Arabic, because a mark inside English prose is a claim of exact wording;
//   2. no length floor: a one-word span («نعم») is a span, and the quote checker's {4,} pattern
//      cannot see it;
//   3. a station that carries a span must carry a reference in its own body — this is the invariant
//      that found prophets/ishaq station 11, a lessons-titled block typed legacy;
//   4. a station with a reference and a span is clean, whatever it is called.

const entry = (stations) => ({ slug: "fixture", stations });

test("lessons station with a quoted span in the Arabic body fails", () => {
  const result = inspectEntry(entry([{ order: 1, section_type: "lessons", body: "قراءة تحريرية: «كلمة» هنا (ابن هشام، ج١ ص٢)." }]));
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /المتن العربي/);
});

test("lessons station with a quoted span in the English body fails", () => {
  const result = inspectEntry(entry([{ order: 1, section_type: "lessons", body: "قراءة (ابن هشام، ج١ ص٢).", body_en: 'He said: «كلمة» (Ibn Hisham, vol. 1, p. 2).' }]));
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /المتن الإنجليزي/);
});

test("a one-word span is a span: the guard has no length floor", () => {
  const result = inspectEntry(entry([{ order: 1, section_type: "lessons", body: "الجواب «نعم» (ابن هشام، ج١ ص٢)." }]));
  assert.equal(result.failures.length, 1);
});

test("a lessons station with a verse and no span is clean", () => {
  const result = inspectEntry(entry([{ order: 1, section_type: "lessons", body: "﴿أَتَعْجَبِينَ مِنْ أَمْرِ اللَّهِ﴾ [هود: ٧٣]." }]));
  assert.equal(result.failures.length, 0);
  assert.equal(result.lessonsStations, 1);
});

test("a narrative station with a span and a reference is clean", () => {
  const result = inspectEntry(entry([{ order: 1, section_type: "events", body: "قال «كلمة» (ابن هشام، ج٢ ص٦٠٣)." }]));
  assert.equal(result.failures.length, 0);
  assert.equal(result.spanStations, 1);
});

test("a narrative station with a span and no reference fails", () => {
  const result = inspectEntry(entry([{ order: 1, section_type: "legacy", body: "قال «كلمة» في الجواب." }]));
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /ولا إحالة/);
});

test("the type field decides what a lessons station is, not the title", () => {
  const result = inspectEntry(entry([{ order: 1, section_type: "legacy", title: "الدروس: بشارة", body: "قال «كلمة» (ابن هشام، ج١ ص٢)." }]));
  assert.equal(result.failures.length, 0);
  assert.equal(result.lessonsStations, 0);
});

test("hasReference sees a page, a volume and page, a hadith number and a parenthesised number", () => {
  assert.equal(hasReference("(ابن هشام، ج١ ص٤١٨)"), true);
  assert.equal(hasReference("(البخاري، ٣٩٥٦)"), true);
  assert.equal(hasReference("(ابن هشام، ص١٥)"), true);
  assert.equal(hasReference("بلا إحالة"), false);
});

test("spansIn reads every span, including short ones", () => {
  assert.deepEqual(spansIn("«نعم» و«كلمة طويلة»"), ["نعم", "كلمة طويلة"]);
});
