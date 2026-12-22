/**
 * The queue gateway: one authenticated route that speaks the same PostgREST shape the factory
 * already speaks, over the D1 binding.
 *
 * Why a route on the Worker rather than the D1 REST API from the runner: the admin pages run
 * inside this same Worker, so they reach D1 with no HTTP hop and no second credential, and the
 * state machine has exactly one place to live. The runner gets one shared secret and one URL.
 *
 * Why the boundary is a list here: a table that is not in QUEUE_TABLES is refused by name. That
 * is the mechanism that turns "a writer we forgot" from a silent success against a table nobody
 * moved into a loud 400 with the table in the message.
 */
import { QUEUE_TABLES, READ_ONLY_TABLES, type ColumnKind } from './schema';
import {
  buildDelete,
  buildInsert,
  buildSelect,
  buildUpdate,
  parsePath,
  type ParsedQuery,
} from './postgrest';

export type GatewayRequest = {
  method?: string;
  path: string;
  body?: unknown;
  /** PostgREST's Prefer header, split into the three things the code actually sets. */
  prefer?: { return?: string; count?: string; resolution?: string };
};

export type GatewayResult = {
  status: number;
  rows: unknown[];
  count?: number;
  error?: string;
  /** Last successful source reconciliation per mirrored table; null before the first sync. */
  mirror_as_of?: Record<string, string> | null;
  mirror_as_of_status?: 'available' | 'not_initialized' | 'unavailable';
};

/** D1 allows 100 bound parameters per statement; stay under it with room for the WHERE clause. */
const MAX_PARAMS = 90;

function toStorage(kind: ColumnKind | undefined, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (kind === 'bool') return value === true || value === 1 || value === 'true' ? 1 : 0;
  if (kind === 'json' || kind === 'array') return JSON.stringify(value);
  return value;
}

function fromStorage(kind: ColumnKind | undefined, value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (kind === 'bool') return value === 1 || value === true;
  if (kind === 'json' || kind === 'array') {
    if (typeof value !== 'string') return value;
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }
  return value;
}

function convertRow(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const columns = QUEUE_TABLES[table].columns;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) out[key] = fromStorage(columns[key], value);
  return out;
}

function toStorageRow(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const columns = QUEUE_TABLES[table].columns;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) out[key] = toStorage(columns[key], value);
  return out;
}

/**
 * A unique violation has to arrive looking like Postgres's, because the writer already reads it
 * that way: the duplicate guard matches on the constraint name
 * `video_generation_requests_content_hash_unique`. SQLite says
 * `UNIQUE constraint failed: video_generation_requests.content_hash`, so it is translated back.
 * Getting this wrong would not fail loudly - it would fail as "unknown error" and the row would be
 * retried instead of recognised as a duplicate.
 */
export function translateError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const unique = /UNIQUE constraint failed: ([a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_]*)/i.exec(message);
  if (unique) {
    return `duplicate key value violates unique constraint "${unique[1]}_${unique[2]}_unique"`;
  }
  return message;
}

type D1Statement = { bind: (...values: unknown[]) => D1Statement; all: <T = Record<string, unknown>>() => Promise<{ results?: T[] }> };
type D1Like = { prepare: (sql: string) => D1Statement };

function db(env: Record<string, unknown>): D1Like {
  const binding = env.DB as D1Like | undefined;
  if (!binding || typeof binding.prepare !== 'function') {
    throw new Error('D1 binding DB is not configured on this Worker.');
  }
  return binding;
}

async function mirrorAsOf(env: Record<string, unknown>): Promise<{
  values: Record<string, string> | null;
  status: 'available' | 'not_initialized' | 'unavailable';
}> {
  try {
    const rows = await run(env, `select table_name,as_of from ${quoteTable('queue_mirror_watermarks')}`, []);
    const values: Record<string, string> = {};
    for (const row of rows) {
      if (typeof row.table_name === 'string' && typeof row.as_of === 'string') {
        values[row.table_name] = row.as_of;
      }
    }
    return Object.keys(values).length
      ? { values, status: 'available' }
      : { values: null, status: 'not_initialized' };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return /no such table/i.test(message)
      ? { values: null, status: 'not_initialized' }
      : { values: null, status: 'unavailable' };
  }
}

