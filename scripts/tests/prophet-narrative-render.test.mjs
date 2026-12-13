// The prophet pages must render metadata.narrative, and must not render an empty heading.
//
// The page rendered only metadata.references, so the contested readings, the weak reports, the
// Isra'iliyyat and the not-recorded list were stored and invisible: the entries that carry the
// most careful work looked thinner than the entries that carry none.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  hasProphetNarrative,
  readProphetNarrative,
} from "../../src/features/prophets/services/prophet-narrative.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const PAGE = "src/app/(ar)/prophets/[slug]/page.tsx";

test("the reader takes the corpus spelling and the camelCase spelling", () => {
  const snake = readProphetNarrative({
    narrative: {
      covers: "سطر",
      contested: [{ claim: "التاريخ", positions: "قولان", resolution: "لا ترجيح" }],
      weak_reports: [{ report: "خبر", grading: "ضعيف", source: "ابن كثير" }],
      israiliyyat: [{ report: "خبر إسرائيلي", grading: "لا أصل له" }],
      not_recorded: ["لم تُقرأ صفحة كذا"],
      sources: [{ work: "ابن هشام", locator: "ج١ ص٢٢٢" }],
    },
  });
  assert.equal(snake.covers, "سطر");
  assert.equal(snake.contested.length, 1);
  assert.equal(snake.weakReports.length, 1);
  assert.equal(snake.israiliyyat.length, 1);
  assert.equal(snake.notRecorded.length, 1);
  assert.equal(snake.sources.length, 1);

  const camel = readProphetNarrative({
    narrative: {
      weakReports: [{ report: "خبر" }],
      notRecorded: ["لا يذكر المصدر"],
    },
  });
  assert.equal(camel.weakReports.length, 1);
  assert.equal(camel.notRecorded.length, 1);
});

test("a row with no narrative, or an empty one, renders nothing", () => {
  assert.equal(readProphetNarrative(null), null);
  assert.equal(readProphetNarrative({}), null);
  assert.equal(readProphetNarrative({ narrative: "not an object" }), null);

  const empty = readProphetNarrative({ narrative: { covers: "   ", contested: [], sources: [] } });
  assert.equal(hasProphetNarrative(empty), false, "an empty narrative must not render a heading");
  assert.equal(hasProphetNarrative(readProphetNarrative({ narrative: { covers: "سطر" } })), true);
  assert.equal(hasProphetNarrative(readProphetNarrative({ narrative: { not_recorded: ["x"] } })), true);
});

test("the page renders the narrative, and every block is guarded on its own length", () => {
  const source = read(PAGE);
  assert.match(source, /readProphetNarrative\(prophet\.metadata\)/, "the page must read the narrative");
  assert.match(source, /hasProphetNarrative\(narrative\) &&/, "the section must not render when empty");

  for (const field of [
    "narrative.contested.length > 0",
    "narrative.weakReports.length > 0",
    "narrative.israiliyyat.length > 0",
    "narrative.notRecorded.length > 0",
    "narrative.sources.length > 0",
  ]) {
    assert.ok(source.includes(field), `each block needs its own guard: ${field}`);
  }
});

test("the headings exist in both locales", () => {
  const source = read(PAGE);
  for (const heading of [
    "Where the sources disagree",
    "مواضع الخلاف بين المصادر",
    "Reports quoted as they stand",
    "أخبار منقولة بصيغتها",
    "From the Isra'iliyyat",
    "ما جاء من الإسرائيليات",
    "What is not written here, and why",
    "ما لم يُكتب هنا، ولماذا",
  ]) {
    assert.ok(source.includes(heading), `missing heading: ${heading}`);
  }
});
