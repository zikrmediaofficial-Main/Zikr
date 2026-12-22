import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const table = stripComments(readFileSync(
  "src/features/admin/components/ui/admin-table.tsx",
  "utf8",
));

test("the default hides nothing, and truncation is opt-in with the full value in a title", () => {
  // The primitive used to truncate every machine-value cell at a fixed 10rem, which meant a new
  // table started out hiding part of its identifiers and was only fixed if somebody looked at the
  // render. `admin_secret_expor…` identifies nothing. The default is now that a kept value takes
  // its own width and the table scrolls; hiding is opt-in, and the type makes the title mandatory
  // so a truncated cell always carries the value it cut.
  assert.match(
    table,
    /break\?: "wrap"; truncate\?: false; title\?: never/,
    "a prose cell cannot opt into truncation or a title",
  );
  assert.match(
    table,
    /break: "keep"; truncate\?: false; title\?: never/,
    "a kept value does not truncate unless it says so",
  );
  assert.match(
    table,
    /\{ break: "keep"; truncate: true; title: \(row: T\) => string \}/,
    "truncation requires the full value in a title",
  );
  assert.match(
    table,
    /const truncates = keeps && column\.truncate === true;/,
    "the cell truncates only where the column opted in",
  );
  assert.match(
    table,
    /title=\{truncates \? column\.title\(row\) : undefined\}/,
    "the opted-in cell carries its title",
  );
  assert.match(
    table,
    /truncates \? "w-\[10rem\] max-w-full truncate" : "whitespace-nowrap"/,
    "a kept value stays on one line at its own width; only the opted-in cell gets a fixed width",
  );
  assert.match(
    table,
    /keeps \? "" : "\[overflow-wrap:anywhere\]"/,
    "only a wrapping cell carries overflow-wrap:anywhere",
  );
  assert.match(
    table,
    /keeps \? \([\s\S]{0,1400}<bdi>/,
    "a machine value is bidi isolated so its own start is what stays visible",
  );
});

test("no screen opts into truncation without a title", () => {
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
      if (path.endsWith("admin-table.tsx")) continue; // the primitive declares the rule
      const source = readFileSync(path, "utf8");
      // Every `truncate: true` has to be followed by a title before the column block closes.
      for (const match of source.matchAll(/truncate: true/g)) {
        const window = source.slice(match.index, match.index + 600);
        if (!/title:/.test(window)) offenders.push(path);
      }
    }
  };
  for (const root of roots) walk(root);
  assert.deepEqual(offenders, [], "truncates without a title: " + offenders.join(", "));
});
