// Every section type the corpus uses must have a label in both languages.
//
// The prophet page renders the chip from src/features/prophets/section-type-labels.json
// and falls back to the raw section_type when a type is missing from the map, so a corpus
// section with an unlabelled type renders "biography" instead of "السيرة" on an Arabic page
// and no other check notices. The map also has to agree with the CHECK constraint on
// prophet_sections.section_type, which is widened by its own migration.
//
// This test reads the corpus as the source of truth for which types exist, so a new type
// added by a corpus patch fails here before it can reach the database or the page.
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const labels = JSON.parse(
  readFileSync("src/features/prophets/section-type-labels.json", "utf8"),
);
const CORPUS = "content/narrative-corpus";

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith(".json") && !full.includes("/sources/")) out.push(full);
  }
  return out;
}

const used = new Map();
for (const file of walk(CORPUS)) {
  let doc;
  try {
    doc = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    continue;
  }
  const sections = Array.isArray(doc?.sections)
    ? doc.sections
    : Array.isArray(doc?.stations)
      ? doc.stations
      : [];
  for (const section of sections) {
    const type = section?.section_type;
    if (typeof type !== "string" || !type) continue;
    if (!used.has(type)) used.set(type, new Set());
    used.get(type).add(file);
  }
}

assert.ok(used.size > 0, "no section types found in the corpus - the walk is wrong");

const unlabelledAr = [...used.keys()].filter((type) => typeof labels.ar?.[type] !== "string");
const unlabelledEn = [...used.keys()].filter((type) => typeof labels.en?.[type] !== "string");

assert.deepEqual(
  unlabelledAr,
  [],
  `section types with no Arabic label (they would render the raw type on the page): ${unlabelledAr
    .map((type) => `${type} in ${[...used.get(type)].join(", ")}`)
    .join("; ")}`,
);
assert.deepEqual(unlabelledEn, [], `section types with no English label: ${unlabelledEn.join(", ")}`);

// A label with no section type in the corpus is not an error (a type can be reserved),
// but a type in the corpus with no label is, and the assertions above are that check.

// The database CHECK constraint must allow every type the corpus uses. The list lives in the
// widening migrations, and there is more than one of them now (20261215990000 added
// israiliyyat and events, 20261229180000 added lessons), so the union of every migration that
// recreates prophet_sections_section_type_check is what the column actually allows. Reading one
// file by name would fail the next widening for the wrong reason: the corpus would be right and
// the test would be out of date.
const MIGRATION_DIR = "supabase/migrations";
const widening = readdirSync(MIGRATION_DIR)
  .filter((name) => name.endsWith(".sql"))
  .map((name) => join(MIGRATION_DIR, name))
  .filter((path) => readFileSync(path, "utf8").includes("prophet_sections_section_type_check"));
assert.ok(widening.length > 0, "no migration sets prophet_sections_section_type_check");
const constraintTypes = widening.flatMap((path) =>
  [...readFileSync(path, "utf8").matchAll(/'([a-z_]+)'/g)].map((match) => match[1]),
);
const allowed = new Set(constraintTypes);
// Only the prophet corpus is constrained by prophet_sections.section_type; battle and
// story corpora carry their own types and their own constraints.
const prophetTypes = new Set();
for (const [type, files] of used) {
  if ([...files].some((file) => file.includes("/prophets/"))) prophetTypes.add(type);
}
const notAllowed = [...prophetTypes].filter((type) => !allowed.has(type));

assert.deepEqual(
  notAllowed,
  [],
  `prophet section types the CHECK constraint would reject: ${notAllowed.join(", ")}`,
);

console.log(
  `section types: ${used.size} in the corpus, all labelled in Arabic and English, all allowed by the constraint`,
);
