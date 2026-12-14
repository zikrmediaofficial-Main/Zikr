import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// A book that only holds part of its collection must say so on the page. Without a
// note the page reads as a complete collection and the visitor is misled, which is
// exactly what happened when the count field carried the source total while the
// table held a fraction of the rows.

const root = join(import.meta.dirname, "..", "..");

function read(relative) {
  return readFileSync(join(root, relative), "utf8");
}

const migrationDir = join(root, "supabase", "migrations");
const coverageMigrations = readdirSync(migrationDir).filter(
  (name) => name.endsWith(".sql") && read(join("supabase", "migrations", name)).includes("coverage_note"),
);
assert.ok(
  coverageMigrations.length > 0,
  "a migration must add hadith_books.coverage_note",
);
const migrationSql = read(join("supabase", "migrations", coverageMigrations[0]));
assert.match(migrationSql, /alter table public\.hadith_books add column if not exists coverage_note text/i);
assert.match(
  migrationSql,
  /update public\.hadith_books[\s\S]*where slug in \('ahmad', 'darimi'\)/i,
  "the partial books must carry the note in the same migration",
);

const service = read("src/features/hadith/services/hadith.ts");
assert.match(
  service,
  /coverage_note/,
  "the hadith service must read coverage_note from the book row",
);

const bookPage = read("src/app/(ar)/hadith/[book]/page.tsx");
assert.match(
  bookPage,
  /coverageNote/,
  "the Arabic book page must render the coverage note",
);

const englishBookPage = read("src/app/en/hadith/[book]/page.tsx");
assert.match(
  englishBookPage,
  /import ArabicPage from "@\/app\/\(ar\)\/hadith\/\[book\]\/page"/,
  "the English book page must keep delegating to the Arabic page that renders the note",
);

console.log("Hadith coverage note contract passed.");
