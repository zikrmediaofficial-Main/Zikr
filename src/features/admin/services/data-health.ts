import "server-only";

// admin-rest, not supabase/server. Both export supabaseServerAdminRequest, but server.ts
// evaluates @supabase/ssr, next/headers and the cache-version reader when it loads, and this
// probe is the deploy's own health check: on a cold isolate that graph is the request's CPU
// budget, which is why /api/admin/data-health was terminated for CPU on 84 of 101 requests.
// admin-rest is the same REST helper with no Supabase client behind it (its own header says it
// exists for workers that cannot import next/headers or @supabase/ssr), and it reads uncached,
// which is what a probe wants: it has to prove the key works now, not that a cached row did.
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";

export type AdminDataReadProbe = {
  ok: boolean;
  rows: number;
  ms: number;
  /**
   * Which read failed, by name. A red deploy that says "the admin cannot read" without saying
   * which half costs an hour: `admin_settings` is the service-role key, `admin_role_assignments`
   * is the guard every admin page runs before it renders anything.
   */
  code: "ok" | "no_rows" | "read_failed" | "assignment_read_failed";
  detail?: string;
};

/**
 * Read one real row through the same service-role helper every admin page uses.
 *
 * This exists because the admin Worker spent its first 46 hours without the
 * service-role key. Every admin read that bypasses RLS failed, and the panel
 * reported that as «حالة البيانات: جزئية» and «غير متاح» on each screen instead of
 * saying the read itself was broken: the settings page was the only one that threw
 * («ADMIN ERROR … مرجع الخطأ 3871462246»), and it looked like a page fault rather
 * than a Worker missing its key.
 *
 * A probe that must return a row turns that into a red state on the health screen
 * and a failed deploy, which is the difference between a fault that surfaces and
 * one that hides behind empty tables.
 */
export async function probeAdminDataRead(): Promise<AdminDataReadProbe> {
  const started = Date.now();
  let count = 0;
  try {
    const rows = await supabaseServerAdminRequest<Array<{ key: string }>>(
      "/rest/v1/admin_settings?select=key&limit=1",
      { method: "GET" },
    );
    count = Array.isArray(rows) ? rows.length : 0;
    if (count === 0) {
      return {
        ok: false,
        rows: 0,
        ms: Date.now() - started,
        code: "no_rows",
        detail: "the settings table answered with no rows, so a read cannot be confirmed",
      };
    }
  } catch (error) {
    return {
      ok: false,
      rows: 0,
      ms: Date.now() - started,
      code: "read_failed",
      detail: error instanceof Error ? error.message : String(error),
    };
  }

  // The second read, because the first one is not the whole guard. On 2026-12-15 a deploy passed
  // the settings probe while every admin page redirected to
  // /access-unavailable?reason=assignment_lookup_failed: getAdminAccess looks up the caller's
  // delegated role in `admin_role_assignments`, and when that query errors every admin page turns
  // it into the unavailable page. An empty table is legitimate - most deployments have no
  // delegated roles - so the signal is the error, never the count.
  try {
    await supabaseServerAdminRequest<Array<{ role: string }>>(
      "/rest/v1/admin_role_assignments?select=role&limit=1",
      { method: "GET" },
    );
  } catch (error) {
    return {
      ok: false,
      rows: 0,
      ms: Date.now() - started,
      code: "assignment_read_failed",
      detail: error instanceof Error ? error.message : String(error),
    };
  }

  return {
    ok: true,
    rows: count,
    ms: Date.now() - started,
    code: "ok",
  };
}
