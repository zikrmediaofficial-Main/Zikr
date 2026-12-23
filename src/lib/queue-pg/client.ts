/**
 * The factory's own path to Postgres.
 *
 * The gateway Worker existed for one reason: GitHub Actions cannot hold a D1 binding, so the queue
 * needed an HTTP route to reach the database. With the backend being Postgres, that reason is gone -
 * the runner can open the connection itself, exactly as psql does - so the Worker leaves the
 * factory's path entirely. The route stays in the repo for the admin and as the D1 fallback.
 *
 * This module is Node-only and is imported dynamically, so it never enters a Worker bundle.
 *
 * CONNECTION. SUPABASE_DB_URL (the runner-side secret the daily resource workflow already uses), in
 * pooler form: aws-0-eu-west-2.pooler.supabase.com. Two pooler modes exist and the difference
 * matters:
 *   - 6543 is transaction pooling: a connection is returned to the pool after every statement, so a
 *     named prepared statement cannot survive between statements. node-postgres sends Parse/Bind/
 *     Execute with an UNNAMED statement unless a caller passes `name`, and this module never does -
 *     so 6543 is safe here and is the mode that supports the most concurrent workers.
 *   - 5432 is session pooling: prepared statements survive, but each client holds a server
 *     connection for its lifetime, which is the mode that runs out first under load.
 * We use 6543 and never name a statement. If a future caller wants named statements, it must move
 * to 5432 rather than discover this intermittently.
 */
// pg is CommonJS: a named import of Pool fails under ESM resolution ("does not provide an export
// named 'Pool'"), which is how the runner loads this module. The default import plus destructure is
// the form that works in both.
import pg from 'pg';
import type { Pool as PgPool } from 'pg';
const { Pool, types } = pg;
import { QUEUE_TABLES } from '../queue-gateway/schema';
import { isoFromPostgresTimestamp, toPostgresArray } from './values';
import {
  buildDelete,
  buildInsert,
  buildSelect,
  buildUpdate,
  parsePath,
  toPostgresParams,
} from '../queue-gateway/postgrest';

let pool: PgPool | null = null;

function connectionString(): string {
  const url = (process.env.SUPABASE_DB_URL ?? '').trim();
  if (!url) throw new Error('SUPABASE_DB_URL is not configured for the queue Postgres path.');
  return url;
}

function getPool(): PgPool {
  if (pool) return pool;
  pool = new Pool({
    connectionString: connectionString(),
    ssl: { rejectUnauthorized: false },
    max: 4,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000,
  });
  // A pool-level error handler keeps an idle-client failure from taking the process down mid-run.
  pool.on('error', (error: Error) => console.error('[queue-pg] idle client error:', error.message));
  return pool;
}

export async function closeQueuePool(): Promise<void> {
  if (!pool) return;
  const current = pool;
  pool = null;
  await current.end().catch(() => undefined);
}

// 1184 timestamptz, 1114 timestamp, 1082 date.
types.setTypeParser(1184, (value: string) => isoFromPostgresTimestamp(value));
types.setTypeParser(1114, (value: string) => isoFromPostgresTimestamp(value));
// A date column stays the date PostgREST returns - 'YYYY-MM-DD' - and is not turned into a Date.
// Callers build keys out of these values (the slot scheduler's dispatch key is slot id plus slot
// date), and a Date serialised to '2026-12-23T00:00:00.000Z' is a different string from the
// '2026-12-23' the same row carries everywhere else: the key stops matching, and the scheduler
// re-dispatches a slot it has already dispatched.
types.setTypeParser(1082, (value: string) => value);

/**
 * Every caller in this codebase compares timestamps as ISO strings (the row-version claim, the due
 * window, the ordering). Text parsers above cover the columns; this is the fallback for a Date that
 * reaches here from anywhere else.
 */
function normaliseValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  return value;
}

function normaliseRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) out[key] = normaliseValue(value);
  return out;
}

function toStorageRow(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const columns = QUEUE_TABLES[table]?.columns ?? {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    const kind = columns[key];
    if (kind === 'array') {
      // A text[] column takes a Postgres array literal, not JSON: sending `[]` fails with
      // `malformed array literal: "[]"`, which is how every skipped-branch record was lost.
      // node-postgres formats a real array itself, so hand it one.
      out[key] = toPostgresArray(value);
    } else if (kind === 'json') {
      out[key] = typeof value === 'string' ? value : JSON.stringify(value);
    } else out[key] = value;
  }
  return out;
}

type QueueInit = { method?: string; headers?: Record<string, string>; body?: string | null };

/** Run one PostgREST-shaped call against Postgres and return rows in the shape callers expect. */
export async function pgRequest<T>(path: string, init?: QueueInit): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  const query = parsePath(path, 'postgres');
  if (!(query.table in QUEUE_TABLES)) {
    throw new Error(`Supabase REST 400: table ${query.table} is not in the queue boundary`);
  }

  const preferHeader = init?.headers?.Prefer ?? init?.headers?.prefer ?? '';
  const wantsRepresentation = /return=representation/i.test(preferHeader);
  const upsert = /resolution=merge-duplicates/i.test(preferHeader) || query.onConflict.length > 0;
  // merge wins when a caller sends both, because it is the one that writes something.
  const ignoreDuplicates = !upsert && /resolution=ignore-duplicates/i.test(preferHeader);

  const client = getPool();
  let sql: string;
  let params: unknown[];

  if (method === 'GET' || method === 'HEAD') {
    const built = buildSelect(query);
    sql = built.sql;
    params = built.params;
  } else if (method === 'POST') {
    const body = typeof init?.body === 'string' && init.body.trim() ? JSON.parse(init.body) : null;
    const rows = (Array.isArray(body) ? body : [body]).filter(Boolean) as Record<string, unknown>[];
    if (rows.length === 0) throw new Error('Supabase REST 400: empty insert');
    const built = buildInsert(query, rows.map((row) => toStorageRow(query.table, row)), QUEUE_TABLES[query.table].primaryKey, upsert, ignoreDuplicates);
    sql = built.sql;
    params = built.params;
  } else if (method === 'PATCH') {
    const body = typeof init?.body === 'string' && init.body.trim() ? JSON.parse(init.body) : {};
    const built = buildUpdate(query, toStorageRow(query.table, body as Record<string, unknown>));
    sql = built.sql;
    params = built.params;
  } else if (method === 'DELETE') {
    const built = buildDelete(query);
    sql = built.sql;
    params = built.params;
  } else {
    throw new Error(`Supabase REST 405: method ${method} is not supported`);
  }

  const result = await client.query(toPostgresParams(sql), params);
  const rows = (result.rows ?? []).map(normaliseRow);
  if (method !== 'GET' && method !== 'HEAD' && !wantsRepresentation) return undefined as T;
  return rows as T;
}

/** Exact row count for the boundary tables, the Postgres equivalent of Prefer: count=exact. */
export async function pgExactCount(table: string): Promise<number> {
  if (!(table in QUEUE_TABLES)) throw new Error(`Supabase REST 400: table ${table} is not in the queue boundary`);
  const result = await getPool().query(`SELECT count(*)::bigint AS n FROM "${table}"`);
  return Number(result.rows[0]?.n ?? 0);
}
