import "server-only";

import { SECRET_REGISTRY, getSecretDefinition } from "@/lib/secrets/secret-registry";
import { VAULT_KEY_ENV, encryptSecret } from "@/lib/secrets/secret-crypto";
import { envValue } from "@/lib/secrets/env-value";
import { resetMasterKeyCache, resolveMasterKey, vaultReady } from "@/lib/secrets/master-key";
import {
  forgetSecret,
  getSecretValue,
  readStoredSecret,
  resolveSecret,
  vaultKeyPresent,
  type ResolvedSecret,
} from "@/lib/secrets/secret-resolver";

export { getSecretValue, readStoredSecret, resolveSecret, vaultKeyPresent, vaultReady, resetMasterKeyCache };
export type { ResolvedSecret };

/**
 * The admin secret vault.
 *
 * Values are stored encrypted in public.admin_secrets (service role only) and
 * resolved automatically: a stored value wins, the environment is the fallback.
 * Nothing here ever returns a value to a caller that renders it, and every
 * failure message names the variable, never its contents.
 *
 * Bootstrap: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY have to be in the
 * environment, because that is what reads this table in the first place. The
 * master key itself does not: when ZIKR_SECRETS_KEY is absent the sealed copy in
 * admin_vault_keys is opened with a key derived from the service-role key, so a
 * host change does not take the vault with it.
 */
const TABLE = "admin_secrets";
const TEST_TIMEOUT_MS = 12_000;

export type StoredSecretRow = {
  key: string;
  ciphertext: string;
  iv: string;
  algorithm: string;
  updated_at: string;
  updated_by: string | null;
  last_check_at: string | null;
  last_check_ok: boolean | null;
  last_check_message: string | null;
};

export type SecretStatus = {
  key: string;
  label: string;
  group: string;
  description: string;
  required: boolean;
  testable: boolean;
  publicAtBuild: boolean;
  bootstrap: boolean;
  irrecoverable: boolean;
  neverStore: boolean;
  source: "stored" | "environment" | "missing";
  updatedAt: string | null;
  lastCheckAt: string | null;
  lastCheckOk: boolean | null;
  lastCheckMessage: string | null;
};

function restBase(): { url: string; key: string } | null {
  const url = (envValue("SUPABASE_URL") ?? envValue("NEXT_PUBLIC_SUPABASE_URL") ?? "")
    .replace(/\/rest\/v1\/?$/, "")
    .replace(/\/$/, "");
  const key = envValue("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  return { url, key };
}

async function rest(path: string, init: RequestInit = {}): Promise<Response> {
  const base = restBase();
  if (!base) {
    throw new Error("قاعدة البيانات غير مهيأة: SUPABASE_URL أو SUPABASE_SERVICE_ROLE_KEY غير موجود.");
  }
  const headers = new Headers(init.headers);
  headers.set("apikey", base.key);
  headers.set("Authorization", `Bearer ${base.key}`);
  headers.set("Content-Type", "application/json");
  return fetch(`${base.url}/rest/v1/${path}`, {
    ...init,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(TEST_TIMEOUT_MS),
  });
}

export async function listStoredSecretRows(): Promise<StoredSecretRow[]> {
  const response = await rest(
    `${TABLE}?select=key,ciphertext,iv,algorithm,updated_at,updated_by,last_check_at,last_check_ok,last_check_message&order=key.asc`,
  );
  if (!response.ok) {
    throw new Error(`تعذر قراءة الخزنة (HTTP ${response.status}).`);
  }
  return (await response.json()) as StoredSecretRow[];
}

export async function vaultEnabled(): Promise<{ enabled: boolean; reason: string | null }> {
  const master = await resolveMasterKey();
  if (!master.key) {
    return {
      enabled: false,
      reason: `التخزين المشفر غير مفعّل: ${VAULT_KEY_ENV} غير موجود في بيئة الاستضافة، ولا توجد نسخة مختومة تُفتح.`,
    };
  }
  return { enabled: true, reason: null };
}

export async function setStoredSecret(key: string, value: string, actorId: string | null): Promise<void> {
  const definition = getSecretDefinition(key);
  if (!definition) throw new Error(`متغير غير معروف: ${key}`);
  if (definition.neverStore) {
    throw new Error(`${key} هو مفتاح الخزنة نفسه، ولا يُحفظ داخلها.`);
  }
  const master = await resolveMasterKey();
  if (!master.key) throw new Error(`لا يوجد مفتاح تشفير متاح: ${master.reason ?? VAULT_KEY_ENV}`);
  const trimmed = value.trim();
  if (trimmed.length === 0) throw new Error("القيمة فارغة.");

  const encrypted = await encryptSecret(trimmed, master.key);
  const response = await rest(`${TABLE}?on_conflict=key`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify([
      {
        key,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        algorithm: encrypted.algorithm,
        updated_at: new Date().toISOString(),
        updated_by: actorId,
        last_check_at: null,
        last_check_ok: null,
        last_check_message: null,
      },
    ]),
  });
  if (!response.ok) {
    throw new Error(`تعذر حفظ القيمة (HTTP ${response.status}).`);
  }
  forgetSecret(key);
}

