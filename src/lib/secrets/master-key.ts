/**
 * Where the vault's master key comes from, and how it survives a host change.
 *
 * Order:
 *   1. ZIKR_SECRETS_KEY in the hosting environment, when it is set.
 *   2. The sealed copy in public.admin_vault_keys, wrapped with a key derived
 *      from the Supabase service-role key (HKDF-SHA256, see secret-crypto).
 *
 * The second source is the point. A master key that lives only in the host
 * environment is lost the moment the site moves host, and every stored value
 * becomes unreadable ciphertext. With the seal, the only two things needed to
 * reopen the store are the Supabase URL and the service-role key, both of which
 * the owner recovers by signing in to the Supabase account. The sealed copy
 * wraps the same 32 bytes, so values written before the change keep decrypting:
 * nothing is re-encrypted and no key version has to be tracked.
 *
 * This module deliberately carries no `server-only` guard: the same code runs in
 * background scripts, which reach the vault the same way the Worker does.
 */
import {
  VAULT_KEY_ENV,
  fingerprintKey,
  isVaultKeyConfigured,
  openSealedMasterKey,
  parseVaultKey,
  sealMasterKey,
  supabaseProjectRef,
} from "./secret-crypto";
import { envValue } from "./env-value";
import { vaultRest, vaultRestBase } from "./vault-rest";

const TABLE = "admin_vault_keys";
const ROW_ID = "primary";
const CACHE_TTL_MS = 60_000;

export type MasterKeySource = "environment" | "sealed" | "none";

export type MasterKeyState = {
  key: Uint8Array | null;
  source: MasterKeySource;
  reason: string | null;
  /** The sealed row this resolution read, when it read one. Display-only, and the reason the
   *  status call below does not need a second read of the same row. */
  row?: SealedRow | null;
};

type CachedState = MasterKeyState & { at: number };

let cached: CachedState | null = null;

/** Tests and the re-seal action call this after the state changes. */
export function resetMasterKeyCache(): void {
  cached = null;
}

type SealedRow = {
  id: string;
  sealed_key: string;
  iv: string;
  algorithm: string;
  created_at: string;
  project_ref: string | null;
  key_fingerprint: string | null;
};

async function readSealedRow(): Promise<SealedRow | null> {
  const response = await vaultRest(
    `${TABLE}?select=id,sealed_key,iv,algorithm,created_at,project_ref,key_fingerprint&id=eq.${ROW_ID}&limit=1`,
  );
  if (!response.ok) throw new Error(`تعذر قراءة النسخة المختومة (HTTP ${response.status}).`);
  const rows = (await response.json()) as SealedRow[];
  return rows[0] ?? null;
}

export async function resolveMasterKey(force = false): Promise<MasterKeyState> {
  if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { key: cached.key, source: cached.source, reason: cached.reason };
  }

  const remember = (state: MasterKeyState): MasterKeyState => {
    cached = { ...state, at: Date.now() };
    return state;
  };

  const fromEnv = parseVaultKey(envValue(VAULT_KEY_ENV));
  if (fromEnv) return remember({ key: fromEnv, source: "environment", reason: null });

  const base = vaultRestBase();
  if (!base) {
    return remember({
      key: null,
      source: "none",
      reason: `${VAULT_KEY_ENV} غير موجود في بيئة الاستضافة، وبيانات قاعدة البيانات ناقصة، فلا يمكن فتح النسخة المختومة.`,
    });
  }

  try {
    const row = await readSealedRow();
    if (!row) {
      return remember({
        key: null,
        source: "none",
        reason: `${VAULT_KEY_ENV} غير موجود في بيئة الاستضافة، ولا توجد نسخة مختومة بعد.`,
      });
    }
    const key = await openSealedMasterKey(
      { ciphertext: row.sealed_key, iv: row.iv, algorithm: "AES-256-GCM" },
      base.key,
    );
    return remember({ key, source: "sealed", reason: null, row });
  } catch {
    let row: SealedRow | null = null;
    try {
      row = await readSealedRow();
    } catch {
      row = null;
    }
    const currentRef = supabaseProjectRef(base.url);
    if (row?.project_ref && currentRef && row.project_ref !== currentRef) {
      return remember({
        key: null,
        source: "none",
        reason: `${VAULT_KEY_ENV} غير موجود، والخزنة مختومة تحت مشروع ${row.project_ref}، والمشروع الحالي ${currentRef}. المفتاح المختوم لا يُفتح هنا حتى يُعاد ختمه.`,
        row,
      });
    }
    return remember({
      key: null,
      source: "none",
      reason: `${VAULT_KEY_ENV} غير موجود، والنسخة المختومة لا تُفتح بمفتاح الخدمة الحالي${
        row?.key_fingerprint ? ` (بصمة الختم ${row.key_fingerprint})` : ""
      }.`,
      row,
    });
  }
}

export async function vaultReady(): Promise<boolean> {
  return (await resolveMasterKey()).key !== null;
}

/**
 * Write the sealed copy from the environment key, once. Idempotent: an existing
 * row is never replaced here, because replacing it is a rotation decision, not
 * something a login should do silently.
 */
