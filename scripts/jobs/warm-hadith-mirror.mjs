#!/usr/bin/env node
/**
 * Fill the hadith D1 mirror from the bundled snapshot.
 *
 * WHY A JOB AND NOT A FALLBACK. The snapshot is nine files, 38.5 MB of characters and 36,296 rows.
 * Parsing and flattening it measured 527 ms of CPU on 2026-12-22, and that was inside a visitor's
 * request - on a request path whose entire CPU budget is a fraction of it. The fallback was the
 * outage. Here the same parse costs the same 527 ms once, in a job, and a visitor then reads one
 * indexed row.
 *
 * WHAT IT WRITES. Two tables, defined by src/lib/hadith-mirror-d1.ts:
 *   hadith_mirror_books (slug, name_ar, name_en, hadith_count, coverage_note, mirrored_at)
 *   hadith_mirror_rows  (book_slug, hadith_number, text_ar, text_en, ref, grade_ar, grade_en, mirrored_at)
 * Rows are upserted only when a mirrored payload field changes, so re-running an unchanged pack
 * does not rewrite the corpus. mirrored_at advances only when that row's payload changes.
 *
 * WARMING FOLLOWS THE RE-KEY, ALWAYS, IN THE SAME CHANGE.
 *
 * The mirror stores hadith numbers as the corpus currently numbers them. The hadith re-key
 * migration has not run yet; when it does, every number in the mirror is one numbering behind the
 * table it mirrors. That is worse than having no mirror at all, because the mirror will answer with
 * a plausible wrong hadith instead of an honest 503 - and a reader cannot tell the difference. So
 * any change that re-numbers hadiths must re-run this job in the same change, and the migration's
 * own README says so.
 *
 * A LETTERED NUMBER IS NEVER IN THIS MIRROR. hadith_mirror_rows.hadith_number is an integer, so a
 * number like 969b cannot be stored here at all - the service skips the mirror for those and reads
 * the database, which keeps the number as text. Serving the nearest integer instead would answer the
 * wrong hadith under a number that looks right.
 *
 * USAGE
 *   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/jobs/warm-hadith-mirror.mjs
 *   Add --dry-run to parse and report without writing.
 *
 * VERIFY AFTER WRITING, from the database rather than from this job's summary: count the rows and
 * the books, then read back the specific rows that mattered - abudawud 3 is the one that produced
 * the 1102 on 22 December.
 *
 * The D1 database is zikr-queue, the one the Worker binds as CACHE_DB and DB. It is named here
 * rather than discovered, because a warmer that guesses its destination is a warmer that can fill
 * the wrong database silently.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const D1_DATABASE_ID = process.env.HADITH_MIRROR_D1_ID || "148404f8-686e-49b0-bdf1-f885377c1e41";
const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || "c5e28f5162f5ab81b66d765d0f19047d";
const PACK_DIR = "public/offline-content/v1";
const DRY_RUN = process.argv.includes("--dry-run");
/** Rows per statement. Rows average about 1.1 KB, so this keeps each statement well under D1's 100 KB cap. */
// D1 refuses a statement over its own length limit with SQLITE_TOOBIG (a 400, not a partial write),
// and a hadith row is not a fixed size: Arabic text, an English translation and two grades on one
// row, and 60 of them measured long enough to be refused on 22 December. Rows are therefore packed
// until the statement is near a byte budget rather than counted, and the budget is measured in UTF-8
// bytes because Arabic is two bytes a character.
const MAX_STATEMENT_BYTES = 50000;

const SCHEMA = [
  `create table if not exists hadith_mirror_books (
     slug text primary key,
     name_ar text not null,
     name_en text,
     hadith_count integer,
     coverage_note text,
     mirrored_at integer not null
   )`,
  `create table if not exists hadith_mirror_rows (
     book_slug text not null,
     hadith_number integer not null,
     text_ar text not null,
     text_en text,
     ref text,
     grade_ar text,
     grade_en text,
     mirrored_at integer not null,
     primary key (book_slug, hadith_number)
   )`,
];

function sqlString(value) {
  if (value === null || value === undefined) return "null";
  return `'${String(value).replace(/'/g, "''")}'`;
}

function sqlNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? String(Math.trunc(n)) : "null";
}

