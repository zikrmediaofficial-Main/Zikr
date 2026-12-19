#!/usr/bin/env node
/**
 * Bake the hadith corpus into per-book chunks the Worker can read as static assets.
 *
 * The single biggest statement on the database is the hadith page query: one row per call,
 * 70,586 calls in five days, which is a crawler walking the 36,370 individual hadith pages.
 * The rows do not change between publishes, so the read does not have to be a database read.
 *
 * The corpus is about 61 MB at 1,758 bytes a row for the six columns the page renders, and
 * Cloudflare's static-asset ceiling is 25 MiB per file, so it is sharded inside a book: 500
 * rows a chunk, an index per book that maps a chunk's row range and every hadith number in it
 * to its file. A page number resolves by offset, a hadith number resolves by the map, and
 * neither has to load a book.
 *
 * The ordering is the query's ordering - hadith_sort.asc,hadith_number.asc - so the slice for
 * offset N is the row the query returns for offset N. scripts/verify-hadith-shards.mjs asserts
 * that against the database for a sample of books; this script only writes.
 *
 * Refuses to run without a database, and says so, because a shard set written from nothing is
 * a corpus that renders empty pages. In a build with no database it exits 0 and writes nothing,
 * so the committed shards keep serving.
 */
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const PAGE_SIZE = 1000;
const CHUNK_ROWS = 500;
const ATTEMPTS = 3;
const RETRY_DELAY_MS = 4000;
const OUT_DIR = path.join("public", "content-bundles", "hadith");
const TMP_DIR = path.join("public", "content-bundles", "hadith.tmp");
// Only the deploy sets this. A pull request or a gate build must not spend the database's
// allowance on a corpus it is not going to ship - the same rule that took the catalogue read
// out of CI after the 18 December disk IO depletion.
const SOURCE = process.env.HADITH_SHARDS_SOURCE === "live" ? "live" : "committed";
const COLUMNS = "hadith_number,text_ar,text_en,ref,grade_ar,grade_en";

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function refuse(message) {
  console.error(`[hadith-shards] ${message}`);
  process.exit(1);
}

async function readRows(pathAndQuery) {
  let lastError = null;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(`${URL_BASE.replace(/\/$/, "")}${pathAndQuery}`, {
        headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Accept: "application/json" },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
      }
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("response was not an array of rows");
      return rows;
    } catch (error) {
      lastError = error;
      if (attempt < ATTEMPTS) await wait(RETRY_DELAY_MS * attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("read failed");
}

async function main() {
  if (SOURCE !== "live") {
    console.log("[hadith-shards] not the live source (HADITH_SHARDS_SOURCE=live); no shards are baked in this build");
    return;
  }
  if (!URL_BASE || !KEY) {
    console.log(
      "[hadith-shards] no database configured (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY); the deploy will serve hadith pages from the query",
    );
    return;
  }

  const books = await readRows(
    "/rest/v1/hadith_books?select=id,slug,name_ar,name_en,hadith_count&order=slug.asc",
  );
  if (!books.length) refuse("the books table returned nothing; a shard set built from it would render empty pages");

  let totalRows = 0;
  let totalBytes = 0;
  let totalChunks = 0;
  const written = new Set();

  for (const book of books) {
    if (!book?.id || !book?.slug) continue;
    const slug = String(book.slug);
    const rows = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const page = await readRows(
        `/rest/v1/hadiths?select=${COLUMNS}&book_id=eq.${encodeURIComponent(book.id)}&published=eq.true&order=hadith_sort.asc,hadith_number.asc&offset=${offset}&limit=${PAGE_SIZE}`,
      );
      rows.push(...page);
      if (page.length < PAGE_SIZE) break;
    }

    // A book with no published rows keeps no directory: the read path falls back to the
    // query for it rather than serving an empty page from a stale shard.
    if (!rows.length) continue;

    const bookDir = path.join(TMP_DIR, slug);
    await mkdir(bookDir, { recursive: true });
    const chunks = [];
    const byNumber = {};

    for (let start = 0, index = 0; start < rows.length; start += CHUNK_ROWS, index += 1) {
      const slice = rows.slice(start, start + CHUNK_ROWS);
      const file = `${index}.json`;
      const body = JSON.stringify(slice);
      await writeFile(path.join(bookDir, file), body);
      totalBytes += Buffer.byteLength(body);
      totalChunks += 1;
      chunks.push({
        file,
        offset: start,
        count: slice.length,
        firstNumber: String(slice[0]?.hadith_number ?? ""),
        lastNumber: String(slice[slice.length - 1]?.hadith_number ?? ""),
      });
      for (const row of slice) {
        if (row?.hadith_number !== undefined && row?.hadith_number !== null) {
          byNumber[String(row.hadith_number)] = index;
        }
      }
    }

    const index = {
      slug,
      id: String(book.id),
      nameAr: book.name_ar ?? null,
      nameEn: book.name_en ?? null,
      declaredCount: typeof book.hadith_count === "number" ? book.hadith_count : null,
      rows: rows.length,
      chunkRows: CHUNK_ROWS,
      order: "hadith_sort.asc,hadith_number.asc",
      columns: COLUMNS,
      chunks,
      byNumber,
    };
    const indexBody = JSON.stringify(index);
    await writeFile(path.join(bookDir, "index.json"), indexBody);
    totalBytes += Buffer.byteLength(indexBody);
    written.add(slug);
    totalRows += rows.length;
    console.log(`[hadith-shards] ${slug}: ${rows.length} rows in ${chunks.length} chunks`);
  }

  await writeFile(
    path.join(TMP_DIR, "manifest.json"),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        chunkRows: CHUNK_ROWS,
        columns: COLUMNS,
        order: "hadith_sort.asc,hadith_number.asc",
        books: [...written].sort(),
        rows: totalRows,
        chunks: totalChunks,
        bytes: totalBytes,
      },
      null,
      2,
    ),
  );

  // Swap the whole set in at once: a bake that failed halfway must not leave half a corpus
  // behind, because a book with no shard and a book with a stale shard look the same to the
  // read path.
  await rm(OUT_DIR, { recursive: true, force: true });
  await rename(TMP_DIR, OUT_DIR);

  console.log(
    `[hadith-shards] ${written.size} books, ${totalRows} rows, ${totalChunks} chunks, ${(totalBytes / 1048576).toFixed(1)} MB`,
  );
}

main().catch(async (error) => {
  // A failed bake is not a failed deploy. The shards are an optimisation, the query still
  // answers, so this says what happened, removes the partial set and lets the build continue.
  console.error(
    "[hadith-shards] the bake did not finish, so this deploy serves hadith pages from the query:",
    error instanceof Error ? error.message : error,
  );
  await rm(TMP_DIR, { recursive: true, force: true }).catch(() => {});
  process.exit(0);
});
