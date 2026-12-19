/**
 * Three states of a limit, and a reader has to be able to tell them apart.
 *
 * The page printed every limit as a number next to «من», so:
 *   - a limit nobody had set rendered as `undefined` or as a 0 nobody had chosen;
 *   - a limit set to 0 on purpose (Gemini, because VIDEO_FREE_ONLY=true) rendered as a bare 0,
 *     which reads as "this plan allows nothing" rather than "this is a guard: any usage is the
 *     breach";
 *   - and the third state, usage not recorded, is on the other side of the fraction («—» plus
 *     «غير مسجل») and was the only one of the three that said anything at all.
 *
 * The judgement lives in describeFreeTierLimit so it can be tested without rendering a page. This
 * also holds the two copies of the registry in agreement: the Arabic unit is what the Arabic screen
 * prints, and every service has one.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { describeFreeTierLimit, freeTierRegistry } from "../../src/features/ops/free-tier-budget";

const ARABIC_LETTER = /[\u0621-\u064A]/;

assert.deepEqual(
  describeFreeTierLimit(undefined),
  { kind: "unconfigured", label: "غير مضبوط" },
  "a limit nobody set says so instead of printing undefined",
);
assert.deepEqual(
  describeFreeTierLimit(null),
  { kind: "unconfigured", label: "غير مضبوط" },
  "a null limit is the same fact as a missing one",
);
assert.deepEqual(
  describeFreeTierLimit(Number.NaN),
  { kind: "unconfigured", label: "غير مضبوط" },
  "a non-finite limit is not a capacity",
);
assert.deepEqual(
  describeFreeTierLimit(0),
  { kind: "guard", label: "0 (حد حاجز)" },
  "a zero limit is a guard and says so; it is not zero capacity",
);
assert.deepEqual(describeFreeTierLimit(500), { kind: "set", label: "500" }, "an ordinary limit is its own number");
assert.deepEqual(describeFreeTierLimit(1.234), { kind: "set", label: "1.23" }, "and keeps two decimals, as before");

// Every service in the registry has an Arabic unit, and it is not the English one repeated.
for (const service of freeTierRegistry.services) {
  assert.ok(service.unitAr?.trim(), `${service.id} has no Arabic unit`);
  assert.ok(ARABIC_LETTER.test(service.unitAr!), `${service.id}'s unit has no Arabic in it`);
  assert.notEqual(service.unitAr, service.unit, `${service.id} repeats the English unit`);
}

// The page itself must not go back to printing the raw limit.
const page = readFileSync("src/app/(admin)/admin/free-tier/page.tsx", "utf8");
assert.doesNotMatch(
  page,
  /formatNumber\(row\.limit\)/,
  "the page prints the limit through describeFreeTierLimit, not as a bare number",
);
assert.match(
  page,
  /«0 \(حد حاجز\)» تعني أن الحد صفر لأنه حاجز مقصود/,
  "and the page says in words what the three states mean",
);

console.log("free-tier limit states: unconfigured, guard and set are three different sentences");
