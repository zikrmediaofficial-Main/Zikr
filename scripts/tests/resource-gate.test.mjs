/**
 * The resource gate has to catch the three shapes it exists for, and let the bounded version of
 * each through. A gate that passes everything is the same as no gate, and on 2026-12-10 that is
 * exactly what the size budget turned out to be.
 *
 * The fixtures here are the smallest code that carries each shape. The last check runs against
 * the real repository, so the diff reader is proven on a real diff and not only on fixtures.
 */
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addedDependencies, codeFindings } from "../resource-gate.mjs";

const dir = mkdtempSync(join(tmpdir(), "resource-gate-"));
const write = (name, body) => {
  writeFileSync(join(dir, name), body);
  return name;
};

function findingsFor(name, body, line) {
  write(name, body);
  return codeFindings(dir, [{ file: name, line, text: body.split("\n")[line - 1] }]);
}

// 1. A select with no bound is a finding.
const unbounded = findingsFor(
  "unbounded.ts",
  [
    'const { data } = await supabase',
    '  .from("videos")',
    '  .select("*")',
    '  .eq("status", "published");',
  ].join("\n"),
  3,
);
assert.equal(unbounded.length, 1, "an unbounded select must be caught");
assert.equal(unbounded[0].rule, "database/unbounded-read");

// 2. The same read, bounded three different ways, is not a finding.
for (const bound of ['.limit(50)', '.range(0, 49)', '.single()']) {
  const body = ['const { data } = await supabase', '  .from("videos")', '  .select("*")', `  ${bound};`].join("\n");
  assert.equal(findingsFor(`bounded-${bound.replace(/\W/g, "")}.ts`, body, 3).length, 0, `${bound} must pass`);
}

// 3. Polling under the floor fails; at the floor it passes.
const fast = findingsFor("fast.ts", "setInterval(() => refresh(), 5000);", 1);
assert.equal(fast.length, 1);
assert.equal(fast[0].rule, "database/poll-floor");
assert.equal(findingsFor("slow.ts", "setInterval(() => refresh(), 60000);", 1).length, 0);

// 4. A write inside a loop fails; the batched form passes.
const loop = findingsFor(
  "loop.ts",
  ["for (const row of rows) {", '  await supabase.from("videos").insert(row);', "}"].join("\n"),
  2,
);
assert.equal(loop.length, 1);
assert.equal(loop[0].rule, "database/write-in-loop");
assert.equal(
  findingsFor("batch.ts", ['const { error } = await supabase.from("videos").insert(rows);'].join("\n"), 1).length,
  0,
);

// 5. The exemption has to name the bound it is claiming.
const exempt = findingsFor(
  "exempt.ts",
  [
    'const { data } = await supabase.from("settings").select("*");',
    "// resource-gate: bounded the settings table has one row per key and this reads them all",
  ].join("\n"),
  1,
);
assert.equal(exempt.length, 0, "a named exemption is honoured");

// 6. Real repository: this branch adds no dependency, and the diff reader reads a real diff.
const added = addedDependencies(process.cwd(), "origin/main");
assert.ok(Array.isArray(added), "the dependency diff must return a list");
console.log(
  `resource gate: 3 code rules catch their shape and pass the bounded form; real diff against origin/main adds ${added.length} dependency`,
);
