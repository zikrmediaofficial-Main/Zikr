import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * A number and its unit are one run, and they keep their order in Arabic.
 *
 * The offline library showed storage as "MB 10280.3 MB 40.3" where the code wrote
 * "40.3 MB / 10280.3 MB": inside a right-to-left paragraph the bidi algorithm reordered
 * the two figures around each other, so the unit appeared twice in front and the numbers
 * swapped places. A reader sees a wrong number, not a formatting quirk.
 *
 * The same class covers every counter and range on the site: a percentage next to a label,
 * a page range, a "1 / 0" counter. The rule is that a figure is isolated with FSI/PDI
 * (U+2068 / U+2069) and takes its unit from the copy table, never a hardcoded Latin unit.
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const LIBRARY = readFileSync(join(root, "src/app/(ar)/offline-library/offline-library-client.tsx"), "utf8");

const FSI = "\\u2068";
const PDI = "\\u2069";

// 1. The figures are isolated, and the helpers that do it are shared rather than inline.
for (const helper of ["storageFigure", "percentFigure"]) {
  assert.match(
    LIBRARY,
    new RegExp("export function " + helper + "\\("),
    helper + " must be an exported helper so every page formats the same way",
  );
}
assert.match(LIBRARY, /"\\u2068"/, "storageFigure must isolate the figure with FSI");
assert.match(LIBRARY, /"\\u2069"/, "storageFigure must close the isolation with PDI");

// 2. No bare unit or percent sign is written next to a number in the rendered panel.
assert.ok(
  !/>\{completionPercent\}%</.test(LIBRARY),
  "the percentage is rendered as a bare number and sign, so it is not isolated",
);
assert.ok(
  !/toFixed\(1\)\}\s*MB/.test(LIBRARY),
  "a storage figure is built with a hardcoded Latin unit instead of the copy table",
);

// 3. Arabic copy carries no Latin technical words. The panel said "manifest", "routes",
//    "sitemap" and "datasets" inside Arabic sentences; the copy table is where that is
//    fixed, so the copy table is where it is checked.
const arabicBlock = LIBRARY.slice(LIBRARY.indexOf("  ar: {"), LIBRARY.indexOf("  en: {"));
const LATIN_IN_ARABIC = ["manifest", "routes", "sitemap", "datasets", "IndexedDB", "Cache Storage", "Dataset"];
// Only the copy itself: the property names in the table are identifiers, not words a reader sees.
const arabicStrings = [...arabicBlock.matchAll(/'([^']*)'|`([^`]*)`/g)]
  .map((m) => (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, " "));
const leaked = LATIN_IN_ARABIC.filter((word) =>
  arabicStrings.some((text) => text.toLowerCase().includes(word.toLowerCase())),
);
assert.deepEqual(leaked, [], "Latin technical words inside Arabic copy: " + leaked.join(", "));

console.log("numeric-direction: ok (figures isolated, units from the copy table, Arabic copy free of Latin terms)");
