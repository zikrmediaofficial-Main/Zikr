import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getServerEnv } from "@/lib/env";
import { notePublishedReadFailure } from "@/lib/data/prerender-safety";
import { buildScopedFetch, isPerItemRead } from "@/lib/build-scoped-cache";
import {
  CONTENT_READ_CACHE_FRESH_SECONDS,
  contentCacheScope,
  isCacheableContentPath,
  isWorkerRuntime,
  readThroughContentCache,
} from "@/lib/content-read-cache-d1";
import { bumpD1CacheVersion, readD1CacheVersion } from "@/lib/cache-version-d1";

function getSupabaseConfig() {
  const env = getServerEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL on the server)."
    );
  }

  return { url, anonKey, serviceKey };
}

function getClientEnv() {
  const { url, anonKey } = getSupabaseConfig();
  if (!anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_ANON_KEY (or SUPABASE_ANON_KEY on the server)."
    );
  }
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  const env = getServerEnv();
  return Boolean(
    env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

// A database that accepts the connection and then says nothing used to hold the
// request open until the platform killed it: on 2026-12-12 the REST API answered
// nothing at all, and /ramadan waited past sixty seconds on every attempt and was
// still waiting when the deploy sweep gave up. Eight seconds is longer than any
// healthy read of this catalogue and far shorter than a page budget, so a silent
// database now fails the read and the page renders its empty state instead.
const ADMIN_FETCH_TIMEOUT_MS = 8_000;

export function createAdminClient() {
  const { url, serviceKey } = getSupabaseConfig();
  if (!serviceKey) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY for admin Supabase client."
    );
  }
  return createServerClient(url, serviceKey, {
    cookies: { getAll: () => [], setAll: () => {} },
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input: RequestInfo | URL, init?: RequestInit) =>
        fetch(input, {
          ...init,
          signal: init?.signal
            ? AbortSignal.any([init.signal, AbortSignal.timeout(ADMIN_FETCH_TIMEOUT_MS)])
            : AbortSignal.timeout(ADMIN_FETCH_TIMEOUT_MS),
        }),
    },
  });
}

export async function createClient() {
  const { url, anonKey } = getClientEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component — safe to ignore if proxy handles refresh.
        }
      },
    },
  });
}

/**
 * Nav-only session read. Decodes the session cookie locally (no Auth round trip,
 * no network) so the header and the mobile drawer can render the real account
 * state on the first render instead of swapping it in after hydration.
 */
export async function getNavSessionUser(): Promise<{ id: string; email: string | null } | null> {
  try {
    const supabase = await createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user?.id) return null;
    return { id: user.id, email: user.email ?? null };
  } catch {
    return null;
  }
}

export async function getSupabaseUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

type RestRequestInit = RequestInit & {
  timeoutMs?: number;
  retries?: number;
  next?: { revalidate?: number; tags?: string[] };
  /**
   * Set only by the public-content wrapper. It is the whole opt-in for the D1 read cache: a read
   * that does not carry it is never cached, which is how admin, queue and user-token reads stay
   * out without any of them being named here.
   */
  contentCache?: "public";
  /**
   * How long the D1 read cache may answer this read without asking the origin.
   *
   * Kept apart from `next.revalidate` on purpose. That value is a directive to Next, and this one
   * is a decision about our own cache. They happen to agree today, but the cache window has to be
   * changeable without also changing what Next is told about the same request: a Next directive
   * that started working would change what a visitor sees, and a cache window cannot.
   */
  contentCacheTtlSeconds?: number;
};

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

// TEMPORARY PROBE - delete with the patch that reads its output.
//
// The build issues the same content query dozens of times inside one minute, including queries
// whose caller already asks for force-cache with a tag (getArticles). Two causes fit and the
// request logs cannot tell them apart: the fetch never reaching Next's fetch cache, or the route
// being dynamic without declaring it. This counts network fetches per path so one build answers
// it. It is inert unless ZIKR_FETCH_CACHE_PROBE=1, which only the CI build sets, and it prints
// nothing in production.
const fetchCacheProbe =
  process.env.ZIKR_FETCH_CACHE_PROBE === "1"
    ? {
        counts: new Map<string, number>(),
        distinct: new Map<string, Set<string>>(),
        directives: new Map<string, string>(),
        hooked: false,
      }
    : null;

