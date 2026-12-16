import { supabaseServerAdminRequest } from "@/lib/supabase/server";

/**
 * A read either produced rows or it did not. The failure branch carries no `rows`,
 * so a caller cannot reach for rows without first proving the read succeeded: the
 * compiler rejects `.rows` on `AdminRead<T>` until the flag has been checked.
 */
export type AdminRead<T> =
  | { ok: true; rows: T[] }
  | { ok: false; error: string };

type AdminRequestInit = Parameters<typeof supabaseServerAdminRequest>[1];

/**
 * Reads rows for an admin page without hiding failures. A failed read returns
 * `ok: false` so the page can say "unavailable" instead of rendering an empty
 * list or a zero count that looks like real data.
 */
export async function readAdminRows<T>(path: string, init?: AdminRequestInit): Promise<AdminRead<T>> {
  try {
    const rows = await supabaseServerAdminRequest<T[]>(path, init ?? { method: "GET" });
    return { rows: rows ?? [], ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[admin] read failed:", path.split("?")[0], message);
    return { ok: false, error: message };
  }
}
