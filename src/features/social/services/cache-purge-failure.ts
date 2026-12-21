import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

/**
 * A cache purge that failed, recorded where a person will see it.
 *
 * The purge is what retires a page when the version read cannot (a 402 leaves the Worker on the
 * static token, so a bump changes no key). It runs after a publish, which has already happened - so
 * a failure there must NOT throw and hand the queue row back for a second publish. But a log line
 * nobody reads is not a report either: the stall guard reads this record and opens a named issue.
 *
 * The record is a row in admin_settings, which the guard already has credentials for.
 */

export const CACHE_PURGE_FAILURE_KEY = "cache_purge_failure";

/** A failure older than this is history, not a live condition. */
export const CACHE_PURGE_FAILURE_WINDOW_MS = 24 * 60 * 60 * 1000;

export type CachePurgeFailure = {
  at: string;
  paths: string[];
  error: string;
};

/** Whether a stored record still describes something broken now. */
export function cachePurgeFailureIsLive(
  value: unknown,
  now: number,
  windowMs: number = CACHE_PURGE_FAILURE_WINDOW_MS,
): CachePurgeFailure | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Partial<CachePurgeFailure>;
  if (typeof record.at !== "string" || typeof record.error !== "string") return null;
  const at = Date.parse(record.at);
  // An unreadable timestamp is not "recent": it is unknown, and a guard that reports on unknown
  // timestamps fires forever on a stale row.
  if (!Number.isFinite(at)) return null;
  if (now - at > windowMs || now < at - 60_000) return null;
  return {
    at: record.at,
    error: record.error,
    paths: Array.isArray(record.paths) ? record.paths.filter((path): path is string => typeof path === "string") : [],
  };
}

export async function recordCachePurgeFailure(input: { paths: readonly string[]; error: string; at?: Date }): Promise<void> {
  const value: CachePurgeFailure = {
    at: (input.at ?? new Date()).toISOString(),
    paths: [...input.paths],
    error: input.error.slice(0, 500),
  };
  await supabaseServerAdminRequest("/rest/v1/admin_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ key: CACHE_PURGE_FAILURE_KEY, value, updated_at: value.at }),
  });
}

/**
 * Retire the record once a purge works.
 *
 * The row is written only on failure, so without this a single 403 holds the stall guard - and every
 * Quality Gate that runs it - for the full 24-hour window, even after the purge is fixed. A purge
 * that succeeded is the evidence the stored failure is history; the guard reads a record with no
 * `at`/`error` as not live and closes its own issue.
 */
export async function clearCachePurgeFailure(clearedAt: Date = new Date()): Promise<void> {
  await supabaseServerAdminRequest(`/rest/v1/admin_settings?key=eq.${CACHE_PURGE_FAILURE_KEY}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ value: { clearedAt: clearedAt.toISOString() }, updated_at: clearedAt.toISOString() }),
  });
}

export async function readCachePurgeFailure(): Promise<unknown> {
  const rows = await supabaseServerAdminRequest<Array<{ value?: unknown }>>(
    `/rest/v1/admin_settings?key=eq.${CACHE_PURGE_FAILURE_KEY}&select=value&limit=1`,
  );
  return Array.isArray(rows) && rows[0] ? rows[0].value : null;
}