async function runSql(sql) {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/d1/database/${D1_DATABASE_ID}/query`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ sql }),
    },
  );
  const body = await response.json();
  if (!response.ok || !body.success) {
    throw new Error(`D1 refused a statement (${response.status}): ${JSON.stringify(body.errors ?? body).slice(0, 400)}`);
  }
  return body.result;
}

async function main() {
  if (!DRY_RUN && !process.env.CLOUDFLARE_API_TOKEN) {
    console.error("warm-hadith-mirror: CLOUDFLARE_API_TOKEN is required (or pass --dry-run)");
    process.exit(1);
  }
  const startedAt = Date.now();
  const books = JSON.parse(readFileSync(join(PACK_DIR, "hadith_books.json"), "utf8"));
  const manifest = JSON.parse(readFileSync(join(PACK_DIR, "manifest.json"), "utf8"));
  const datasets = Object.entries(manifest.datasets ?? {})
    .filter(([name, definition]) => name.startsWith("hadith_") && name !== "hadith_books" && definition)
    .map(([name, definition]) => ({ name, path: String(definition.path).replace(/^\//, "") }));
  // book_id -> slug, so a row lands under the slug the app asks for rather than the file's name.
  if (!datasets.length) {
    console.error("warm-hadith-mirror: the pack manifest declares no per-book hadith datasets");
    process.exit(1);
  }

  const now = Date.now();
  let rowCount = 0;
  const statements = [...SCHEMA];
  for (const book of books) {
    statements.push(
      `insert into hadith_mirror_books (slug, name_ar, name_en, hadith_count, coverage_note, mirrored_at) values (` +
        `${sqlString(book.slug)}, ${sqlString(book.name_ar)}, ${sqlString(book.name_en ?? null)}, ` +
        `${sqlNumber(book.hadith_count ?? null)}, ${sqlString(book.coverage_note ?? null)}, ${now}) ` +
        `on conflict(slug) do update set name_ar = excluded.name_ar, name_en = excluded.name_en, ` +
        `hadith_count = excluded.hadith_count, coverage_note = excluded.coverage_note, mirrored_at = excluded.mirrored_at ` +
        `where hadith_mirror_books.name_ar is not excluded.name_ar ` +
        `or hadith_mirror_books.name_en is not excluded.name_en ` +
        `or hadith_mirror_books.hadith_count is not excluded.hadith_count ` +
        `or hadith_mirror_books.coverage_note is not excluded.coverage_note`,
    );
  }

  // A single book per invocation, for a run that has to finish inside a shell's own timeout: the
  // upsert makes a repeated invocation safe, and the whole corpus takes longer than one call allows.
  const onlyArg = process.argv.find((arg) => arg.startsWith("--only="));
  const only = onlyArg ? new Set(onlyArg.slice("--only=".length).split(",").map((s) => s.trim()).filter(Boolean)) : null;

  for (const dataset of datasets) {
    // The manifest's paths are repo-relative and already carry offline-content/v1.
    const rows = JSON.parse(readFileSync(join("public", dataset.path), "utf8"));
    const book = books.find((entry) => entry.id && rows[0] && rows[0].book_id === entry.id);
    const slug = book?.slug ?? dataset.name.replace(/^hadith_/, "");
    if (only && !only.has(slug)) continue;
    const published = rows.filter((row) => row.published === true && row.text_ar);
    const head =
      "insert into hadith_mirror_rows (book_slug, hadith_number, text_ar, text_en, ref, grade_ar, grade_en, mirrored_at) values ";
    const tail =
      " on conflict(book_slug, hadith_number) do update set text_ar = excluded.text_ar, text_en = excluded.text_en, " +
      "ref = excluded.ref, grade_ar = excluded.grade_ar, grade_en = excluded.grade_en, mirrored_at = excluded.mirrored_at " +
      "where hadith_mirror_rows.text_ar is not excluded.text_ar " +
      "or hadith_mirror_rows.text_en is not excluded.text_en " +
      "or hadith_mirror_rows.ref is not excluded.ref " +
      "or hadith_mirror_rows.grade_ar is not excluded.grade_ar " +
      "or hadith_mirror_rows.grade_en is not excluded.grade_en";
    let packed = [];
    let packedBytes = Buffer.byteLength(head + tail, "utf8");
    const flush = () => {
      if (!packed.length) return;
      statements.push(head + packed.join(", ") + tail);
      rowCount += packed.length;
      packed = [];
      packedBytes = Buffer.byteLength(head + tail, "utf8");
    };
    for (const row of published) {
      const tuple =
        `(${sqlString(slug)}, ${sqlNumber(row.hadith_number)}, ${sqlString(row.text_ar)}, ` +
        `${sqlString(row.text_en ?? null)}, ${sqlString(row.ref ?? null)}, ` +
        `${sqlString(row.grade_ar ?? null)}, ${sqlString(row.grade_en ?? null)}, ${now})`;
      const tupleBytes = Buffer.byteLength(tuple, "utf8") + 2;
      if (packed.length && packedBytes + tupleBytes > MAX_STATEMENT_BYTES) flush();
      packed.push(tuple);
      packedBytes += tupleBytes;
    }
    flush();
    console.log(`  ${slug}: ${published.length} published rows`);
  }

  console.log(
    `warm-hadith-mirror: ${books.length} books, ${rowCount} rows, ${statements.length} statements` +
      (DRY_RUN ? " (dry run, nothing written)" : ""),
  );
  if (DRY_RUN) return;

  const longest = statements.reduce((max, statement) => Math.max(max, Buffer.byteLength(statement, "utf8")), 0);
  console.log(`warm-hadith-mirror: largest statement ${longest} bytes (the D1 limit is 100 KB)`);
  for (const [index, statement] of statements.entries()) {
    await runSql(statement);
    if (index % 50 === 0) console.log(`  wrote ${index + 1}/${statements.length}`);
  }
  const check = await runSql("select count(*) as rows, count(distinct book_slug) as books from hadith_mirror_rows");
  console.log(`warm-hadith-mirror: done in ${Math.round((Date.now() - startedAt) / 1000)}s - ${JSON.stringify(check?.[0]?.results ?? check)}`);
}

await main();
