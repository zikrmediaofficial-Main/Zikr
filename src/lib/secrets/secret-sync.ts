import { SECRET_REGISTRY } from "./secret-registry";
import { encryptSecret } from "./secret-crypto";
import { envValue } from "./env-value";
import { resolveMasterKey, vaultReady } from "./master-key";
import { vaultRest, vaultRestBase } from "./vault-rest";
import { forgetSecret } from "./secret-resolver";

/**
 * Copying the host's variables into the vault, on the owner's own session.
 *
 * The owner should never have to type a key he already provisioned. On admin
 * login this reads every registered variable that exists in the environment and
 * writes it encrypted into admin_secrets, so the vault fills itself and then
 * becomes the source of truth.
 *
 * Three rules, because a sync that breaks any of them is worse than no sync:
 *   1. Insert only. A key that already has a stored row is skipped, never
 *      rewritten. Otherwise a login would quietly revert a rotation back to
 *      whatever the host still holds.
 *   2. Idempotent. The primary key makes a duplicate row impossible, and the
 *      insert asks the database to ignore a duplicate instead of failing.
 *   3. Recorded, not quiet. Every run writes a row, including the one that stored
 *      nothing, and the record holds names and counts, never values. It used to
 *      record only a run that stored something or was blocked, on the reasoning
 *      that a no-op is not news - but on 2026-12-18 that made "the sync ran and
 *      stored nothing" indistinguishable from "the sync never ran", which is the
 *      one question the screen exists to answer. The last row was four days old
 *      while two sign-ins had happened, and no reader could tell which.
 */
const SECRETS_TABLE = "admin_secrets";
const RUNS_TABLE = "admin_secret_sync_runs";
const MAX_VALUE_LENGTH = 16_000;

export type SecretSyncOrigin = "login" | "manual";

export type SecretSyncResult = {
  ranAt: string;
  origin: SecretSyncOrigin;
  stored: string[];
  skipped: string[];
  unreachable: string[];
  reason: string | null;
};

export type SecretSyncRun = {
  id: string;
  ran_at: string;
  origin: SecretSyncOrigin;
  stored_keys: string[];
  skipped_count: number;
  blocked_reason: string | null;
};

async function listStoredKeys(): Promise<Set<string>> {
  const response = await vaultRest(`${SECRETS_TABLE}?select=key`);
  if (!response.ok) throw new Error(`تعذر قراءة الخزنة (HTTP ${response.status}).`);
  const rows = (await response.json()) as { key: string }[];
  return new Set(rows.map((row) => row.key));
}

async function recordRun(result: SecretSyncResult): Promise<void> {
  await vaultRest(`${RUNS_TABLE}`, {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify([
      {
        origin: result.origin,
        ran_at: result.ranAt,
        stored_keys: result.stored,
        skipped_count: result.skipped.length,
        blocked_reason: result.reason,
      },
    ]),
  }).catch(() => undefined);
}

export async function syncSecretsFromEnvironment(
  actorId: string | null,
  origin: SecretSyncOrigin = "manual",
): Promise<SecretSyncResult> {
  const ranAt = new Date().toISOString();
  const empty: SecretSyncResult = {
    ranAt,
    origin,
    stored: [],
    skipped: [],
    unreachable: [],
    reason: null,
  };

  const master = await resolveMasterKey(true);
  if (!master.key) {
    const blocked: SecretSyncResult = { ...empty, reason: master.reason ?? "لا يوجد مفتاح تشفير متاح." };
    await recordRun(blocked);
    return blocked;
  }
  if (!vaultRestBase()) {
    const blocked: SecretSyncResult = { ...empty, reason: "بيانات قاعدة البيانات ناقصة." };
    return blocked;
  }

  let existing: Set<string>;
  try {
    existing = await listStoredKeys();
  } catch (error) {
    const blocked: SecretSyncResult = {
      ...empty,
      reason: error instanceof Error ? error.message : "تعذر قراءة الخزنة.",
    };
    await recordRun(blocked);
    return blocked;
  }

  const candidates = SECRET_REGISTRY.filter(
    (entry) => entry.neverStore !== true && entry.syncFromEnvironment !== false,
  );
  const skipped = candidates.filter((entry) => existing.has(entry.key) && envValue(entry.key)).map((entry) => entry.key);
  const unreachable = candidates
    .filter((entry) => !existing.has(entry.key) && !envValue(entry.key))
    .map((entry) => entry.key);
  const toStore = candidates.filter((entry) => !existing.has(entry.key) && envValue(entry.key));

  const rows: Record<string, unknown>[] = [];
  for (const entry of toStore) {
    const value = envValue(entry.key);
    if (!value || value.length > MAX_VALUE_LENGTH) continue;
    const encrypted = await encryptSecret(value, master.key);
    rows.push({
      key: entry.key,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      algorithm: encrypted.algorithm,
      updated_at: ranAt,
      updated_by: actorId,
      last_check_at: null,
      last_check_ok: null,
      last_check_message: null,
    });
  }

  let stored: string[] = [];
  if (rows.length > 0) {
    const response = await vaultRest(`${SECRETS_TABLE}?on_conflict=key`, {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify(rows),
    });
    if (!response.ok) {
      const failed: SecretSyncResult = {
        ...empty,
        skipped,
        unreachable,
        reason: `تعذر الكتابة في الخزنة (HTTP ${response.status}).`,
      };
      await recordRun(failed);
      return failed;
    }
    const inserted = (await response.json().catch(() => null)) as { key: string }[] | null;
    stored = inserted
      ? inserted.map((row) => row.key)
      : rows.map((row) => String(row.key));
  }

  const result: SecretSyncResult = { ranAt, origin, stored, skipped, unreachable, reason: null };
  for (const key of stored) forgetSecret(key);
  // Recorded whether or not anything was stored: a run with nothing to do is still the
  // evidence that the sync ran, and the status line is the only place that shows it.
  await recordRun(result);
  return result;
}

/** The newest runs, for the status line on the screen. Names and counts only. */
export async function recentSyncRuns(limit = 3): Promise<SecretSyncRun[]> {
  if (!vaultRestBase()) return [];
  const response = await vaultRest(
    `${RUNS_TABLE}?select=id,ran_at,origin,stored_keys,skipped_count,blocked_reason&order=ran_at.desc&limit=${limit}`,
  );
  if (!response.ok) return [];
  return (await response.json()) as SecretSyncRun[];
}

export { vaultReady };