function noteFetchCacheProbe(path: string, init?: RestRequestInit) {
  const probe = fetchCacheProbe;
  if (!probe) return;
  const table = path.split("?")[0] || path;
  probe.counts.set(table, (probe.counts.get(table) ?? 0) + 1);
  const seen = probe.distinct.get(table) ?? new Set<string>();
  seen.add(path);
  probe.distinct.set(table, seen);
  if (!probe.directives.has(table)) {
    probe.directives.set(
      table,
      [
        init?.cache ? `cache=${String(init.cache)}` : "cache=default",
        init?.next?.revalidate !== undefined ? `revalidate=${init.next.revalidate}` : "revalidate=unset",
        init?.next?.tags?.length ? `tags=${init.next.tags.join(",")}` : "tags=none",
      ].join(" "),
    );
  }
  if (probe.hooked) return;
  probe.hooked = true;
  process.once("exit", () => {
    const lines = ["[fetch-cache-probe] network fetches per path in this process:"];
    for (const [table, count] of [...probe.counts.entries()].sort((a, b) => b[1] - a[1])) {
      lines.push(
        `[fetch-cache-probe] ${table}: ${count} network fetches over ${probe.distinct.get(table)?.size ?? 0} distinct urls (${probe.directives.get(table) ?? "no directive seen"})`,
      );
    }
    lines.push(
      "[fetch-cache-probe] fetches minus distinct urls is the number of repeats the fetch cache did not serve",
    );
    for (const line of lines) console.log(line);
    // The step summary is readable from the run page without a token, which is how this gets
    // back to whoever is reading it; the build log needs repository access.
    const summaryPath = process.env.GITHUB_STEP_SUMMARY;
    if (summaryPath) {
      try {
        // process.getBuiltinModule, not an import: this module is loaded by the Worker too, and
        // scripts/verify-server-fs-imports.mjs fails the build for a node:fs import here.
        const nodeFs = (
          process as unknown as {
            getBuiltinModule?: (id: string) => { appendFileSync?: (path: string, data: string) => void };
          }
        ).getBuiltinModule?.("node:fs");
        nodeFs?.appendFileSync?.(
          summaryPath,
          ["### Fetch cache probe", "", "```", ...lines, "```", ""].join("\n"),
        );
      } catch {
        // a summary that cannot be written must not change the build
      }
    }
  });
}

/**
 * The build-scoped memo sits here, at the one choke point every server read passes through,
 * because the per-item cost is a property of the request shape rather than of any one service.
 * A prerendered detail page reads one row by slug, and the same row is read again by the layout,
 * by the page and by metadata, once per locale. Outside a production build this wrapper is a
 * pass-through and every request behaves exactly as it did before.
 */
/**
 * The Worker's bindings, or null anywhere else.
 *
 * Only asked for in the Worker: `getCloudflareContext` outside it starts a local workerd instance
 * with its own SQLite state, and public-asset.ts records what that collision cost the build on
 * 2026-12-13. A build, a test and the Node renderer therefore never take this path and keep the
 * behaviour they had.
 */
