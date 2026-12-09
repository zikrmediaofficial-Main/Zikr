/**
 * Secret resolution shared by runtime code.
 *
 * Kept free of `server-only` so GitHub Actions and CLI workers can import it the
 * same way they import the Supabase REST helper. The rule is one line: a value
 * stored in the vault wins, the environment is the fallback, and a value that
 * cannot be decrypted falls back silently so the app still starts.
 */
import { VAULT_KEY_ENV, decryptSecret, isVaultKeyConfigured, parseVaultKey } from "@/lib/secrets/secret-crypto";

const TABLE = "admin_secrets";
const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 8_000;

export type ResolvedSecret = { value: string; source: "stored" | "environment" };

const cache = new Map<string, { resolved: ResolvedSecret | null; at: number }>();

export function envValue(name: string): string | null {
  const raw = process.env[name];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function vaultKeyPresent(): boolean {
  return isVaultKeyConfigured(envValue(VAULT_KEY_ENV));
}

function vaultBase(): { url: string; key: string } | null {
  const url = (envValue("SUPABASE_URL") ?? envValue("NEXT_PUBLIC_SUPABASE_URL") ?? "")
    .replace(/\/rest\/v1\/?$/, "")
    .replace(/\/$/, "");
  const key = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  return { url, key };
}

/** Read one stored value straight from the vault table. Null when absent or unreadable. */
export async function readStoredSecret(key: string): Promise<string | null> {
  const keyBytes = parseVaultKey(envValue(VAULT_KEY_ENV));
  if (!keyBytes) return null;
  const base = vaultBase();
  if (!base) return null;
  try {
    const response = await fetch(
      `${base.url}/rest/v1/${TABLE}?select=ciphertext,iv&key=eq.${encodeURIComponent(key)}&limit=1`,
      {
        headers: { apikey: base.key, Authorization: `Bearer ${base.key}` },
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!response.ok) return null;
    const rows = (await response.json()) as { ciphertext: string; iv: string }[];
    const row = rows[0];
    if (!row) return null;
    return await decryptSecret({ ciphertext: row.ciphertext, iv: row.iv, algorithm: "AES-256-GCM" }, keyBytes);
  } catch {
    return null;
  }
}

export async function resolveSecret(key: string): Promise<ResolvedSecret | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.resolved;

  let resolved: ResolvedSecret | null = null;
  if (vaultKeyPresent()) {
    const stored = await readStoredSecret(key);
    if (stored !== null) resolved = { value: stored, source: "stored" };
  }
  if (!resolved) {
    const fromEnv = envValue(key);
    if (fromEnv) resolved = { value: fromEnv, source: "environment" };
  }
  cache.set(key, { resolved, at: Date.now() });
  return resolved;
}

export async function getSecretValue(key: string): Promise<string | null> {
  return (await resolveSecret(key))?.value ?? null;
}

export function forgetSecret(key: string): void {
  cache.delete(key);
}

/** Supabase credentials for server code: vault first, environment second. */
export async function resolveSupabaseCredentials(): Promise<{ url: string; key: string }> {
  const url = (await getSecretValue("SUPABASE_URL")) ?? (await getSecretValue("NEXT_PUBLIC_SUPABASE_URL"));
  const key = await getSecretValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url) throw new Error("Missing SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL.");
  if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  return { url: url.replace(/\/rest\/v1\/?$/, "").replace(/\/$/, ""), key };
}
