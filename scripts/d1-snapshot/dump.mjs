#!/usr/bin/env node
/**
 * Snapshot the tables behind the admin panel's common reads, as SQL for D1.
 *
 * Supabase REST answers today and returns 402 from 21 December for sixteen days. A copy taken
 * while it answers is the only insurance that survives a broken deploy pipeline: if the copy is
 * not made first, no amount of read-path work helps, because there will be nothing to read.
 *
 * Read-only against Supabase (the service key is used for the read and never printed). Writes one
 * .sql file per table plus a manifest of counts, so the load can be checked table by table rather
 * than trusted as a whole.
 *
 * Types: inferred per column from the rows, because PostgREST does not hand out DDL. number ->
 * INTEGER/REAL, boolean -> INTEGER, object/array -> TEXT holding JSON, everything else TEXT.
 * SQLite is dynamically typed, so a TEXT column still compares and orders as text; the reader
 * casts. That is a deliberate simplification for a snapshot, not a schema mirror.
 */
import { mkdirSync, writeFileSync } from "node:fs";

const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const OUT = process.env.SNAPSHOT_DIR ?? "/tmp/snapshot";

// The eleven read shapes that appear on ten or more admin pages, plus the two the shell makes on
// every page. In table terms that is ten tables, and they are what makes every admin page render.
const TABLES = [
  "admin_settings",
  "content_library",
  "articles",
  "duas",
  "hadiths",
  "stories",
  "videos",
  "video_categories",
  "admin_audit_events",
  "quran_surahs",
];

const PAGE = 500;

function q(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  if (typeof value === "boolean") return value ? "1" : "0";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return "'" + text.replace(/'/g, "''") + "'";
}

function columnType(values) {
  const sample = values.find((v) => v !== null && v !== undefined);
  if (sample === undefined) return "TEXT";
  if (typeof sample === "number") return Number.isInteger(sample) ? "INTEGER" : "REAL";
  if (typeof sample === "boolean") return "INTEGER";
  return "TEXT";
}

async function fetchAll(table) {
  const rows = [];
  // Keyset-free paging with an explicit order: `select=*` with no order let Postgres scan the whole
  // table for the first page, and hadiths answered 57014 (statement timeout) in the first run. An
  // ordered limit/offset walks an index instead, and each page is a query the database can finish.
  for (let offset = 0; ; offset += PAGE) {
    const response = await fetch(
      `${SUPABASE_URL}/rest/v1/${table}?select=*&order=id.asc&limit=${PAGE}&offset=${offset}`,
      { headers: { apikey: KEY, Authorization: `Bearer ${KEY}` } },
    );
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`${table}: http ${response.status} ${body.slice(0, 200)}`);
    }
    const page = await response.json();
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

mkdirSync(OUT, { recursive: true });
if (!SUPABASE_URL || !KEY) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are both required");
  process.exit(1);
}

const manifest = [];
for (const table of TABLES) {
  try {
    const rows = await fetchAll(table);
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))].sort();
    const types = Object.fromEntries(columns.map((c) => [c, columnType(rows.map((r) => r[c]))]));
    // Cleared first, so a re-run replaces the copy instead of doubling it: a duplicated snapshot
    // still passes a count check against nothing and reads as data.
    const lines = [
      `CREATE TABLE IF NOT EXISTS "${table}" (${columns.map((c) => `"${c}" ${types[c]}`).join(", ")});`,
      `DELETE FROM "${table}";`,
    ];
    for (const row of rows) {
      lines.push(`INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(", ")}) VALUES (${columns.map((c) => q(row[c])).join(", ")});`);
    }
    writeFileSync(`${OUT}/${table}.sql`, lines.join("\n") + "\n");
    manifest.push({ table, rows: rows.length, columns: columns.length, types });
    console.log(`[snapshot] ${table}: ${rows.length} row(s), ${columns.length} column(s)`);
  } catch (error) {
    manifest.push({ table, error: String(error && error.message ? error.message : error).slice(0, 300) });
    console.log(`[snapshot] ${table}: FAILED ${error && error.message ? error.message : error}`);
  }
}
writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ takenAt: new Date().toISOString(), tables: manifest }, null, 2));
const failed = manifest.filter((m) => m.error);
console.log(`[snapshot] ${manifest.length - failed.length} of ${manifest.length} table(s) written to ${OUT}`);
if (failed.length) process.exit(1);
