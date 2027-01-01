/**
 * One fixed, read-only production diagnostic, over the database connection the repo already holds.
 *
 * The workflow this serves could only run through the Supabase Management API, and on 2027-01-01 that
 * path answered "SUPABASE_ACCESS_TOKEN is not set on this repository" - so nobody could ask the one
 * question the migration ledger exists to answer: is this migration applied? A ledger nobody can read
 * from the pipeline is a ledger that drifts.
 *
 * SUPABASE_DB_URL is already a repository secret, used by the queue jobs. This reads through it with
 * the pg driver that is already a dependency, inside a READ ONLY transaction, and only ever runs the
 * statements in this file. Caller-supplied SQL is still refused: the catalogue is the contract.
 *
 *   tsx scripts/jobs/db-query.ts --query migration-status
 */
import { Client } from "pg";

/** The catalogue. A name that is not here is not a query, and there is no way to pass SQL in. */
const QUERIES: Record<string, string> = {
  "migration-status":
    "select version, name from supabase_migrations.schema_migrations order by version desc limit 30",
  "statement-timeout": "select current_setting('statement_timeout') as statement_timeout",
  "search-index-health":
    "select schemaname, relname, indexrelname, idx_scan, idx_tup_read, pg_size_pretty(pg_relation_size(indexrelid)) as index_size from pg_stat_user_indexes where schemaname = 'public' order by idx_scan asc, indexrelname limit 50",
};

function readQueryName(argv: string[]): string {
  const at = argv.indexOf("--query");
  const name = at >= 0 ? argv[at + 1] : undefined;
  if (!name) throw new Error("usage: db-query.ts --query <name>");
  return name;
}

async function main() {
  const name = readQueryName(process.argv.slice(2));
  const sql = QUERIES[name];
  if (!sql) {
    console.error(`[db-query] unknown fixed diagnostic query: ${name}`);
    console.error(`[db-query] known queries: ${Object.keys(QUERIES).join(", ")}`);
    process.exit(1);
  }
  const connectionString = process.env.SUPABASE_DB_URL;
  if (!connectionString) {
    console.error("[db-query] SUPABASE_DB_URL is not set on this repository.");
    process.exit(1);
  }

  const client = new Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query("begin transaction read only");
    const result = await client.query(sql);
    await client.query("commit");
    console.log(`[db-query] ${name}: ${result.rowCount ?? result.rows.length} row(s)`);
    console.log(JSON.stringify(result.rows, null, 2));
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("[db-query] failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
