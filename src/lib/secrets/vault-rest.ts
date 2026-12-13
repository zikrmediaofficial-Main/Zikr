/**
 * The server's REST client for the vault tables.
 *
 * Only the service role may read or write these tables, so this client is the
 * only door: the anon key cannot open it, and no browser bundle may import it.
 * Two variables have to exist before this can work at all, and they are the
 * two the owner must also keep in the Supabase account itself:
 * SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.
 */
import { envValue } from "./env-value";

const DEFAULT_TIMEOUT_MS = 10_000;

export type VaultRestBase = { url: string; key: string };

export function vaultRestBase(): VaultRestBase | null {
  const url = (envValue("SUPABASE_URL") ?? envValue("NEXT_PUBLIC_SUPABASE_URL") ?? "")
    .replace(/\/rest\/v1\/?$/, "")
    .replace(/\/$/, "");
  const key = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  return { url, key };
}

export function vaultConfigured(): boolean {
  return vaultRestBase() !== null;
}

export async function vaultRest(
  path: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  const base = vaultRestBase();
  if (!base) {
    throw new Error("قاعدة بيانات الخزنة غير مهيأة: SUPABASE_URL أو SUPABASE_SERVICE_ROLE_KEY غير موجود.");
  }
  const headers = new Headers(init.headers);
  headers.set("apikey", base.key);
  headers.set("Authorization", `Bearer ${base.key}`);
  if (init.body) headers.set("Content-Type", "application/json");
  return fetch(`${base.url}/rest/v1/${path}`, {
    ...init,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
}
