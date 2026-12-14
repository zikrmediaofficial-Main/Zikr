// The gate compares elements, not totals, on the path that runs on every pull request.
//
// The pull-request workflow measures production live in the same run, so the reference arrives as
// a sweep artifact rather than as the stored baseline. Reading per-element rows from only the
// baseline shape left the element comparison switched off exactly where it matters, which is the
// kind of silent fallback that makes a guard look present and do nothing. These cases run the gate
// as a process against both shapes.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const dir = mkdtempSync(join(tmpdir(), "contrast-gate-"));
const gate = new URL("../contrast-gate.mjs", import.meta.url).pathname;

// Every element a page was measured on, so the two sides share the same keys except where a case
// wants them not to.
function page(path, rows, extra = {}) {
  return {
    path,
    elements: rows.length,
    below: rows.filter((row) => row.ratio < (row.threshold ?? 4.5)).length,
    elementRatios: rows.map((row) => ({ threshold: 4.5, large: false, ...row })),
    ...extra,
  };
}

function run({ prod, preview }) {
  const prodPath = join(dir, "prod.json");
  const previewPath = join(dir, "preview.json");
  writeFileSync(prodPath, JSON.stringify({ floor: 4.5, pages: prod }));
  writeFileSync(previewPath, JSON.stringify({ floor: 4.5, pages: preview }));
  try {
    const out = execFileSync("node", [gate, "--prod", prodPath, "--preview", previewPath], { encoding: "utf8", stdio: "pipe" });
    return { code: 0, out };
  } catch (error) {
    return { code: error.status ?? 1, out: `${error.stdout ?? ""}${error.stderr ?? ""}` };
  }
}

const pass = (key, ratio) => ({ key, ratio });
const many = (count, prefix) => Array.from({ length: count }, (_, index) => pass(`${prefix}|${index}`, 9.5));

// The 2026-12-13 signature: two unrelated branches reported the same page deltas down to the element
// counts because the total followed the element set. Two elements crossing the floor by less than
// the two instruments disagree on identical text is contested, not a regression.
test("a crossing inside the instrument disagreement passes and is named", () => {
  const before = [...many(185, "ok"), pass("hero|title", 3.10), pass("nav|home", 3.9), pass("main|lede", 4.5), pass("footer|note", 4.5)];
  const after = [...many(185, "ok"), pass("hero|title", 3.10), pass("nav|home", 3.9), pass("main|lede", 4.32), pass("footer|note", 4.38)];
  const result = run({ prod: [page("/", before)], preview: [page("/", after)] });
  assert.equal(result.code, 0, `expected a pass, got:\n${result.out}`);
  assert.match(result.out, /crossed the floor by less than the instruments disagree/, "the contested elements must be named");
});

// A real worsening on a named element still fails, and the failure names it.
test("an element that crossed the floor by more than the noise fails, named", () => {
  const before = [...many(185, "ok"), pass("hero|title", 4.4), pass("main|lede", 4.5)];
  const after = [...many(185, "ok"), pass("hero|title", 3.05), pass("main|lede", 4.5)];
  const result = run({ prod: [page("/", before)], preview: [page("/", after)] });
  assert.equal(result.code, 1, `expected a failure, got:\n${result.out}`);
  assert.match(result.out, /hero\|title/, "the failing element must be named");
});

// Without per-element rows on either side the count rule stands: two more below the floor fails.
test("a reference with no per-element rows falls back to the count rule", () => {
  const before = page("/", [...many(185, "ok"), pass("hero|title", 3.1), pass("nav|home", 3.9)]);
  const after = page("/", [...many(185, "ok"), pass("hero|title", 3.1), pass("nav|home", 3.9), pass("main|lede", 4.3), pass("footer|note", 4.4)]);
  delete before.elementRatios;
  delete after.elementRatios;
  const result = run({ prod: [before], preview: [after] });
  assert.equal(result.code, 1, "the count rule must still fail a rising total");
  assert.match(result.out, /below the floor/, "the failure must say what it counted");
});
