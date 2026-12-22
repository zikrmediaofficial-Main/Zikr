/**
 * فاحص المتن السردي: الفحص نفسه يُفحص.
 *
 * المدقّق يقرّر ما يُفشل التشغيل وما يُطبع فقط، والفرق بينهما هو كل قيمته: لو أفشل كل شيء صار
 * عقبة أمام كل تغيير، ولو لم يُفشل شيئًا صار تقريرًا يُقرأ مرة. هذه الحالات الأربع تثبّت الحدّ:
 *   - مدخل مختلط اللهجة: ملاحظة، لا فشل.
 *   - فقرة بلا إحالة: تُعدّ وتُطبع، لا تُفشل ولا تُملأ.
 *   - إحالة إلى عمل غير مذكور في المصادر: فشل.
 *   - مصدر بلا رابط أو بلا موضع: فشل.
 */

import assert from "node:assert/strict";

import { inspectEntry } from "../validate-narrative-corpus.mjs";

const source = {
  work: "السيرة النبوية لابن هشام",
  author: "عبد الملك بن هشام",
  edition: "تحقيق مصطفى السقا",
  locator: "ج١ ص٢٢٢",
  url: "https://shamela.ws/book/23833",
};

const body = (text) => text.repeat(3);

function entry(overrides = {}) {
  return {
    kind: "prophet",
    slug: "test-entry",
    name: "مدخل اختباري",
    sources: [source],
    stations: [
      { order: 1, title: "الأحداث", section_type: "events", body: body("قال ابن هشام (ابن هشام، ج١ ص٢٢٢) إن الأمر كان كذلك. ") },
    ],
    ...overrides,
  };
}

// 1. مدخل سليم: لا فشل ولا ملاحظة.
{
  const result = inspectEntry(entry(), "clean");
  assert.deepEqual(result.failures, [], `a clean entry must not fail: ${result.failures}`);
  assert.ok(result.citations > 0, "the clean entry must count its citation");
}

// 2. فقرة بلا إحالة: تُعدّ، ولا تُفشل.
{
  const withUncited = entry();
  withUncited.stations[0].body += "\n\n" + body("وهذا تفصيل بلا إحالة في فقرته. ");
  const result = inspectEntry(withUncited, "uncited");
  assert.deepEqual(result.failures, [], `a paragraph without a citation must be reported, not failed: ${result.failures}`);
  assert.ok(result.paragraphs > result.citations, "the uncited paragraph must show up in the count");
}

// 3. إحالة إلى عمل غير مذكور في المصادر: فشل.
{
  const badCitation = entry();
  badCitation.stations[0].body = body("وقال الطبري (الطبري، ج٢ ص١٥) خلاف ذلك. ");
  const result = inspectEntry(badCitation, "unresolvable");
  assert.ok(
    result.failures.some((line) => line.includes("ليس في «sources»")),
    `a citation to a work outside sources must fail: ${JSON.stringify(result.failures)}`,
  );
}

// 4. مصدر بلا رابط أو بلا موضع: فشل.
{
  const noUrl = entry({ sources: [{ ...source, url: "" }] });
  assert.ok(
    inspectEntry(noUrl, "no-url").failures.some((line) => line.includes("بلا رابط")),
    "a source without a url must fail",
  );
  const noLocator = entry({ sources: [{ ...source, locator: "" }] });
  assert.ok(
    inspectEntry(noLocator, "no-locator").failures.some((line) => line.includes("بلا موضع")),
    "a source without a locator must fail",
  );
}

// 5. لهجة مختلطة: ملاحظة، لا فشل.
{
  const mixed = entry({ sections: [{ key: "events", title: "الأحداث", body: body("قال ابن هشام (ابن هشام، ج١ ص٢٢٢) ذلك. ") }] });
  const result = inspectEntry(mixed, "mixed");
  assert.deepEqual(result.failures, [], `a mixed dialect must be a finding, not a failure: ${result.failures}`);
  assert.ok(
    result.findings.some((line) => line.includes("لهجة مختلطة")),
    `a mixed dialect must be named in the findings: ${JSON.stringify(result.findings)}`,
  );
}

// 6. لهجة الصحابة: مفتاح المحطة event_type مع kind:companion وname لهجةٌ معروفة، لا مختلطة.
{
  const companion = entry({
    kind: "companion",
    name: "صحابي اختباري",
    stations: [
      { order: 1, title: "القدوم", event_type: "arrival", body: body("قال ابن هشام (ابن هشام، ج١ ص٢٢٢) إن الأمر كان كذلك. ") },
    ],
  });
  const result = inspectEntry(companion, "companion");
  assert.deepEqual(result.failures, [], `a companion entry must not fail: ${result.failures}`);
  assert.equal(result.dialect, "companions", `a companion entry must classify: ${JSON.stringify(result.findings)}`);
  assert.ok(!result.findings.some((line) => line.includes("لهجة مختلطة")), "a companion entry is not a mixed dialect");
}

// 7. صحابي محطاته بمفتاح ثالث (type) ليست لهجة معروفة: تُسمّى ملاحظة، ولا تُفشل.
{
  const typed = entry({
    kind: "companion",
    name: "صحابي اختباري",
    stations: [{ order: 1, title: "القدوم", type: "القدوم", body: body("قال ابن هشام (ابن هشام، ج١ ص٢٢٢) إن الأمر كان كذلك. ") }],
  });
  const result = inspectEntry(typed, "companion-type-key");
  assert.deepEqual(result.failures, [], `an unknown station key must not fail: ${result.failures}`);
  assert.ok(
    result.findings.some((line) => line.includes("لهجة مختلطة")),
    `an unknown station key must be named: ${JSON.stringify(result.findings)}`,
  );
}

console.log(
  "narrative-corpus-validator: mixed is a finding, a companion keyed on event_type is not, an uncited paragraph is counted, an unresolvable citation and a sourceless source fail",
);
