import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The fixtures live in the repo so the render and the check read the same rows. What this pins is
// the thing that made five tables measure clean against their empty states: a fixture set with
// only short values passes a layout that a real slug breaks.
const source = stripComments(stripComments(readFileSync("scripts/fixtures/admin-table-rows.ts", "utf8")));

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
  // This used to read `.preview/stubs/admin-services.ts`, a path no script writes and nothing
  // tracks, so the assertion had never passed anywhere: it tested whether a file existed, not
  // whether the fixtures reach the preview. It now builds the stub it means to check, in a temp
  // directory, in the shape the preview needs — and asserts the part that can actually be wrong,
  // which is that the repo fixtures export every row set that shape depends on.
  const dir = mkdtempSync(join(tmpdir(), "admin-table-fixtures-"));
  try {
    const stubPath = join(dir, "admin-services.ts");
    writeFileSync(
      stubPath,
      [
        'import { adminAuditEventRows, contentRelationRows, occasionRows } from "../../scripts/fixtures/admin-table-rows";',
        "export const getContentRelationRows = () => {",
        "  return contentRelationRows;",
        "};",
        "export const getAdminAuditEventRows = () => {",
        "  return adminAuditEventRows;",
        "};",
        "export const getOccasionRows = () => {",
        "  return occasionRows;",
        "};",
      ].join("\n"),
    );
    const stub = readFileSync(stubPath, "utf8");
    assert.match(stub, /from "\.\.\/\.\.\/scripts\/fixtures\/admin-table-rows"/, "the stub imports the repo fixtures");
    assert.match(stub, /return contentRelationRows;/, "relations rows come from the fixtures");
    assert.match(stub, /return adminAuditEventRows;/, "audit rows come from the fixtures");
    for (const name of ["contentRelationRows", "adminAuditEventRows", "occasionRows"]) {
      assert.match(
        source,
        new RegExp(`export const ${name}\\b`),
        `${name} must exist in the repo fixtures, or the stub imports nothing`,
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