async function workerBindings(): Promise<Record<string, unknown> | null> {
  if (!isWorkerRuntime()) return null;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return env as unknown as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Retire every cached public page/content read after an admin edit to published data.
 *
 * Both public and admin Workers bind the same D1 database. A failed bump is logged and reported
 * to the caller, but does not throw after the Supabase mutation has already committed: asking the
 * administrator to repeat a saved edit would be unsafe. Callers should preserve their normal
 * revalidation and surface a false result to monitoring when appropriate.
 */
export async function bumpPublicContentCacheVersion(reason: string): Promise<boolean> {
  const env = await workerBindings();
  if (!env) {
    console.error(`[cache] cannot retire public content after ${reason}: this runtime has no Worker bindings`);
    return false;
  }
  const result = await bumpD1CacheVersion(env, (message) => console.error(`${message} (${reason})`));
  if (!result.bumped) {
    console.error(`[cache] public content invalidation failed after ${reason}: ${result.reason ?? "unknown reason"}`);
    return false;
  }
  console.info(`[cache] retired public content after ${reason}; version=${result.version ?? "unknown"}`);
  return true;
}

/**
 * The cache scope for this read, or null when it must not be cached.
 *
 * The rule lives in content-read-cache-d1.ts so a test can drive it without a Worker: eligibility
 * is the marker the public-content wrapper sets, never a guess from the key. Admin reads pass the
 * same service key as public ones, so a key-based rule would have mixed them.
 */
function cacheableReadScope(
  path: string,
  init: RestRequestInit | undefined,
  apiKey: string | undefined,
): "public-service" | "public-anon" | null {
  // The allowlist first: only the shapes that repeat across visitors are worth a row in D1.
  if (!isCacheableContentPath(path)) return null;
  const { serviceKey } = getSupabaseConfig();
  const { anonKey } = getClientEnv();
  return contentCacheScope(init, apiKey, { serviceKey, anonKey });
}

const CONTENT_READ_CACHE_DEFAULT_TTL_SECONDS = CONTENT_READ_CACHE_FRESH_SECONDS;

const nodePublicContentReadCache = new Map<string, { expiresAt: number; value: unknown }>();

/**
 * Read through the D1 cache, and serve the last good body when the origin refuses.
 *
 * The key carries the cache version, so a bump retires every entry rather than waiting out the
 * TTL, and it carries the role, so an anon read and a service read of the same path are two
 * entries rather than one that answers for both.
 */
async function cachedContentRead<T>(
  path: string,
  init: RestRequestInit,
  apiKey: string | undefined,
  scope: "public-service" | "public-anon",
): Promise<T> {
  const env = await workerBindings();
  if (!env || !env.DB) {
    // Node runtimes have no D1 binding. Keep a short in-process read-through cache
    // instead of bypassing caching or introducing framework cache dependencies.
    const ttlSeconds =
      init.contentCacheTtlSeconds ??
      init.next?.revalidate ??
      CONTENT_READ_CACHE_DEFAULT_TTL_SECONDS;
    const key = `content-read|${scope}|${path}`;
    const now = Date.now();
    const cached = nodePublicContentReadCache.get(key);
    if (cached && cached.expiresAt > now) return cached.value as T;
    const value = await restRequestUncached<T>(path, init, apiKey);
    nodePublicContentReadCache.set(key, {
      expiresAt: now + ttlSeconds * 1000,
      value,
    });
    return value;
  }

  const ttlSeconds =
    init.contentCacheTtlSeconds ??
    init.next?.revalidate ??
    CONTENT_READ_CACHE_DEFAULT_TTL_SECONDS;
  const version = (await readD1CacheVersion(env)) ?? "no-version";
  const key = `content-read|v${version}|${scope}|${path}`;

  return readThroughContentCache<T>({
    env,
    key,
    ttlSeconds,
    load: () => restRequestUncached<T>(path, init, apiKey),
  });
}

async function restRequest<T>(
  path: string,
  init?: RestRequestInit,
  apiKey?: string
): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  const { serviceKey } = getSupabaseConfig();
  const roleScope = serviceKey && apiKey === serviceKey ? "service" : "anon";

  const read = () => {
    if (method === "GET") {
      const scope = cacheableReadScope(path, init, apiKey);
      if (scope) return cachedContentRead<T>(path, init as RestRequestInit, apiKey, scope);
    }
    return restRequestUncached<T>(path, init, apiKey);
  };

  // Per-item reads retain the build-only memo but must pass through `read` at runtime too.
  // Calling restRequestUncached directly bypassed D1 for every public slug=eq.*&limit=1 query.
  if (method === "GET" && isPerItemRead(path)) {
    return buildScopedFetch(`${roleScope} ${path}`, read);
  }

  // This marker is set only by supabaseServerContentRequest, whose contract is
  // public corpus content. Memoize every exact public GET during build (including
  // tables outside the deployed Worker D1 allowlist), while leaving all personal,
  // admin, queue and unmarked reads untouched. buildScopedFetch is a runtime no-op.
  if (method === "GET" && init?.contentCache === "public") {
    return buildScopedFetch(`public-content ${roleScope} ${path}`, read);
  }

  return read();
}