export async function clearStoredSecret(key: string): Promise<void> {
  const response = await rest(`${TABLE}?key=eq.${encodeURIComponent(key)}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`تعذر حذف القيمة (HTTP ${response.status}).`);
  forgetSecret(key);
}

export async function recordCheck(key: string, ok: boolean, message: string): Promise<void> {
  await rest(`${TABLE}?key=eq.${encodeURIComponent(key)}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      last_check_at: new Date().toISOString(),
      last_check_ok: ok,
      last_check_message: message.slice(0, 300),
    }),
  }).catch(() => undefined);
}

export async function secretStatuses(): Promise<SecretStatus[]> {
  let rows: StoredSecretRow[] = [];
  let storedError: string | null = null;
  try {
    rows = await listStoredSecretRows();
  } catch (error) {
    storedError = error instanceof Error ? error.message : "تعذر قراءة الخزنة.";
  }
  const byKey = new Map(rows.map((row) => [row.key, row]));

  return SECRET_REGISTRY.map((definition) => {
    const row = byKey.get(definition.key);
    const fromEnv = envValue(definition.key) !== null;
    const source: SecretStatus["source"] = row
      ? "stored"
      : fromEnv
        ? "environment"
        : "missing";
    return {
      key: definition.key,
      label: definition.label,
      group: definition.group,
      description: definition.description,
      required: definition.required,
      testable: definition.testable,
      publicAtBuild: Boolean(definition.publicAtBuild),
      bootstrap: Boolean(definition.bootstrap),
      irrecoverable: Boolean(definition.irrecoverable),
      neverStore: Boolean(definition.neverStore),
      source,
      updatedAt: row?.updated_at ?? null,
      lastCheckAt: row?.last_check_at ?? null,
      lastCheckOk: row?.last_check_ok ?? null,
      lastCheckMessage: row?.last_check_message ?? null,
    };
  }).map((status) => (storedError ? { ...status, lastCheckMessage: status.lastCheckMessage ?? storedError } : status));
}

async function fetchJson(url: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; body: unknown }> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(TEST_TIMEOUT_MS),
  });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { ok: response.ok, status: response.status, body };
}

function missingDependency(key: string, needed: string[]): string {
  return `اختبار ${key} يحتاج ${needed.join(" و ")} أيضًا.`;
}

/**
 * Prove a value actually reaches its service. The message never contains the
 * value; it says pass, fail, or which other variable is missing.
 */
