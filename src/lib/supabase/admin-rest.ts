import { getSecretValue, secretEpoch } from "@/lib/secrets/secret-resolver";
import { queueExactCount, queueRequest, queueStoreMode, queueTableOf } from "@/lib/queue-d1/client";
import { QUEUE_TABLES } from "@/lib/queue-gateway/schema";

type RestRequestInit = RequestInit & {
  timeoutMs?: number;
  retries?: number;
  /**
   * Opt a non-idempotent method into the retry path.
   *
   * A PATCH is only retried when the caller's filter makes it safe to repeat, which is the case for
   * a lease-guarded claim: the filter carries the id, the status and the row version, so a second
   * attempt either claims the same row or matches nothing. Without this, one transient 500 on the
   * claim (a statement timeout while another writer held the row) lost the whole run's videos.
   */
  retryable?: boolean;
};

function normalizeSupabaseUrl(value: string | undefined): string {
  return (value ?? "").trim().replace(/\/$/, "").replace(/\/rest\/v1\/?$/, "");
}

async function getSupabaseUrl(): Promise<string> {
  const url = normalizeSupabaseUrl(await getSecretValue("SUPABASE_URL") ?? await getSecretValue("NEXT_PUBLIC_SUPABASE_URL") ?? undefined);
  if (!url) throw new Error("Missing SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL.");
  return url;
}

/**
 * The service-role key is resolved once per process and held.
 *
 * A vault lookup in front of every admin REST call is a database round trip on the hot path, and
 * it also means a caller's abort cannot reach the thing that is actually hanging. Rotation goes
 * through forgetSecret, which bumps the resolver's epoch, so a rotated key is picked up without a
 * timer here.
 */
let serviceKey: string | null = null;
let serviceKeyEpoch = -1;

async function getServiceKey(): Promise<string> {
  if (serviceKey && serviceKeyEpoch === secretEpoch()) return serviceKey;
  const key = ((await getSecretValue("SUPABASE_SERVICE_ROLE_KEY")) || "").trim();
  if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  serviceKey = key;
  serviceKeyEpoch = secretEpoch();
  return serviceKey;
}

function isRetryableTransportError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const cause = (error as Error & { cause?: unknown }).cause;
  const causeCode =
    typeof cause === "object" && cause !== null && "code" in cause
      ? String((cause as { code?: unknown }).code ?? "")
      : "";

  return (
    error.name === "AbortError" ||
    error.name === "TimeoutError" ||
    causeCode === "UND_ERR_SOCKET" ||
    causeCode === "ECONNRESET" ||
    causeCode === "ETIMEDOUT"
  );
}

function retryDelayMs(attempt: number): number {
  return Math.min(4000, 400 * 2 ** Math.max(0, attempt - 1));
}