function quoteTable(name: string): string {
  return '"' + name.replace(/"/g, '""') + '"';
}

async function run(env: Record<string, unknown>, sql: string, params: unknown[]): Promise<Record<string, unknown>[]> {
  const statement = db(env).prepare(sql).bind(...params);
  const result = await statement.all<Record<string, unknown>>();
  return result.results ?? [];
}

function tableOf(query: ParsedQuery): string {
  const table = QUEUE_TABLES[query.table];
  if (!table) {
    throw Object.assign(new Error(`Table ${query.table} is not in the D1 queue boundary.`), { status: 400 });
  }
  return query.table;
}

export async function handleQueueRequest(
  env: Record<string, unknown>,
  payload: GatewayRequest,
): Promise<GatewayResult> {
  const method = (payload.method ?? 'GET').toUpperCase();
  try {
    const query = parsePath(payload.path);
    const table = tableOf(query);
    const meta = QUEUE_TABLES[table];

    if (READ_ONLY_TABLES.has(table) && method !== 'GET') {
      return { status: 403, rows: [], error: `${table} is a read-only mirror` };
    }

    if (method === 'GET' || method === 'HEAD') {
      const { sql, params } = buildSelect(query);
      const rows = await run(env, sql, params);
      const mirror = await mirrorAsOf(env);
      const result: GatewayResult = {
        status: 200,
        rows: rows.map((row) => convertRow(table, row)),
        mirror_as_of: mirror.values,
        mirror_as_of_status: mirror.status,
      };
      if (payload.prefer?.count === 'exact') {
        const counted = await run(env, buildSelect(query, true).sql, buildSelect(query, true).params);
        result.count = Number(counted[0]?.n ?? 0);
      }
      return result;
    }

    if (method === 'POST') {
      const rows = Array.isArray(payload.body) ? payload.body : [payload.body];
      if (rows.length === 0 || rows.some((row) => typeof row !== 'object' || row === null)) {
        return { status: 400, rows: [], error: 'Body must be an object or an array of objects' };
      }
      const upsert = payload.prefer?.resolution === 'merge-duplicates' || query.onConflict.length > 0;
      const stored = rows.map((row) => toStorageRow(table, row as Record<string, unknown>));
      const width = Object.keys(stored[0]).length || 1;
      const perStatement = Math.max(1, Math.floor(MAX_PARAMS / width));
      const inserted: Record<string, unknown>[] = [];
      for (let index = 0; index < stored.length; index += perStatement) {
        const chunk = stored.slice(index, index + perStatement);
        const { sql, params } = buildInsert(query, chunk, meta.primaryKey, upsert);
        inserted.push(...(await run(env, sql, params)));
      }
      const wanted = payload.prefer?.return === 'representation';
      return { status: 201, rows: wanted ? inserted.map((row) => convertRow(table, row)) : [] };
    }

    if (method === 'PATCH') {
      const patch = toStorageRow(table, (payload.body ?? {}) as Record<string, unknown>);
      const { sql, params } = buildUpdate(query, patch);
      const updated = await run(env, sql, params);
      return { status: 200, rows: updated.map((row) => convertRow(table, row)) };
    }

    if (method === 'DELETE') {
      const { sql, params } = buildDelete(query);
      const deleted = await run(env, sql, params);
      return { status: 200, rows: deleted.map((row) => convertRow(table, row)) };
    }

    return { status: 405, rows: [], error: `Method ${method} is not supported` };
  } catch (error) {
    const status = (error as { status?: number }).status ?? 400;
    return { status, rows: [], error: translateError(error) };
  }
}
