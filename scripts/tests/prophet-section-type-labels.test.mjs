import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const labels = JSON.parse(readFileSync("src/features/prophets/section-type-labels.json", "utf8"));
assert.equal(labels.ar.israiliyyat, "الإسرائيليات");
assert.equal(labels.en.israiliyyat, "Isra'iliyyat");

const migration = readFileSync(
  "supabase/migrations/20261216000018_prophet_sections_israiliyyat_type.sql",
  "utf8",
);
assert.match(migration, /drop constraint if exists prophet_sections_section_type_check/i);
assert.match(migration, /'weak_reports'[\s\S]*'contested'[\s\S]*'israiliyyat'/);
assert.match(migration, /begin;[\s\S]*commit;/i);

console.log("Prophet section type labels and migration cover Isra'iliyyat in Arabic and English.");
