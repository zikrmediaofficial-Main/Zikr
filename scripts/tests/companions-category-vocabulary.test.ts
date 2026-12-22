/**
 * One vocabulary for the companions section, in both places it is written.
 *
 * The category column was normalised to six slugs on 2026-12-17
 * (supabase/migrations/20261217190000_companions_one_category_vocabulary.sql), but the static
 * fallback in services/companions.ts kept holding Arabic labels, so «السابقون إلى الإسلام» in the
 * code and `sabiqun` in the table were the same category written twice with nothing comparing them.
 * This asserts the two agree, against the exported catalogue rather than against a second copy of
 * the list: a value that appears twice gets a test that the two agree.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const { CATEGORY_LABELS } = await import("../../src/features/companions/utils/companions");
const { STATIC_COMPANION_CATEGORIES } = await import(
  "../../src/features/companions/services/companions"
);

const catalogue: Array<{ slug: string; name_ar: string; category: string | null }> = JSON.parse(
  readFileSync(
    path.join(process.cwd(), "public/offline-content/v1/companions.json"),
    "utf8",
  ),
);

const known = new Set(Object.keys(CATEGORY_LABELS));

test("every static category is a slug the label map knows", () => {
  for (const [name, category] of Object.entries(STATIC_COMPANION_CATEGORIES as Record<string, string>)) {
    assert.ok(
      known.has(category),
      `${name} carries "${category}", which is not one of ${[...known].join(", ")}`,
    );
  }
});

test("every category the catalogue actually holds is a slug the label map knows", () => {
  assert.ok(catalogue.length > 0, "the offline catalogue is empty");
  for (const row of catalogue) {
    if (row.category === null) continue;
    assert.ok(
      known.has(row.category),
      `${row.slug} carries "${row.category}", which is not one of ${[...known].join(", ")}`,
    );
  }
});

test("a companion with a row carries the category the row carries", () => {
  // A static-only companion (أبو هريرة, سلمان, سعد) has no row yet, so only the slugs check applies
  // to it. Where a row exists, the two must agree exactly - not merely be valid slugs.
  const byName = new Map(catalogue.map((row) => [row.name_ar, row.category]));
  for (const [name, category] of Object.entries(STATIC_COMPANION_CATEGORIES as Record<string, string>)) {
    if (!byName.has(name)) continue;
    assert.equal(
      category,
      byName.get(name),
      `${name} is filed under "${category}" in the fallback and "${byName.get(name)}" in the catalogue`,
    );
  }
});
