import "server-only";

import { supabaseServerAdminRequest } from "@/lib/supabase/server";

export type AdminDataReadProbe = {
  ok: boolean;
  rows: number;
  ms: number;
  code: "ok" | "no_rows" | "read_failed";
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
  try {
    const rows = await supabaseServerAdminRequest<Array<{ key: string }>>(
      "/rest/v1/admin_settings?select=key&limit=1",
      { method: "GET" },
    );
    const count = Array.isArray(rows) ? rows.length : 0;
    return {
      ok: count > 0,
      rows: count,
      ms: Date.now() - started,
      code: count > 0 ? "ok" : "no_rows",
      ...(count > 0 ? {} : { detail: "the settings table answered with no rows, so a read cannot be confirmed" }),
    };
  } catch (error) {
    return {
      ok: false,
      rows: 0,
      ms: Date.now() - started,
      code: "read_failed",
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}