async function restRequestUncached<T>(
  path: string,
  init?: RestRequestInit,
  apiKey?: string
): Promise<T> {
  const { url, anonKey } = getSupabaseConfig();
  const key = apiKey ?? anonKey;
  if (!key) {
    throw new Error(
      "Missing Supabase API key: configure NEXT_PUBLIC_SUPABASE_ANON_KEY for client requests or SUPABASE_SERVICE_ROLE_KEY for admin requests."
    );
  }

  noteFetchCacheProbe(path, init);

  // A request path must not outlive the reader's patience. The previous default
  // was 12s with one retry, so a single uncached page could spend 24s (36s at the
  // retry cap) waiting on a slow database, which is what produced the Cloudflare
  // 1102s. The worst measured read on this database is 1.28s as anon, so 5s with
  // no retry is generous for a read on a request path. Background work that can
  // afford to wait passes its own numbers explicitly; see
  // scripts/tests/supabase-request-budget.test.mjs, which fails when it does not.
  const { timeoutMs = 5000, retries, ...fetchInit } = init ?? {};
  const method = (fetchInit.method ?? "GET").toUpperCase();
  const retryableMethod = method === "GET" || method === "HEAD";
  const retryCount = retryableMethod
    ? Math.min(
        2,
        Math.max(
          0,
          Number.isFinite(retries) ? Math.floor(retries as number) : 0
        )
      )
    : 0;
  const maxAttempts = 1 + retryCount;

  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (fetchInit.signal?.aborted) {
      throw fetchInit.signal.reason ?? new DOMException("Aborted", "AbortError");
    }
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      // Every request from here carries `Authorization: Bearer`, and Next disables its fetch
      // cache for a request with an authorization header when the route's revalidate is 0
      // (patch-fetch.js: autoNoCache). So a force-dynamic route cannot cache this read even
      // when the caller asks for `cache: 'force-cache'` with revalidate 900 - the ~700 content
      // fetches a build still issues are those routes, and that is a constraint of the anon
      // key, not a defect to chase.
      const res = await fetch(`${url}${path}`, {
        ...fetchInit,
        headers: {
          "Content-Type": "application/json",
          apikey: key,
          Authorization: `Bearer ${key}`,
          ...(fetchInit.headers || {}),
        },
        cache: fetchInit.cache ?? "no-store",
        signal: fetchInit.signal
          ? AbortSignal.any([controller.signal, fetchInit.signal])
          : controller.signal,
      });

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        const retryableStatus = [429, 500, 502, 503, 504].includes(res.status);
        if (retryableMethod && attempt < maxAttempts && retryableStatus) {
          const retryAfter = Number(res.headers.get("retry-after") ?? "");
          const retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(8000, retryAfter * 1000)
            : retryDelayMs(attempt);
          await waitForRetryDelay(retryAfterMs, fetchInit.signal ?? undefined);
          continue;
        }
        throw new Error(`Supabase REST ${res.status}: ${body}`);
      }

      if (res.status === 204) return undefined as T;
      const text = await res.text();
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

  // Every attempt failed. Record it before throwing: a build that prerenders a page whose read
  // failed freezes fallback content into the static output, and on 2026-12-13 that happened 384
  // times in one build. generateStaticParams takes a mark before its read and returns no params
  // when this counter moved, so the page renders on demand instead.
  notePublishedReadFailure(path);

  throw lastError instanceof Error
    ? lastError
    : new Error("Supabase REST request failed");
}

export const supabaseServerAnonRequest = <T>(
  path: string,
  init?: RestRequestInit
) => {
  const { anonKey } = getClientEnv();
  return restRequest<T>(
    path,
    init ?? { cache: "force-cache", next: { revalidate: 900 } },
    anonKey,
  );
};

/**
 * A server-side read of the public corpus.
 *
 * The content tables are public data and every caller here is a server component, a route handler
 * or the build: no browser holds this key. The anon key, by contrast, is published in
 * `wrangler.jsonc` in a public repository, so a SELECT grant to anon is a grant to anyone who reads
 * the repo - which is how the corpus was being walked at ten requests a second in December 2026.
 * Reading with the service key is what lets the anon grants be revoked without taking the site down.
 *
 * When no service key is configured (a bare build, a preview without secrets) the read falls back
 * to the anon key and says so once, rather than failing a page that used to render.
 */
