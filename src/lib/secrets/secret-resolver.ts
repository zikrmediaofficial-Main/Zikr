/**
 * Secret resolution shared by runtime code.
 *
 * Kept free of `server-only` so GitHub Actions and CLI workers can import it the
 * same way they import the Supabase REST helper. The rule is one line: a value
 * stored in the vault wins, the environment is the fallback, and a value that
 * cannot be decrypted falls back silently so the app still starts.
 *
 * The master key comes from master-key.ts, which knows both sources: the host
 * environment and the sealed copy in the database. That is what keeps the store
 * readable after the site moves host.
 */
import { VAULT_KEY_ENV, decryptSecret, isVaultKeyConfigured } from "./secret-crypto";
import { envValue } from "./env-value";
import { resolveMasterKey } from "./master-key";
import { vaultRest } from "./vault-rest";

export { envValue };
export { vaultReady } from "./master-key";

const TABLE = "admin_secrets";
const CACHE_TTL_MS = 60_000;

export type ResolvedSecret = { value: string; source: "stored" | "environment" };

const cache = new Map<string, { resolved: ResolvedSecret | null; at: number }>();

/**
 * Bumped whenever a value is forgotten, so a caller that memoises a resolved key can tell that
 * the store has changed underneath it. Rotation goes through forgetSecret, which is why the
 * process-level cache in the admin REST client does not need a timer of its own.
 */
let epoch = 0;
export function secretEpoch(): number {
  return epoch;
}

/**
 * Keys the vault cannot be the source of, because reaching the vault needs them.
 *
 * The service-role key opens the PostgREST connection the vault lives behind, so resolving it
 * from the vault is circular: with no master key in the host, resolving any secret falls back to
 * the sealed copy, and reading that copy needs this same key. That made an admin REST call fetch
 * the vault before its own request, which is both a round trip in front of every call and a hang
 * a caller's abort could not reach. For these keys the environment is read first; the vault is
 * still consulted when the host has nothing, so a deployment that has removed the variable keeps
 * working.
 */
const BOOTSTRAP_KEYS = new Set([
  "SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
]);

/** True when a master key exists, in the host environment or as the sealed copy. */
export async function vaultAvailable(): Promise<boolean> {
  return (await resolveMasterKey()).key !== null;
}

/**
 * The synchronous form answers only the environment question. It stays for the
 * callers that render a status line before awaiting anything; anything that
 * writes or reads a value uses vaultAvailable().
 */
export function vaultKeyPresent(): boolean {
  return isVaultKeyConfigured(envValue(VAULT_KEY_ENV));
}

/** Read one stored value straight from the vault table. Null when absent or unreadable. */
export async function readStoredSecret(key: string): Promise<string | null> {
  const master = await resolveMasterKey();
  if (!master.key) return null;
  try {
    const response = await vaultRest(
      `${TABLE}?select=ciphertext,iv&key=eq.${encodeURIComponent(key)}&limit=1`,
      {},
      8_000,
    );
    if (!response.ok) return null;
    const rows = (await response.json()) as { ciphertext: string; iv: string }[];
    const row = rows[0];
    if (!row) return null;
    return await decryptSecret({ ciphertext: row.ciphertext, iv: row.iv, algorithm: "AES-256-GCM" }, master.key);
  } catch {
    return null;
  }
}

/**
 * Every stored value, decrypted in one pass.
 *
 * Only the plaintext export uses this: it needs the whole store at once, and a
 * request per key would be both slow and noisy. A row that will not decrypt is
 * left out rather than exported as a broken line.
 */
export async function readAllStoredSecrets(): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const master = await resolveMasterKey();
  if (!master.key) return out;
  try {
    const response = await vaultRest(`${TABLE}?select=key,ciphertext,iv`, {}, 15_000);
    if (!response.ok) return out;
    const rows = (await response.json()) as { key: string; ciphertext: string; iv: string }[];
    for (const row of rows) {
      try {
        out.set(
          row.key,
          await decryptSecret({ ciphertext: row.ciphertext, iv: row.iv, algorithm: "AES-256-GCM" }, master.key),
        );
      } catch {
        // Skip it: a value we cannot open is not a value to hand over.
      }
    }
  } catch {
    return out;
  }
  return out;
}

export async function resolveSecret(key: string): Promise<ResolvedSecret | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.resolved;

  let resolved: ResolvedSecret | null = null;
  if (BOOTSTRAP_KEYS.has(key)) {
    const fromEnv = envValue(key);
    if (fromEnv) resolved = { value: fromEnv, source: "environment" };
  }
  if (!resolved) {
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
  epoch += 1;
}

/** Supabase credentials for server code: vault first, environment second. */
export async function resolveSupabaseCredentials(): Promise<{ url: string; key: string }> {
  const url = (await getSecretValue("SUPABASE_URL")) ?? (await getSecretValue("NEXT_PUBLIC_SUPABASE_URL"));
  const key = await getSecretValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url) throw new Error("Missing SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL.");
  if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");
  return { url: url.replace(/\/rest\/v1\/?$/, "").replace(/\/$/, ""), key };
}
