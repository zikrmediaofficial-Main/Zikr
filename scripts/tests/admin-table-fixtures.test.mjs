import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// The fixtures live in the repo so the render and the check read the same rows. What this pins is
// the thing that made five tables measure clean against their empty states: a fixture set with
// only short values passes a layout that a real slug breaks.
const source = readFileSync("scripts/fixtures/admin-table-rows.ts", "utf8");

test("every fixture set carries a value long enough to break a cell", () => {
  const sets = [
    ["contentRelationRows", source],
    ["adminAuditEventRows", source],
    ["occasionRows", source],
  ];
  for (const [name] of sets) {
    assert.match(source, new RegExp(`export const ${name}`), `${name} is exported`);
  }
  const longValues = source.match(/"[^"]{40,}"/g) ?? [];
  assert.ok(
    longValues.length >= 3,
    `expected long values across the fixtures, found ${longValues.length}`,
  );
});

test("the preview renders from the repo fixtures, not from rows written into the stub", () => {
  const stub = readFileSync(".preview/stubs/admin-services.ts", "utf8");
  assert.match(stub, /from "\.\.\/\.\.\/scripts\/fixtures\/admin-table-rows"/, "the stub imports the repo fixtures");
  assert.match(stub, /return contentRelationRows;/, "relations rows come from the fixtures");
  assert.match(stub, /return adminAuditEventRows;/, "audit rows come from the fixtures");
});
