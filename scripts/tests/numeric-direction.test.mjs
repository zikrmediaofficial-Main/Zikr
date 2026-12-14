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
const FIGURES = readFileSync(join(root, "src/lib/i18n/bidi-figures.ts"), "utf8");

const FSI = "\\u2068";
const PDI = "\\u2069";

// 1. One module formats every figure, and it isolates them.
for (const helper of ["storageFigure", "percentFigure", "rangeFigure"]) {
  assert.match(
    FIGURES,
    new RegExp("export function " + helper + "\\("),
    helper + " must live in the shared bidi-figures module so every page formats the same way",
  );
}
assert.match(FIGURES, /\\u2068/, "the figures must be isolated with FSI");
assert.match(FIGURES, /\\u2069/, "the isolation must be closed with PDI");

// 2. A page does not own a formatter of its own.
assert.ok(
  !/export function storageFigure|export function percentFigure|export function rangeFigure/.test(LIBRARY),
  "the offline library defines its own figure formatter instead of importing the shared one",
);
const MUSHAF = readFileSync(join(root, "src/features/quran/components/mushaf-jump-to-page.tsx"), "utf8");
assert.match(MUSHAF, /rangeFigure\(/, "the mushaf page range must use the shared range formatter");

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

// 4. A counter made of two figures is one left-to-right run, and says so in the markup.
//    /adhkar rendered "0 / 1" and an Arabic reader saw "1 / 0", because the pair inherited
//    the page's right-to-left direction and the numbers swapped places. The group declares
//    its own direction; removing that attribute is the failure this assertion names.
const ADHKAR = readFileSync(join(root, "src/features/adhkar/components/adhkar-page.tsx"), "utf8");
assert.match(
  ADHKAR,
  /dir="ltr"[\s\S]{0,240}\{current\}/,
  "the adhkar counter pair must sit in a group that declares dir=\"ltr\", or its two figures swap in Arabic",
);

console.log("numeric-direction: ok (figures isolated, units from the copy table, Arabic copy free of Latin terms)");
