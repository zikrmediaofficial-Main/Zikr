/**
 * Every published القصص entry carries its reading order, by name.
 *
 * WHY THIS EXISTS
 *
 * `order` was added to the stories entries so the القصص index reads in a deliberate sequence rather
 * than alphabetically by slug. The reader (src/features/qisas/services/entry-order.ts) sorts on the
 * field when it is present and falls back to slug after the entries that have it, so that the index
 * stayed stable while the corpus was being given orders one entry at a time.
 *
 * That fallback describes the case its author had in mind - entries that predate the field - and it
 * will be hit by a different case: a new entry whose author forgot. The result would look like a
 * deliberate position at the end of the list rather than a missing value, and a thirteenth القصص
 * entry landing last by accident is exactly the kind of thing nobody notices for a month.
 *
 * So the fallback keeps serving the case it was written for, and this guard closes the other one: an
 * entry with no order fails here, by slug, before it can be published.
 *
 * The page test cannot do this job. It sees what the bundle carried, which is the state after a
 * missing order has already become a last position.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIR = "content/narrative-corpus/stories";

const files = readdirSync(DIR).filter((name) => name.endsWith(".json")).sort();

const missing = [];
const notInteger = [];
const byOrder = new Map();

for (const file of files) {
  const entry = JSON.parse(readFileSync(join(DIR, file), "utf8"));
  const slug = typeof entry.slug === "string" && entry.slug ? entry.slug : file.replace(/\.json$/, "");
  const order = entry.order;

  if (order === undefined || order === null) {
    missing.push(slug);
    continue;
  }
  if (typeof order !== "number" || !Number.isInteger(order)) {
    notInteger.push(`${slug} (order: ${JSON.stringify(order)})`);
    continue;
  }
  const seen = byOrder.get(order) ?? [];
  seen.push(slug);
  byOrder.set(order, seen);
}

// Two entries sharing an order sort by slug between themselves - a tiebreak nobody chose, and the
// same silent position the missing field produces. Reported, not silently accepted.
const tied = [...byOrder.entries()]
  .filter(([, slugs]) => slugs.length > 1)
  .map(([order, slugs]) => `${order}: ${slugs.join(", ")}`);

const failures = [];
if (missing.length) {
  failures.push(
    `no reading order: ${missing.join(", ")}\n` +
      `  Every published القصص entry carries a top-level "order". Add it where the entry is written, ` +
      `not in the bundle - the bundle is generated from the corpus and a hand-kept order drifts.`,
  );
}
if (notInteger.length) {
  failures.push(`order is not a whole number: ${notInteger.join(", ")}`);
}
if (tied.length) {
  failures.push(`two entries share an order, so their sequence falls back to slug: ${tied.join(" | ")}`);
}

if (failures.length) {
  console.error(`corpus order: ${files.length} القصص entries checked, ${failures.length} problem(s)`);
  for (const failure of failures) console.error(`  ✗ ${failure}`);
  process.exit(1);
}

const sequence = [...byOrder.keys()].sort((a, b) => a - b);
console.log(
  `corpus order: ${files.length} القصص entries checked, every one carries its order, no ties ` +
    `(orders ${sequence[0]}-${sequence[sequence.length - 1]})`,
);