export async function ensureMasterKeySealed(actorId: string | null): Promise<{ ok: boolean; message: string }> {
  const master = await resolveMasterKey(true);
  if (!master.key) {
    return { ok: false, message: master.reason ?? "لا يوجد مفتاح تشفير متاح." };
  }
  if (master.source === "sealed") {
    return { ok: true, message: "النسخة المختومة موجودة بالفعل، وهي التي فتحت الخزنة." };
  }
  const base = vaultRestBase();
  if (!base) return { ok: false, message: "بيانات قاعدة البيانات ناقصة، فلا يمكن ختم أي شيء." };

  try {
    const existing = await readSealedRow();
    if (existing) {
      const currentRef = supabaseProjectRef(base.url);
      if (existing.project_ref && currentRef && existing.project_ref !== currentRef) {
        return {
          ok: false,
          message: `توجد نسخة مختومة تحت مشروع ${existing.project_ref}. لا تُستبدل بختم جديد إلا بمفتاح الخدمة السابق، من زر إعادة الختم.`,
        };
      }
      return { ok: true, message: "توجد نسخة مختومة بالفعل." };
    }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "تعذر قراءة النسخة المختومة." };
  }

  const sealed = await sealMasterKey(master.key, base.key);
  const response = await vaultRest(`${TABLE}?on_conflict=id`, {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify([
      {
        id: ROW_ID,
        sealed_key: sealed.ciphertext,
        iv: sealed.iv,
        algorithm: sealed.algorithm,
        created_by: actorId,
        project_ref: supabaseProjectRef(base.url),
        key_fingerprint: await fingerprintKey(base.key),
      },
    ]),
  });
  if (!response.ok) return { ok: false, message: `تعذر ختم المفتاح (HTTP ${response.status}).` };
  resetMasterKeyCache();
  return { ok: true, message: "تم ختم نسخة من المفتاح داخل قاعدة البيانات." };
}

export type MasterKeyStatus = {
  source: MasterKeySource;
  sealedAt: string | null;
  reason: string | null;
  envConfigured: boolean;
  /** The Supabase project the seal was made under, and the one we are on now. */
  sealedProjectRef: string | null;
  currentProjectRef: string | null;
  sealedKeyFingerprint: string | null;
  projectMatches: boolean | null;
  fingerprintMatches: boolean | null;
};

export async function masterKeyStatus(): Promise<MasterKeyStatus> {
  const state = await resolveMasterKey(true);
  // resolveMasterKey has just read this row on the sealed path, so it is reused rather than fetched
  // again; the environment path reads no row, and there the display fields still need one read.
  const row: SealedRow | null = state.row ?? (await readSealedRow().catch(() => null));
  const base = vaultRestBase();
  const currentRef = base ? supabaseProjectRef(base.url) : null;
  const currentFingerprint = base ? await fingerprintKey(base.key) : null;
  return {
    source: state.source,
    sealedAt: row?.created_at ?? null,
    reason: state.reason,
    envConfigured: isVaultKeyConfigured(envValue(VAULT_KEY_ENV)),
    sealedProjectRef: row?.project_ref ?? null,
    currentProjectRef: currentRef,
    sealedKeyFingerprint: row?.key_fingerprint ?? null,
    projectMatches: row?.project_ref && currentRef ? row.project_ref === currentRef : null,
    fingerprintMatches:
      row?.key_fingerprint && currentFingerprint ? row.key_fingerprint === currentFingerprint : null,
  };
}

/**
 * Re-seal under the credentials this deployment is on now.
 *
 * This is the Supabase move. The data (admin_secrets and admin_vault_keys) has
 * been restored into the new project, so the ciphertext is there but the wrapper
 * key is not: the new project's service-role key derives a different one. With
 * the previous service-role key supplied once, the old seal opens, the same
 * master key is wrapped again under the new key, and every stored value keeps
 * decrypting untouched.
 *
 * The previous key is used in memory only. It is never stored, never logged, and
 * never written into a row.
 */
export async function resealUnderServiceKey(
  previousServiceRoleKey: string,
  actorId: string | null,
): Promise<{ ok: boolean; message: string }> {
  const previous = (previousServiceRoleKey ?? "").trim();
  if (previous.length < 32) {
    return { ok: false, message: "مفتاح الخدمة السابق غير صالح: أقصر من أن يكون مفتاحًا." };
  }
  const base = vaultRestBase();
  if (!base) return { ok: false, message: "بيانات قاعدة البيانات الحالية ناقصة، فلا يمكن إعادة الختم." };

  let master = parseVaultKey(envValue(VAULT_KEY_ENV));
  if (!master) {
    let row: SealedRow | null = null;
    try {
      row = await readSealedRow();
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "تعذر قراءة النسخة المختومة." };
    }
    if (!row) return { ok: false, message: "لا توجد نسخة مختومة في هذه القاعدة، فلا شيء لإعادة ختمه." };
    try {
      master = await openSealedMasterKey(
        { ciphertext: row.sealed_key, iv: row.iv, algorithm: "AES-256-GCM" },
        previous,
      );
    } catch {
      return { ok: false, message: "المفتاح السابق لا يفتح النسخة المختومة. تأكد أنه مفتاح الخدمة للمشروع القديم نفسه." };
    }
  }

  const sealed = await sealMasterKey(master, base.key);
  const response = await vaultRest(`${TABLE}?on_conflict=id`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([
      {
        id: ROW_ID,
        sealed_key: sealed.ciphertext,
        iv: sealed.iv,
        algorithm: sealed.algorithm,
        created_by: actorId,
        created_at: new Date().toISOString(),
        project_ref: supabaseProjectRef(base.url),
        key_fingerprint: await fingerprintKey(base.key),
      },
    ]),
  });
  if (!response.ok) return { ok: false, message: `تعذر إعادة الختم (HTTP ${response.status}).` };
  resetMasterKeyCache();
  return {
    ok: true,
    message: `أُعيد ختم المفتاح تحت المشروع ${supabaseProjectRef(base.url) ?? "الحالي"}، وكل القيم المخزنة تُفتح كما هي.`,
  };
}