export async function checkSecret(key: string): Promise<{ ok: boolean; message: string }> {
  const definition = getSecretDefinition(key);
  if (!definition) return { ok: false, message: `متغير غير معروف: ${key}` };

  const value = await getSecretValue(key);
  if (!value) return { ok: false, message: `القيمة ${key} غير موجودة.` };

  try {
    switch (key) {
      case "SUPABASE_URL":
      case "NEXT_PUBLIC_SUPABASE_URL": {
        const anon = await getSecretValue("NEXT_PUBLIC_SUPABASE_ANON_KEY");
        const service = await getSecretValue("SUPABASE_SERVICE_ROLE_KEY");
        const apiKey = service ?? anon;
        if (!apiKey) return { ok: false, message: missingDependency(key, ["NEXT_PUBLIC_SUPABASE_ANON_KEY"]) };
        const base = value.replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "");
        const result = await fetchJson(`${base}/rest/v1/?select=1`, { headers: { apikey: apiKey } });
        return result.ok
          ? { ok: true, message: "العنوان يستجيب ويقبل المفتاح." }
          : { ok: false, message: `العنوان رد بـ HTTP ${result.status}.` };
      }
      case "NEXT_PUBLIC_SUPABASE_ANON_KEY":
      case "SUPABASE_SERVICE_ROLE_KEY": {
        const url = (await getSecretValue("SUPABASE_URL")) ?? (await getSecretValue("NEXT_PUBLIC_SUPABASE_URL"));
        if (!url) return { ok: false, message: missingDependency(key, ["SUPABASE_URL"]) };
        const base = url.replace(/\/rest\/v1\/?$/, "").replace(/\/$/, "");
        const path = key === "SUPABASE_SERVICE_ROLE_KEY" ? "/rest/v1/admin_secrets?select=key&limit=1" : "/rest/v1/";
        const result = await fetchJson(`${base}${path}`, { headers: { apikey: value } });
        return result.ok
          ? { ok: true, message: "المفتاح صالح على قاعدة البيانات." }
          : { ok: false, message: `قاعدة البيانات رفضت المفتاح (HTTP ${result.status}).` };
      }
      case "CLOUDFLARE_API_TOKEN": {
        const result = await fetchJson("https://api.cloudflare.com/client/v4/user/tokens/verify", {
          headers: { Authorization: `Bearer ${value}` },
        });
        const success = Boolean((result.body as { success?: boolean } | null)?.success);
        return result.ok && success
          ? { ok: true, message: "التوكن فعّال في كلاودفلير." }
          : { ok: false, message: `كلاودفلير رفض التوكن (HTTP ${result.status}).` };
      }
      case "CLOUDFLARE_ACCOUNT_ID": {
        const token = await getSecretValue("CLOUDFLARE_API_TOKEN");
        if (!token) return { ok: false, message: missingDependency(key, ["CLOUDFLARE_API_TOKEN"]) };
        const result = await fetchJson(`https://api.cloudflare.com/client/v4/accounts/${value}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        return result.ok
          ? { ok: true, message: "الحساب موجود والتوكن يصل إليه." }
          : { ok: false, message: `الحساب غير مقروء (HTTP ${result.status}).` };
      }
      case "CLOUDFLARE_ZONE_ID": {
        const token = await getSecretValue("CLOUDFLARE_API_TOKEN");
        if (!token) return { ok: false, message: missingDependency(key, ["CLOUDFLARE_API_TOKEN"]) };
        const result = await fetchJson(`https://api.cloudflare.com/client/v4/zones/${value}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const name = (result.body as { result?: { name?: string } } | null)?.result?.name;
        return result.ok
          ? { ok: true, message: `النطاق ${name ?? "موجود"} مقروء بالتوكن.` }
          : { ok: false, message: `النطاق غير مقروء (HTTP ${result.status}).` };
      }
      case "CLOUDFLARE_PAGES_PROJECT": {
        const token = await getSecretValue("CLOUDFLARE_API_TOKEN");
        const account = await getSecretValue("CLOUDFLARE_ACCOUNT_ID");
        if (!token || !account) return { ok: false, message: missingDependency(key, ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"]) };
        const result = await fetchJson(
          `https://api.cloudflare.com/client/v4/accounts/${account}/pages/projects/${encodeURIComponent(value)}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        return result.ok
          ? { ok: true, message: "مشروع الصفحات موجود والتوكن يصل إليه." }
          : { ok: false, message: `مشروع الصفحات غير مقروء (HTTP ${result.status}).` };
      }
      case "NEXT_PUBLIC_SITE_URL":
      case "FREE_VIDEO_PROVIDER_URL":
      case "COMFYUI_BASE_URL": {
        const result = await fetchJson(value.replace(/\/$/, ""));
        return result.status < 500
          ? { ok: true, message: `الخدمة ترد (HTTP ${result.status}).` }
          : { ok: false, message: `الخدمة لا ترد (HTTP ${result.status}).` };
      }
      case "CLOUDINARY_CLOUD_NAME": {
        const apiKey = await getSecretValue("CLOUDINARY_API_KEY");
        const apiSecret = await getSecretValue("CLOUDINARY_API_SECRET");
        if (!apiKey || !apiSecret) return { ok: false, message: missingDependency(key, ["CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) };
        const basic = btoa(`${apiKey}:${apiSecret}`);
        const result = await fetchJson(`https://api.cloudinary.com/v1_1/${encodeURIComponent(value)}/ping`, {
          headers: { Authorization: `Basic ${basic}` },
        });
        const status = (result.body as { status?: string } | null)?.status;
        return result.ok && status === "ok"
          ? { ok: true, message: "كلاوديناري يقبل الحساب والمفتاح." }
          : { ok: false, message: `كلاوديناري رفض الطلب (HTTP ${result.status}).` };
      }
      case "CLOUDINARY_API_KEY":
      case "CLOUDINARY_API_SECRET": {
        const cloud = await getSecretValue("CLOUDINARY_CLOUD_NAME");
        const apiKey = await getSecretValue("CLOUDINARY_API_KEY");
        const apiSecret = await getSecretValue("CLOUDINARY_API_SECRET");
        if (!cloud || !apiKey || !apiSecret) return { ok: false, message: missingDependency(key, ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) };
        const basic = btoa(`${apiKey}:${apiSecret}`);
        const result = await fetchJson(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/ping`, {
          headers: { Authorization: `Basic ${basic}` },
        });
        return result.ok
          ? { ok: true, message: "المفتاح والسر يصلان إلى كلاوديناري." }
          : { ok: false, message: `كلاوديناري رفض البيانات (HTTP ${result.status}).` };
      }
      case "GEMINI_API_KEY": {
        const result = await fetchJson(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(value)}`,
        );
        return result.ok
          ? { ok: true, message: "مفتاح Gemini مقبول." }
          : { ok: false, message: `جوجل رفضت المفتاح (HTTP ${result.status}).` };
      }
      case "HF_TOKEN": {
        const result = await fetchJson("https://huggingface.co/api/whoami-v2", {
          headers: { Authorization: `Bearer ${value}` },
        });
        return result.ok
          ? { ok: true, message: "توكن Hugging Face صالح." }
          : { ok: false, message: `Hugging Face رفض التوكن (HTTP ${result.status}).` };
      }
      case "GITHUB_TOKEN":
      case "GITHUB_DISPATCH_TOKEN": {
        const result = await fetchJson("https://api.github.com/user", {
          headers: {
            Authorization: `Bearer ${value}`,
            Accept: "application/vnd.github+json",
            "User-Agent": "zikr-admin",
          },
        });
        return result.ok
          ? { ok: true, message: "التوكن صالح على جيتهاب." }
          : { ok: false, message: `جيتهاب رفض التوكن (HTTP ${result.status}).` };
      }
      case "YOUTUBE_API_KEY": {
        const result = await fetchJson(
          `https://www.googleapis.com/youtube/v3/channels?part=id&mine=true&key=${encodeURIComponent(value)}`,
        );
        return result.status === 200 || result.status === 403
          ? { ok: true, message: "مفتاح يوتيوب مقبول." }
          : { ok: false, message: `يوتيوب رفض المفتاح (HTTP ${result.status}).` };
      }
      case "YOUTUBE_CHANNEL_ID": {
        const apiKey = await getSecretValue("YOUTUBE_API_KEY");
        if (!apiKey) return { ok: false, message: missingDependency(key, ["YOUTUBE_API_KEY"]) };
        const result = await fetchJson(
          `https://www.googleapis.com/youtube/v3/channels?part=id&id=${encodeURIComponent(value)}&key=${encodeURIComponent(apiKey)}`,
        );
        const items = (result.body as { items?: unknown[] } | null)?.items;
        return result.ok && Array.isArray(items) && items.length > 0
          ? { ok: true, message: "القناة موجودة." }
          : { ok: false, message: `القناة غير موجودة أو غير مقروءة (HTTP ${result.status}).` };
      }
      case "FACEBOOK_PAGE_ACCESS_TOKEN":
      case "FACEBOOK_PAGE_ID": {
        const token = await getSecretValue("FACEBOOK_PAGE_ACCESS_TOKEN");
        const page = await getSecretValue("FACEBOOK_PAGE_ID");
        if (!token || !page) return { ok: false, message: missingDependency(key, ["FACEBOOK_PAGE_ACCESS_TOKEN", "FACEBOOK_PAGE_ID"]) };
        const result = await fetchJson(
          `https://graph.facebook.com/v26.0/${encodeURIComponent(page)}?fields=id,name&access_token=${encodeURIComponent(token)}`,
        );
        const name = (result.body as { name?: string } | null)?.name;
        return result.ok
          ? { ok: true, message: `الصفحة ${name ?? page} مقروءة بالتوكن.` }
          : { ok: false, message: `ميتا رفضت الطلب (HTTP ${result.status}).` };
      }
      case "INTERNAL_JOB_SECRET":
      case "WEBHOOK_SECRET":
      case "OAUTH_STATE_SECRET": {
        if (value.length < 32) return { ok: false, message: "السر أقصر من ٣٢ حرفًا، وهو غير كافٍ." };
        return { ok: true, message: "الطول كافٍ (لا يوجد اختبار خارجي لهذا السر)." };
      }
      default:
        return { ok: true, message: "لا يوجد اختبار خارجي لهذا المتغير؛ تم التحقق من وجوده فقط." };
    }
  } catch (error) {
    const name = error instanceof Error ? error.name : "خطأ";
    return { ok: false, message: `تعذر الاختبار (${name}).` };
  }
}

export async function runCheckAndRecord(key: string): Promise<{ ok: boolean; message: string }> {
  const result = await checkSecret(key);
  await recordCheck(key, result.ok, result.message);
  return result;
}
