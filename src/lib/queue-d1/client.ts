/**
 * The client half of the queue gateway.
 *
 * The factory and the admin both call `supabaseServerAdminRequest('/rest/v1/<table>?<query>')`.
 * That function now asks this module first: if the table is in the D1 boundary and the queue store
 * is D1, the call goes to the Worker's queue gateway instead of Supabase. Nothing else changes -
 * no call site is edited, so a writer cannot be forgotten by being missed in a sweep.
 *
 * The flag is the way back. QUEUE_STORE=supabase sends every table to Supabase again, and the old
 * path has to keep working because on 6 January we will want to compare the two.
 *
 * A failure here is thrown with the same `Supabase REST <status>: <body>` shape the callers already
 * catch, so existing error handling - including the duplicate detection that matches on the
 * constraint name - keeps working without knowing which backend answered.
 */
import { QUEUE_TABLES } from '../queue-gateway/schema';
import { getSecretValue } from '@/lib/secrets/secret-resolver';

export function queueTableOf(path: string): string | null {
  const clean = path.replace(/^\/?rest\/v1\//, '').replace(/^\//, '');
  const table = clean.split('?')[0];
  return table in QUEUE_TABLES ? table : null;
}

async function readConfig(name: string): Promise<string> {
  return ((await getSecretValue(name)) ?? process.env[name] ?? '').trim();
}

export type QueueStore = 'postgres' | 'd1' | 'supabase';

/**
 * Which store answers a queue call. Synchronous on purpose.
 *
 * This sits in front of every Supabase admin REST call in the codebase, including calls on a
 * request path that must not gain an await it did not have: scripts/tests/supabase-admin-rest-abort
 * exists because cancellation has to reach the fetch, and an extra async hop before the fetch is
 * enough to change when that cancellation lands.
 *
 * QUEUE_BACKEND decides, and it is set in the workflow rather than inferred, so the cutover is a
 * line somebody can see and revert:
 *   postgres  the runner talks to Postgres directly (the factory's path)
 *   d1        the Worker gateway over a D1 binding (the fallback, and the admin's route)
 *   supabase  the old path, which is what 6 January's comparison needs
 * With no flag: D1 when a gateway is configured, Supabase otherwise.
 */
/**
 * The Postgres backend is installed by whoever runs it, not imported here.
 *
 * This module is inside the Next server bundle, and that bundle is what OpenNext compiles for
 * Cloudflare. A dynamic `import('../queue-pg/client')` survived that compilation as a literal
 * relative specifier inside a chunk, and esbuild then failed the build with "Could not resolve
 * ../queue-pg/client" - the chunk's directory is not this file's directory. Making the import
 * static would have bundled `pg` into the Worker instead, which is the worse failure: it deploys
 * and then cannot run.
 *
 * So the dependency points the other way. The runner (scripts/run-background-jobs.ts) imports the
 * driver, where Node is the only runtime, and registers it here before the first queue call. A
 * bundle that somehow reaches this branch without registering fails loudly instead of shipping a
 * driver it cannot load.
 */
export type QueueBackendAdapter = {
  request: <T>(path: string, init?: { method?: string; headers?: Record<string, string>; body?: string | null }) => Promise<T>;
  exactCount: (table: string) => Promise<number>;
};

let postgresBackend: QueueBackendAdapter | null = null;

export function registerQueueBackend(adapter: QueueBackendAdapter): void {
  postgresBackend = adapter;
}

function requirePostgresBackend(): QueueBackendAdapter {
  if (!postgresBackend) {
    throw new Error(
      'QUEUE_BACKEND=postgres is set but no Postgres backend is registered. The runner registers it at startup (registerQueueBackend); a Worker bundle must never reach this branch.',
    );
  }
  return postgresBackend;
}

export function queueStoreMode(): QueueStore {
  const mode = (process.env.QUEUE_BACKEND ?? process.env.QUEUE_STORE ?? '').trim().toLowerCase();
  if (mode === 'supabase') return 'supabase';
  if (mode === 'd1') return 'd1';
  if (mode === 'postgres') return 'postgres';
  return (process.env.QUEUE_GATEWAY_URL ?? '').trim() ? 'd1' : 'supabase';
}

async function gatewayUrl(): Promise<string | null> {
  const raw = await readConfig('QUEUE_GATEWAY_URL');
  if (!raw) return null;
  return raw.replace(/\/$/, '').replace(/\/api\/internal\/queue$/, '');
}

type QueueInit = {
  method?: string;
  headers?: Record<string, string>;
  body?: string | null;
  signal?: AbortSignal;
  timeoutMs?: number;
};

type GatewayResponse = { status: number; rows: unknown[]; count?: number; error?: string };

async function callGateway(
  path: string,
  method: string,
  body: unknown,
  prefer: { return?: string; count?: string; resolution?: string },
  init?: QueueInit,
): Promise<GatewayResponse> {
  const base = await gatewayUrl();
  if (!base) throw new Error('QUEUE_GATEWAY_URL is not configured.');
  const secret = await readConfig('QUEUE_GATEWAY_SECRET');
  if (!secret) throw new Error('QUEUE_GATEWAY_SECRET is not configured.');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init?.timeoutMs ?? 12000);
  const signal = init?.signal ? AbortSignal.any([controller.signal, init.signal]) : controller.signal;

  try {
    const response = await fetch(`${base}/api/internal/queue`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-zikr-queue': secret },
      body: JSON.stringify({ method, path, body, prefer }),
      signal,
    });
    const payload = (await response.json().catch(() => null)) as GatewayResponse | null;
    if (!response.ok || !payload) throw new Error(`Supabase REST ${response.status}: ${payload?.error ?? `HTTP ${response.status}`}`);
    if (payload.status >= 400) throw new Error(`Supabase REST ${payload.status}: ${payload.error ?? ''}`);
    return payload;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Send one PostgREST-shaped call to the gateway. The result is shaped exactly like the Supabase
 * path: rows for a read or a write that asked for representation, nothing for a write that did not.
 */
export async function queueRequest<T>(path: string, init?: QueueInit): Promise<T> {
  const preferHeader = init?.headers?.Prefer ?? init?.headers?.prefer ?? '';
  const prefer = {
    return: /return=representation/i.test(preferHeader) ? 'representation' : undefined,
    count: /count=exact/i.test(preferHeader) ? 'exact' : undefined,
    resolution: /resolution=merge-duplicates/i.test(preferHeader) ? 'merge-duplicates' : undefined,
  };

  let body: unknown;
  if (typeof init?.body === 'string' && init.body.trim()) {
    try {
      body = JSON.parse(init.body);
    } catch {
      throw new Error('Queue gateway body must be JSON.');
    }
  }

  const method = (init?.method ?? 'GET').toUpperCase();

  if (queueStoreMode() === 'postgres') {
    return requirePostgresBackend().request<T>(path, { method, headers: init?.headers, body: init?.body });
  }

  const payload = await callGateway(path, method, body, prefer, init);
  if (method !== 'GET' && method !== 'HEAD' && prefer.return !== 'representation') return undefined as T;
  return payload.rows as T;
}

/** The equivalent of Prefer: count=exact - an exact count, never a 0/1 guess. */
export async function queueExactCount(table: string): Promise<number> {
  if (queueStoreMode() === 'postgres') {
    return requirePostgresBackend().exactCount(table);
  }
  const payload = await callGateway(`/rest/v1/${table}?select=*&limit=1`, 'GET', undefined, { count: 'exact' });
  return Number(payload.count ?? 0);
}
