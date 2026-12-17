/**
 * The source note follows the book's own rows, and licence names travel only where they belong.
 *
 * The defect this guards: every book page rendered one sentence naming Open-Hadith-Data under ODbL
 * and DbCL, while 35,301 of 36,370 rows carry a hadith-api ref citing sunnah.com and four of the
 * nine books hold no Open-Hadith-Data rows at all. So the page credited a source those books never
 * had, and carried licence names over text they were never attached to.
 *
 * The property, asserted here rather than the wording: a book's note names the sources its own
 * stored `source` line names, and the licence names appear in the note if and only if that line
 * names Open-Hadith-Data. Nothing here pins a sentence, so the note can be reworded without this
 * test failing - only a note that stops following the data can.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  hadithSourceNoteText,
  hasOpenHadithData,
} from "../../src/features/hadith/components/hadith-source-note-text";

const root = join(import.meta.dirname, "..", "..");
const migrationDir = join(root, "supabase", "migrations");

const sourceMigrations = readdirSync(migrationDir).filter(
  (name) => name.endsWith(".sql") && /update public\.hadith_books[\s\S]*set source/i.test(readFileSync(join(migrationDir, name), "utf8")),
);
assert.ok(
  sourceMigrations.length > 0,
  "a migration must set hadith_books.source from the rows each book holds",
);

/** slug -> the source line the migration writes for it. */
const sourcesBySlug = new Map<string, string>();
for (const name of sourceMigrations) {
  const sql = readFileSync(join(migrationDir, name), "utf8");
  const updates = sql.matchAll(/update public\.hadith_books\s+set source = '([^']+)'\s+where slug in \(([^)]+)\)/gi);
  for (const [, source, slugList] of updates) {
    for (const raw of slugList.split(",")) {
      const slug = raw.trim().replace(/^'|'$/g, "");
      if (slug) sourcesBySlug.set(slug, source);
    }
  }
}

assert.ok(sourcesBySlug.size >= 9, `every book must have a source line, found ${sourcesBySlug.size}`);

const LICENCE_NAMES = ["ODbL", "DbCL"];
const OPEN_HADITH_DATA_BOOKS = ["muslim", "nasai", "muwatta", "darimi", "ahmad"];
const NO_OPEN_HADITH_DATA_BOOKS = ["bukhari", "tirmidhi", "ibnmajah", "abudawud"];

for (const locale of ["ar", "en"]) {
  for (const [slug, source] of sourcesBySlug) {
    const text = hadithSourceNoteText({ locale, source });

    // The note carries the book's own line, and names every source that line names - no more.
    assert.ok(text.includes(source), `${slug}: the note must carry the book's own source line`);
    for (const named of source.split(",").map((part) => part.trim()).filter(Boolean)) {
      assert.ok(text.includes(named), `${slug}: the note must name ${named}, got ${text}`);
    }

    // The licence names follow the rows, not the site.
    for (const licence of LICENCE_NAMES) {
      assert.equal(
        text.includes(licence),
        hasOpenHadithData(source),
        `${slug}: ${licence} must appear in the note exactly when the book holds Open-Hadith-Data rows`,
      );
    }
    if (hasOpenHadithData(source)) {
      assert.ok(text.includes("Open-Hadith-Data"), `${slug}: an Open-Hadith-Data book must name it`);
    }
  }
}

for (const slug of OPEN_HADITH_DATA_BOOKS) {
  assert.ok(hasOpenHadithData(sourcesBySlug.get(slug)), `${slug} holds Open-Hadith-Data rows and must say so`);
}
for (const slug of NO_OPEN_HADITH_DATA_BOOKS) {
  assert.ok(!hasOpenHadithData(sourcesBySlug.get(slug)), `${slug} holds none, so its source must not name it`);
}

// A fallback page has no book row. It may name both provenances; it may not assert a licence.
for (const locale of ["ar", "en"]) {
  for (const source of [undefined, null, "", "   "]) {
    const text = hadithSourceNoteText({ locale, source: source as string | null | undefined });
    assert.ok(text.includes("hadith-api"), `a fallback page must still name hadith-api (${locale})`);
    for (const licence of LICENCE_NAMES) {
      assert.ok(!text.includes(licence), `a fallback page must not assert ${licence}: ${text}`);
    }
  }
}

// The rule reads the data, not a list: a book whose source names only Open-Hadith-Data still gets
// the licence names, and one that names neither gets neither.
const ohdOnly = hadithSourceNoteText({ locale: "en", source: "Open-Hadith-Data" });
assert.ok(ohdOnly.includes("ODbL") && ohdOnly.includes("DbCL"), "the licence names follow the source line");

console.log(`hadith-source-note-text: ok (${sourcesBySlug.size} books, ${OPEN_HADITH_DATA_BOOKS.length} with Open-Hadith-Data)`);
