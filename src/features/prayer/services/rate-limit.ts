import "server-only";

import { createAdminClient } from "@/lib/supabase/server";
import { getContactRateLimitActorId } from "@/features/contact/rate-limit-identity";
import { isWorkerRuntime } from "@/lib/content-read-cache-d1";
import {
  consumeD1PrayerTimesRateLimit,
  type PrayerRateLimitD1Database,
} from "./rate-limit-d1";

const RATE_LIMIT_BUCKET = "public_prayer_times_lookup";
const RATE_LIMIT_MAX_REQUESTS = 30;
const RATE_LIMIT_WINDOW_SECONDS = 60;

async function getWorkerRateLimitDatabase(): Promise<PrayerRateLimitD1Database | null> {
  if (!isWorkerRuntime()) return null;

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
      throw new Error("Cloudflare D1 prayer-times rate limit is unavailable", { cause: error });
    }
  }

  // Node/preview and deployments without the D1 binding preserve the established RPC contract.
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
