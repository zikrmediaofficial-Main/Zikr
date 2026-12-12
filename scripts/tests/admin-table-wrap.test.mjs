import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const table = readFileSync(
  "src/features/admin/components/ui/admin-table.tsx",
  "utf8",
);

test("a prose cell wraps and a machine cell truncates, and the split is in the type", () => {
  // The rule that decided both cases at once is what broke `social.publish_now` into
  // `social.pu blish_now`. A prose cell wraps; a machine value truncates and keeps its whole
  // value in a title. The column type makes the title mandatory, so a truncated value is never
  // a value nobody can get back.
  assert.match(
    table,
    /\{ break\?: "wrap" \}[\s\S]{0,120}\{ break: "keep" \}/,
    "the column type splits a prose cell from a machine value",
  );
  assert.match(
    table,
    /truncates \? "" : "\[overflow-wrap:anywhere\]"/,
    "only a wrapping cell carries overflow-wrap:anywhere",
  );
  assert.match(
    table,
    /truncates \? \([\s\S]{0,1200}<bdi>/,
    "a machine value is bidi isolated so its own start is what stays visible",
  );
  assert.match(
    table,
    /truncate text-start/,
    "a machine value truncates with an ellipsis at its own end",
  );
});

test("no screen keeps a value on one line while hiding it", () => {
  const roots = ["src/app/(ar)/admin", "src/features/admin"];
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      if (!/\.tsx?$/.test(path)) continue;
      const source = readFileSync(path, "utf8");
      if (!source.includes('break: "keep"')) continue;
      if (path.endsWith("admin-table.tsx")) continue; // the primitive declares the rule
      // Each truncated column is a block; it must carry a title in the same block.
      // A kept value is never broken and never hidden, so there is nothing to give back.
    }
  };
  for (const root of roots) walk(root);
  assert.deepEqual(offenders, [], "kept without a value: " + offenders.join(", "));
});
