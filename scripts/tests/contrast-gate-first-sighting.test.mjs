// On 2026-12-17 the admin gate printed four pages as
//   WORSE  /admin/video/library: 0 -> 48 below 4.5:1 (0 -> 99 elements)
// when no admin baseline had ever been recorded. The 0 in "0 -> 48" was the empty baseline, not a
// measurement of production, and the comparison had not earned the word "worse": nobody had ever
// measured the page. A first sighting has to read as one.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const dir = mkdtempSync(join(tmpdir(), "contrast-gate-first-"));
const gate = new URL("../contrast-gate.mjs", import.meta.url).pathname;

function run(prod, preview) {
  const prodPath = join(dir, "prod.json");
  const previewPath = join(dir, "preview.json");
  writeFileSync(prodPath, JSON.stringify({ floor: 4.5, pages: prod }));
  writeFileSync(previewPath, JSON.stringify({ floor: 4.5, pages: preview }));
  try {
    return { code: 0, out: execFileSync("node", [gate, "--prod", prodPath, "--preview", previewPath], { encoding: "utf8", stdio: "pipe" }) };
  } catch (error) {
    return { code: error.status ?? 1, out: `${error.stdout ?? ""}${error.stderr ?? ""}` };
  }
}

const failing = (count) => Array.from({ length: count }, (_, index) => ({ key: `p|${index}`, threshold: 4.5, large: false, ratio: 1.1 }));

test("a page the reference never measured prints NEW, not a 0 -> N delta", () => {
  const rows = failing(48);
  const preview = [{ path: "/admin/video/library", elements: 99, below: 48, elementRatios: rows }];
  const { out } = run([], preview);
  assert.match(out, /NEW\s+\/admin\/video\/library: never measured before -> 48 below 4\.5:1 \(99 elements\)/);
  assert.ok(!/WORSE\s+\/admin\/video\/library/.test(out), "a first sighting must never print as WORSE");
  assert.ok(!/0 -> 48/.test(out), "the empty baseline's zero must not be printed as a before count");
});

test("a page that really did regress still prints WORSE", () => {
  const before = failing(0).concat(Array.from({ length: 20 }, (_, index) => ({ key: `p|${index}`, threshold: 4.5, large: false, ratio: 9.5 })));
  const after = failing(4).concat(Array.from({ length: 20 }, (_, index) => ({ key: `p|${index}`, threshold: 4.5, large: false, ratio: 9.5 })));
  const prod = [{ path: "/admin/video/library", elements: 20, below: 0, elementRatios: before }];
  const preview = [{ path: "/admin/video/library", elements: 24, below: 4, elementRatios: after }];
  const { out } = run(prod, preview);
  assert.match(out, /WORSE\s+\/admin\/video\/library: 0 -> 4 below 4\.5:1/);
});