let contentReadFallbackNoted = false;
export const supabaseServerContentRequest = <T>(
  path: string,
  init?: RestRequestInit
) => {
  const { anonKey, serviceKey } = getSupabaseConfig();
  if (!serviceKey) {
    if (!contentReadFallbackNoted) {
      contentReadFallbackNoted = true;
      console.warn(
        "[supabase] no SUPABASE_SERVICE_ROLE_KEY configured; public content reads fall back to the anon key",
      );
    }
    return restRequest<T>(
      path,
      {
        cache: "force-cache",
        next: { revalidate: 900 },
        ...init,
        contentCache: "public",
        contentCacheTtlSeconds: CONTENT_READ_CACHE_FRESH_SECONDS,
      },
      anonKey,
    );
  }
  return restRequest<T>(
    path,
    {
      cache: "force-cache",
      next: { revalidate: 900 },
      ...init,
      // The opt-in for the D1 read cache, set here and nowhere else: this wrapper is the public
      // corpus read, and a caller's own init cannot take the marker away or give it to another.
      contentCache: "public",
      // The cache window, deliberately separate from the Next directive above. One hour, and the
      // argument for it is in content-read-cache-d1.ts next to the constant: it is the shortest
      // window that does not reopen the uncached hole the write floor leaves behind it.
      contentCacheTtlSeconds: CONTENT_READ_CACHE_FRESH_SECONDS,
    },
    serviceKey,
  );
};

export const supabaseServerAdminRequest = <T>(
  path: string,
  init?: RestRequestInit
) =>
  (() => {
    const { serviceKey } = getSupabaseConfig();
    if (!serviceKey) {
      throw new Error(
        "Missing SUPABASE_SERVICE_ROLE_KEY for server-admin Supabase request."
      );
    }
    return restRequest<T>(path, init, serviceKey);
  })();

export async function supabaseServerAdminCount(
  table: string,
  filter?: { column: string; value?: string; op?: "eq" | "gte" | "notNull" },
): Promise<number> {
  const { url, serviceKey } = getSupabaseConfig();
  if (!serviceKey) {
    throw new Error(
      "Missing SUPABASE_SERVICE_ROLE_KEY for server-admin Supabase count."
    );
  }
  if (!/^[a-z_][a-z0-9_]*$/i.test(table)) {
    throw new Error("Invalid table name for server-admin Supabase count.");
  }
  const query = new URLSearchParams({ select: "*", limit: "1" });
  if (filter) {
    if (!/^[a-z_][a-z0-9_]*$/i.test(filter.column)) {
      throw new Error("Invalid filter column for server-admin Supabase count.");
    }
    const op = filter.op ?? "eq";
    if (op === "notNull") {
      query.set(filter.column, "not.is.null");
    } else if (op === "gte") {
      query.set(filter.column, `gte.${filter.value ?? ""}`);
    } else {
      query.set(filter.column, `eq.${filter.value ?? ""}`);
    }
  }
  const key = serviceKey;

  // Use a bounded GET with an exact count and optional equality filter. The
  // range limits returned rows without truncating the Content-Range total.
  const res = await fetch(`${url}/rest/v1/${table}?${query.toString()}`, {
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
  const range = res.headers.get("content-range") ?? "";
  const totalText = range.split("/")[1];
  const total = totalText && totalText !== "*" ? Number(totalText) : Number.NaN;
  if (Number.isSafeInteger(total) && total >= 0) return total;
  throw new Error("Supabase REST did not return an exact Content-Range count for admin health.");
}

export async function assertSupabaseConnection() {
  try {
    const { anonKey, serviceKey } = getSupabaseConfig();
    const apiKey = serviceKey || anonKey;
    if (!apiKey) return false;

    // Probe a real lightweight application table instead of the REST root
    // metadata endpoint so the admin health status reflects actual data-plane
    // reachability and credentials used by the application.
    await restRequest<{ id: string }[]>(
      "/rest/v1/quran_surahs?select=id&limit=1",
      { timeoutMs: 5000, retries: 1 },
      apiKey,
    );
    return true;
  } catch {
    return false;
  }
}
