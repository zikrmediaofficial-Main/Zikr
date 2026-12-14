#!/usr/bin/env node
/**
 * Dumps the project's database data (not just migrations) into a snapshot dir.
 *
 *   SUPABASE_ACCESS_TOKEN=... node scripts/backup/dump-db.mjs <project-ref> <out dir>
 *
 * Personal data is left out on purpose: auth users, profiles, plans, progress,
 * sessions, contact messages and anything else that belongs to a person. The
 * manifest records every excluded table with the reason.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const ref = process.argv[2];
const outDir = process.argv[3];
const token = process.env.SUPABASE_ACCESS_TOKEN ?? "";
if (!ref || !outDir) throw new Error("usage: dump-db.mjs <project-ref> <out dir>");
if (!token) throw new Error("SUPABASE_ACCESS_TOKEN is required");

const EXCLUDED = [
  [/^auth/i, "auth schema: credentials and sessions"],
  [/^profiles$/, "personal identity"],
  [/progress/i, "per-user progress"],
  [/^user_/i, "per-user rows"],
  [/session/i, "sessions"],
  [/token/i, "tokens"],
  [/^contact/i, "contact form messages from people"],
  [/message/i, "messages from people"],
  [/subscription/i, "push subscriptions"],
  [/^admin/i, "admin accounts and audit"],
  [/audit/i, "audit trail with personal identifiers"],
  [/rate_limit/i, "abuse counters keyed by person"],
  [/^storage/i, "storage metadata points at private objects"],
];
const ROW_CAP = 50000;

const query = async (sql) => {
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  });
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  return response.json();
};

const tables = (await query(
  "select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1",
)).map((row) => row.table_name);

const columns = await query(
  "select table_name, column_name, data_type, is_nullable from information_schema.columns where table_schema='public' order by table_name, ordinal_position",
);

await mkdir(path.join(outDir, "db"), { recursive: true });
await writeFile(path.join(outDir, "db", "schema.json"), `${JSON.stringify(columns, null, 2)}\n`, "utf8");

const dumped = [];
const skipped = [];
for (const table of tables) {
  const rule = EXCLUDED.find(([re]) => re.test(table));
  if (rule) {
    skipped.push({ table, reason: rule[1] });
    continue;
  }
  try {
    const rows = await query(`select * from public."${table}" limit ${ROW_CAP}`);
    await writeFile(path.join(outDir, "db", `${table}.json`), `${JSON.stringify(rows)}\n`, "utf8");
    dumped.push({ table, rows: rows.length });
  } catch (error) {
    skipped.push({ table, reason: `dump failed: ${String(error.message).slice(0, 120)}` });
  }
}

await writeFile(
  path.join(outDir, "db", "manifest.json"),
  `${JSON.stringify(
    {
      project_ref: ref,
      dumped_at: new Date().toISOString(),
      row_cap: ROW_CAP,
      tables_dumped: dumped.length,
      rows_total: dumped.reduce((sum, row) => sum + row.rows, 0),
      dumped,
      excluded: skipped,
      excluded_policy:
        "No auth users, credentials, personal profiles, per-user progress, sessions, tokens, messages from people, push subscriptions, admin or audit rows, or storage metadata. The point is to rebuild the content, not to copy people's data.",
    },
    null,
    2,
  )}\n`,
  "utf8",
);
console.log(JSON.stringify({ tables: dumped.length, rows: dumped.reduce((sum, row) => sum + row.rows, 0), excluded: skipped.length }));
