// An axe-only finding is a measurement that happened, so the gate may count it or explain it,
// but it may not drop it. On 2026-12-23 the deployed sweep recorded six nodes below the floor on
// /sections while the page line said "0 below by both methods" and the gate printed nothing: the
// error card's description, cream on a white card at 1.06:1, was measured and lost. Both
// directions are asserted here - counted when axe got worse than the reference, explained when
// it did not.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const dir = mkdtempSync(join(tmpdir(), "contrast-axe-only-"));
const gate = new URL("../contrast-gate.mjs", import.meta.url).pathname;

function run({ prod, preview }) {
  const prodPath = join(dir, "prod.json");
  const previewPath = join(dir, "preview.json");
  writeFileSync(prodPath, JSON.stringify({ floor: 4.5, ...prod }));
  writeFileSync(previewPath, JSON.stringify({ floor: 4.5, pages: preview }));
  try {
    const out = execFileSync("node", [gate, "--prod", prodPath, "--preview", previewPath], { encoding: "utf8", stdio: "pipe" });
    return { code: 0, out };
  } catch (error) {
    return { code: error.status ?? 1, out: `${error.stdout ?? ""}${error.stderr ?? ""}` };
  }
}

const page = (extra = {}) => ({ path: "/sections", elements: 95, below: 0, ...extra });

test("an axe-only finding that the reference also had is explained, not dropped", () => {
  const { code, out } = run({
    prod: { axe: { "/sections": 6 }, pages: [page()] },
    preview: [page({ axeBelow: 6 })],
  });
  assert.match(out, /axe-only \/sections/, `the finding must be named in the output:\n${out}`);
  assert.match(out, /the reference reported 6, so this is not a new finding/, out);
  assert.equal(code, 0, `an unchanged axe count is not a regression:\n${out}`);
});

test("an axe-only finding the reference did not have is counted as a regression", () => {
  const { code, out } = run({
    prod: { axe: { "/sections": 0 }, pages: [page()] },
    preview: [page({ axeBelow: 6 })],
  });
  assert.equal(code, 1, `a new axe finding must fail the gate:\n${out}`);
  assert.match(out, /axe reports 6 node\(s\) below the floor, up from 0/, out);
});

test("an axe-only finding with no axe count in the reference is named and cannot be counted", () => {
  const { code, out } = run({
    prod: { pages: [page()] },
    preview: [page({ axeBelow: 2 })],
  });
  assert.match(out, /axe-only \/sections/, out);
  assert.match(out, /the reference carries no axe count for this page/, out);
  assert.equal(code, 0, out);
});

test("a page the two methods already fail does not get a second axe line", () => {
  const { out } = run({
    prod: { axe: { "/sections": 0 }, pages: [page({ below: 0 })] },
    preview: [page({ below: 3, axeBelow: 6 })],
  });
  assert.doesNotMatch(out, /axe-only \/sections/, `axe agreeing with a measured failure is not an axe-only finding:\n${out}`);
});
