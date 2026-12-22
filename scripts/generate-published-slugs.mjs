#!/usr/bin/env node
/**
 * Record the published slug of every content table, so a fallback module can be compared to the
 * rows it stands in for without a database in the Quality Gate.
 *
 * The gate has no database and the project is restricted until the cycle resets, so the comparison
 * in scripts/tests/fallback-matches-published.test.mjs reads the committed file this writes. Run
 * this where SUPABASE_DB_URL is reachable - the deploy job has it - and commit the result with the
 * content change that caused it. A stale file is the failure mode: it would let a fallback drift
 * from the rows without anything noticing, which is exactly what happened on 22 December.
 *
 *   SUPABASE_DB_URL=postgres://... node scripts/generate-published-slugs.mjs
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const target = "scripts/published-content-slugs.generated.json";

/** table -> the query whose first column is the slug, published rows only where that column exists. */
const TABLES = {
  scholars: "select slug from public.scholars where published order by slug",
  stories: "select slug from public.stories where published order by slug",
  articles: "select slug from public.articles where published order by slug",
  videos: "select slug from public.videos where published order by slug",
  duas: "select slug from public.duas where published order by slug",
  companions: "select slug from public.companions where published order by slug",
  prophets: "select slug from public.prophets where published order by slug",
  hadith_books: "select slug from public.hadith_books order by slug",
  quran_surahs: "select slug from public.quran_surahs order by id",
};

const url = process.env.SUPABASE_DB_URL;
if (!url) {
  console.error("SUPABASE_DB_URL is required: this reads the published rows, it cannot invent them");
  process.exit(1);
}

const snapshot = {};
for (const [table, query] of Object.entries(TABLES)) {
  const out = execFileSync("psql", [url, "-tA", "-c", query], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  snapshot[table] = out
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  console.log(`${table}: ${snapshot[table].length} published`);
}

writeFileSync(target, JSON.stringify(snapshot, null, 2) + "\n");
console.log(`${target} written`);
