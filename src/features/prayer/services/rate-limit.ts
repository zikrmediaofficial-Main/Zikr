import "server-only";

import { getContactRateLimitActorId } from "@/features/contact/rate-limit-identity";
import { isWorkerRuntime } from "@/lib/content-read-cache-d1";
import {
  consumeD1PrayerTimesRateLimit,
  type PrayerRateLimitD1Database,
} from "./rate-limit-d1";

const RATE_LIMIT_BUCKET = "public_prayer_times_lookup";
const RATE_LIMIT_MAX_REQUESTS = 30;
const RATE_LIMIT_WINDOW_SECONDS = 60;

/**
 * The D1 binding, resolved once per isolate instead of once per request.
 *
 * Bindings do not change for the life of an isolate, so holding the resolved database is not a
 * cache of data and cannot go stale: there is no moment at which this handle points at a database
 * the Worker no longer has. What it removes is the per-request `import()` of
 * @opennextjs/cloudflare and the getCloudflareContext() call that every prayer-times request used
 * to pay before it had looked at a single prayer time.
 *
 * A failed lookup is deliberately not remembered. Memoising null would pin an isolate to the
 * Supabase branch below for its whole life after one transient context error, and that branch is
 * the one expected to be unavailable on Cloudflare; retrying costs one import on the next request.
 */
let workerRateLimitDatabase: Promise<PrayerRateLimitD1Database | null> | null = null;

function resolveWorkerRateLimitDatabase(): Promise<PrayerRateLimitD1Database | null> {
  return (async () => {
    try {
      const { getCloudflareContext } = await import("@opennextjs/cloudflare");
      const { env } = await getCloudflareContext({ async: true });
      const database = (env as unknown as Record<string, unknown>).DB as
        | PrayerRateLimitD1Database
        | undefined;
      return database && typeof database.prepare === "function" ? database : null;
    } catch (error) {
      console.error(
        "[prayer-times rate limit] Cloudflare context unavailable",
        error instanceof Error ? error.message : String(error),
      );
      return null;
    }
  })();
}

async function getWorkerRateLimitDatabase(): Promise<PrayerRateLimitD1Database | null> {
  if (!isWorkerRuntime()) return null;

  if (!workerRateLimitDatabase) workerRateLimitDatabase = resolveWorkerRateLimitDatabase();
  const database = await workerRateLimitDatabase;
  if (!database) workerRateLimitDatabase = null;
  return database;
}

/**
 * Keep the public Aladhan proxy bounded across all Worker isolates.
 *
 * On Cloudflare the shared D1 database is authoritative, so this limiter remains available when
 * Supabase REST is quota-paused. Other runtimes retain the existing Supabase RPC implementation.
 * The raw client address is HMAC-derived before it reaches either database, and failures stay
 * closed so a limiter outage cannot turn this endpoint into an unrestricted upstream proxy.
 */
export async function consumePrayerTimesRateLimit(clientIdentifier: string): Promise<boolean> {
  const actorId = getContactRateLimitActorId(
    clientIdentifier,
    process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  );

  const database = await getWorkerRateLimitDatabase();
  if (database) {
    try {
      return await consumeD1PrayerTimesRateLimit(
        database,
        actorId,
        Date.now(),
        RATE_LIMIT_MAX_REQUESTS,
        RATE_LIMIT_WINDOW_SECONDS,
      );
    } catch (error) {
      // Do not fall back to a known quota-paused Supabase RPC after a D1 data-plane error.
      // A failed limiter must remain closed, not silently become an unbounded public proxy.
      console.error(
        "[prayer-times rate limit] D1 limiter failed",
        error instanceof Error ? error.message : String(error),
      );
      throw new Error("Cloudflare D1 prayer-times rate limit is unavailable");
    }
  }

  // Node/preview and deployments without the D1 binding preserve the established RPC contract.
  //
  // Imported here rather than at the top of the file. @/lib/supabase/server evaluates
  // @supabase/ssr, next/headers and the cache-version reader as it loads, and on Cloudflare this
  // branch cannot run: the D1 binding above either answered or threw. A static import made every
  // prayer-times request on the Worker evaluate a client it never calls, inside the same CPU
  // budget that terminated 947 of 1,040 of them. The branch itself stays, so a runtime without D1
  // still has a limiter rather than silently losing one.
  const { createAdminClient } = await import("@/lib/supabase/server");
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("consume_admin_rate_limit", {
    p_actor: actorId,
    p_bucket: RATE_LIMIT_BUCKET,
    p_limit: RATE_LIMIT_MAX_REQUESTS,
    p_window_seconds: RATE_LIMIT_WINDOW_SECONDS,
  });

  if (error || typeof data !== "boolean") {
    console.error("[prayer-times rate limit] RPC failed", error?.code ?? "invalid_result");
    throw new Error("Shared prayer-times rate limit is unavailable");
  }

  return data;
}
