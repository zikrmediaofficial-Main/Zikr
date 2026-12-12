import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  "src/features/admin/components/ui/admin-table.tsx",
  "utf8",
);

test("admin table cells can break a long value", () => {
  // A slug or an email in a cell must break somewhere. Without this, the value pushes out of its
  // cell and runs into the next one, which on a phone reads as two values written together.
  assert.match(
    source,
    /<td[\s\S]{0,400}\[overflow-wrap:anywhere\]/,
    "the body cell class carries overflow-wrap:anywhere",
  );
  assert.doesNotMatch(source, /whitespace-nowrap/, "no cell is pinned to one line");
});
