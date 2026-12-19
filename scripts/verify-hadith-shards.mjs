#!/usr/bin/env node
/**
 * Assert that the baked hadith shards serve the same rows the query serves.
 *
 * This is the check that decides whether the shard read path may ship. It runs where the
 * database is reachable - a workflow, not a laptop with no credentials - and it compares, it
 * does not eyeball:
 *
 *   for a sample of books: the shard's slice for a page (offset, limit) against the rows the
 *   query returns for that same offset and limit, and the shard's row for a hadith number
 *   against the row the query returns for that number.
 *
 * It prints one line per book with the counts, then a summary, and exits non-zero on any
 * mismatch, on a book it could not compare, or when it compared fewer books than asked for.
 * A verifier that passes by finding nothing to check is worse than no verifier.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";

const SHARD_DIR = path.join("public", "content-bundles", "hadith");
const PAGE_LIMIT = 20;
const BOOKS_TO_SAMPLE = Number(process.env.HADITH_SHARD_SAMPLE_BOOKS ?? 3);
const PAGES_PER_BOOK = Number(process.env.HADITH_SHARD_SAMPLE_PAGES ?? 3);
const NUMBERS_PER_BOOK = Number(process.env.HADITH_SHARD_SAMPLE_NUMBERS ?? 3);

// In the deploy job the verifier runs between the bake and the upload. A build that produced
// no shards is not a verification failure - the read path falls back to the query - so the job
// passes --allow-missing and this only reports it. Without the flag, a missing corpus fails:
// a verifier that quietly finds nothing to check is worse than no verifier.
const ALLOW_MISSING = process.argv.includes("--allow-missing");

const URL_BASE = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;
const COLUMNS = "hadith_number,text_ar,text_en,ref,grade_ar,grade_en";

function fail(message) {
  console.error(`[hadith-shards-verify] FAIL: ${message}`);
  process.exit(1);
}

async function readQuery(pathAndQuery) {
  const response = await fetch(`${URL_BASE.replace(/\/$/, "")}${pathAndQuery}`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("response was not an array of rows");
  return rows;
}

const asComparable = (rows) =>
  rows.map((row) => COLUMNS.split(",").map((column) => row?.[column] ?? null));

async function main() {
  if (ALLOW_MISSING && !existsSync(path.join(SHARD_DIR, "manifest.json"))) {
    console.log(
      "[hadith-shards-verify] no shards in this build; the deploy proceeds and hadith pages are served from the query",
    );
    return;
  }

  if (!URL_BASE || !KEY) {
    fail("no database configured; a verifier that cannot reach the database proves nothing");
  }

  let manifest;
  try {
    manifest = JSON.parse(await readFile(path.join(SHARD_DIR, "manifest.json"), "utf8"));
  } catch {
    if (ALLOW_MISSING) {
      console.log(
        "[hadith-shards-verify] no shards in this build; the deploy proceeds and hadith pages are served from the query",
      );
      return;
    }
    fail(`no shard manifest at ${path.join(SHARD_DIR, "manifest.json")}; run scripts/bake-hadith-shards.mjs first`);
  }

  const books = Array.isArray(manifest.books) ? manifest.books : [];
  if (!books.length) fail("the manifest lists no books");

  // Deterministic sample: the first, the middle and the last, so two runs compare the same books.
  const picked = [...new Set([
    books[0],
    books[Math.floor(books.length / 2)],
    books[books.length - 1],
  ])].slice(0, BOOKS_TO_SAMPLE);

  if (picked.length < BOOKS_TO_SAMPLE) {
    fail(`asked to sample ${BOOKS_TO_SAMPLE} books but the manifest holds only ${books.length}`);
  }

  let pagesCompared = 0;
  let pagesExpected = 0;
  let numbersCompared = 0;
  const mismatches = [];

  for (const slug of picked) {
    const bookDir = path.join(SHARD_DIR, slug);
    let index;
    try {
      index = JSON.parse(await readFile(path.join(bookDir, "index.json"), "utf8"));
    } catch {
      fail(`${slug}: the manifest lists it but its index is unreadable`);
    }
    if (!Array.isArray(index.chunks) || !index.chunks.length) {
      fail(`${slug}: index has no chunks`);
    }

    const totalPages = Math.max(1, Math.ceil(index.rows / PAGE_LIMIT));
    const pageNumbers = [...new Set([
      1,
      Math.max(1, Math.ceil(totalPages / 2)),
      totalPages,
    ])].slice(0, PAGES_PER_BOOK);

    const chunkCache = new Map();
    const chunkRows = async (file) => {
      if (!chunkCache.has(file)) {
        chunkCache.set(file, JSON.parse(await readFile(path.join(bookDir, file), "utf8")));
      }
      return chunkCache.get(file);
    };

    for (const page of pageNumbers) {
      const offset = (page - 1) * PAGE_LIMIT;
      const chunk = index.chunks.find((entry) => offset >= entry.offset && offset < entry.offset + entry.count);
      if (!chunk) {
        mismatches.push(`${slug} page ${page}: no chunk covers offset ${offset}`);
        continue;
      }
      const rows = await chunkRows(chunk.file);
      const fromShard = rows.slice(offset - chunk.offset, offset - chunk.offset + PAGE_LIMIT);
      const fromQuery = await readQuery(
        `/rest/v1/hadiths?select=${COLUMNS}&book_id=eq.${encodeURIComponent(index.id)}&published=eq.true&order=hadith_sort.asc,hadith_number.asc&offset=${offset}&limit=${PAGE_LIMIT}`,
      );
      pagesCompared += 1;
      if (JSON.stringify(asComparable(fromShard)) !== JSON.stringify(asComparable(fromQuery))) {
        const shardFirst = fromShard[0]?.hadith_number ?? "none";
        const queryFirst = fromQuery[0]?.hadith_number ?? "none";
        mismatches.push(
          `${slug} page ${page} (offset ${offset}): shard has ${fromShard.length} rows starting at ${shardFirst}, query has ${fromQuery.length} starting at ${queryFirst}`,
        );
      }
    }

    const numbers = Object.keys(index.byNumber ?? {});
    if (!numbers.length) fail(`${slug}: the index carries no hadith numbers`);
    const picks = [...new Set([
      numbers[0],
      numbers[Math.floor(numbers.length / 2)],
      numbers[numbers.length - 1],
    ])].slice(0, NUMBERS_PER_BOOK);

    for (const number of picks) {
      const chunkFile = `${index.byNumber[number]}.json`;
      const rows = await chunkRows(chunkFile);
      const fromShard = rows.find((row) => String(row?.hadith_number) === String(number));
      const fromQuery = await readQuery(
        `/rest/v1/hadiths?select=${COLUMNS}&book_id=eq.${encodeURIComponent(index.id)}&hadith_number=eq.${encodeURIComponent(number)}&published=eq.true&limit=1`,
      );
      numbersCompared += 1;
      if (!fromShard) {
        mismatches.push(`${slug} hadith ${number}: the index points at ${chunkFile} but the row is not in it`);
        continue;
      }
      if (JSON.stringify(asComparable([fromShard])) !== JSON.stringify(asComparable(fromQuery.slice(0, 1)))) {
        mismatches.push(`${slug} hadith ${number}: shard and query disagree`);
      }
    }

    console.log(
      `[hadith-shards-verify] ${slug}: ${index.rows} rows, ${pageNumbers.length} pages and ${picks.length} numbers compared`,
    );
  }

  const summary = `books sampled ${picked.length}, pages compared ${pagesCompared}, numbers compared ${numbersCompared}, mismatches ${mismatches.length}`;
  if (mismatches.length) {
    for (const line of mismatches) console.error(`[hadith-shards-verify] MISMATCH: ${line}`);
    fail(summary);
  }
  if (pagesCompared < pagesExpected) {
    fail(`${summary} - ${pagesCompared} of ${pagesExpected} pages compared, so this run does not prove the shards`);
  }
  console.log(`[hadith-shards-verify] OK: ${summary}`);
}

main().catch((error) => fail(error instanceof Error ? error.message : String(error)));