function waitForRetryDelay(delayMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }
    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    const timeoutId = setTimeout(() => {
      cleanup();
      resolve();
    }, delayMs);
    const onAbort = () => {
      clearTimeout(timeoutId);
      cleanup();
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function restRequest<T>(
  path: string,
  init?: RestRequestInit,
): Promise<T> {
  // The queue and the publishing ledger live on Cloudflare D1 now (see supabase/d1/). A call for
  // one of those tables goes to the Worker's queue gateway, which speaks this same PostgREST shape
  // over a D1 binding. The flag is the way back: QUEUE_STORE=supabase puts every table on the old
  // path again, which is what 6 January's comparison needs.
  const queueTable = queueTableOf(path);
  if (queueTable && queueStoreMode() !== "supabase") {
    return queueRequest<T>(path, {
      method: init?.method,
      headers: init?.headers as Record<string, string> | undefined,
      body: typeof init?.body === "string" ? init.body : null,
      signal: init?.signal ?? undefined,
      timeoutMs: init?.timeoutMs,
    });
  }
  // The caller's state at the moment it asked, read before anything is awaited. Resolving
  // the URL and key is asynchronous now that they can come from the vault, and a caller that
  // aborts during that window must still have its cancellation reach the fetch rather than be
  // answered from here: the fetch carries the caller's signal, so it rejects with the caller's
  // own reason, and the catch below stops it being retried as a transport failure.
  const callerSignal = init?.signal ?? undefined;
  const callerAbortedAtEntry = callerSignal?.aborted ?? false;
  const url = await getSupabaseUrl();
  const key = await getServiceKey();
  // This module is the background client: job scripts import it and nothing on a
  // request path should, because a job can afford to wait and a reader cannot.
  // server.ts carries the short request-path default (5s, no retry); this one
  // keeps what background work already had (12s with one retry, so at most 24s),
  // so no call site has to remember which budget it is on and no job loses time
  // it was relying on. The boundary is enforced by
  // scripts/tests/supabase-client-boundary.test.mjs.
  const { timeoutMs = 12000, retries, ...fetchInit } = init ?? {};
  const method = (fetchInit.method ?? "GET").toUpperCase();
  const retryableMethod = method === "GET" || method === "HEAD" || init?.retryable === true;
  const retryCount = retryableMethod
    ? Math.min(
        2,
        Math.max(
          0,
          Number.isFinite(retries) ? Math.floor(retries as number) : 1,
        ),
      )
    : 0;
  const maxAttempts = 1 + retryCount;

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (callerAbortedAtEntry) {
      throw fetchInit.signal?.reason ?? new DOMException("Aborted", "AbortError");
    }
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${url}${path}`, {
        ...fetchInit,
        headers: {
          ...(fetchInit.body !== undefined && fetchInit.body !== null
            ? { "Content-Type": "application/json" }
            : {}),
          apikey: key,
          Authorization: `Bearer ${key}`,
          ...(fetchInit.headers || {}),
        },
        cache: fetchInit.cache ?? "no-store",
        signal: fetchInit.signal
          ? AbortSignal.any([controller.signal, fetchInit.signal])
          : controller.signal,
      });

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        const retryableStatus = [429, 500, 502, 503, 504].includes(response.status);

        if (retryableMethod && attempt < maxAttempts && retryableStatus) {
          const retryAfter = Number(response.headers.get("retry-after") ?? "");
          const retryAfterMs =
            Number.isFinite(retryAfter) && retryAfter > 0
              ? Math.min(8000, retryAfter * 1000)
              : retryDelayMs(attempt);
          await waitForRetryDelay(retryAfterMs, fetchInit.signal ?? undefined);
          continue;
        }

        throw new Error(`Supabase REST ${response.status}: ${body}`);
      }

      if (response.status === 204) return undefined as T;
      const text = await response.text();
      if (!text) return undefined as T;
      return JSON.parse(text) as T;
    } catch (error) {
      lastError = error;
      if (
        fetchInit.signal?.aborted ||
        !retryableMethod ||
        attempt >= maxAttempts ||
        !isRetryableTransportError(error)
      ) {
        throw error;
      }
      await waitForRetryDelay(retryDelayMs(attempt), fetchInit.signal ?? undefined);
    } finally {
      clearTimeout(timeoutId);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Supabase REST request failed.");
}

/**
 * Node/worker-safe Supabase REST admin client.
 *
 * This module intentionally has no dependency on next/headers, @supabase/ssr,
 * or server-only so GitHub Actions/CLI workers can import it safely.
 */
export const supabaseServerAdminRequest = <T>(
  path: string,
  init?: RestRequestInit,
): Promise<T> => restRequest<T>(path, init);

export async function supabaseServerAdminCount(table: string, filter = ""): Promise<number> {
  const url = await getSupabaseUrl();
  const key = await getServiceKey();
  // `filter` is a PostgREST querystring fragment, e.g. "status=eq.needs_source". It exists because a
  // count that cannot be filtered forces the caller to fetch ids and count them, which reads rows to
  // learn a number. Callers pass it already encoded; nothing here interpolates user input.
  const query = filter ? `select=id&limit=1&${filter}` : "select=id&limit=1";
  const res = await fetch(`${url}/rest/v1/${table}?${query}`, {
    method: "GET",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Prefer: "count=exact",
      Range: "0-0",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Supabase REST ${res.status}: ${body.slice(0, 500)}`);
  }

  const range = res.headers.get("content-range") ?? "";
  const total = Number(range.split("/")[1]);
  if (Number.isFinite(total)) return total;

  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length > 0 ? 1 : 0;
}


/**
 * Return an exact PostgREST row count or fail closed when Content-Range is absent.
 * Unlike the legacy display-count helper, this never substitutes a boolean 0/1.
 */
export async function supabaseServerAdminExactCount(table: string): Promise<number> {
  if (table in QUEUE_TABLES && queueStoreMode() !== "supabase") {
    return queueExactCount(table);
  }
  const url = await getSupabaseUrl();
  const key = await getServiceKey();
  if (!/^[a-z_][a-z0-9_]*$/i.test(table)) {
    throw new Error("Invalid table name for exact Supabase admin count.");
  }

  const res = await fetch(`${url}/rest/v1/${table}?select=id&limit=1`, {
    method: "HEAD",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Prefer: "count=exact",
      "Range-Unit": "items",
      Range: "0-0",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Supabase REST ${res.status}: ${body.slice(0, 500)}`);
  }

  const contentRange = res.headers.get("content-range") ?? "";
  const match = /^(?:\d+-\d+|\*)\/(\d+)$/.exec(contentRange);
  if (!match) {
    throw new Error("Supabase REST did not return an exact Content-Range count.");
  }
  const total = Number(match[1]);
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new Error("Supabase REST returned an invalid exact Content-Range count.");
  }
  return total;
}
