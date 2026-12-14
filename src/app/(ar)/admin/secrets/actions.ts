"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdminPermission } from "@/features/admin/services/admin";
import {
  clearStoredSecret,
  runCheckAndRecord,
  setStoredSecret,
} from "@/features/admin/services/secret-vault";
import { syncSecretsFromEnvironment } from "@/lib/secrets/secret-sync";
import { ensureMasterKeySealed, resealUnderServiceKey } from "@/lib/secrets/master-key";

/**
 * Writes to the secret vault. Values arrive in a form post, are encrypted
 * immediately, and are never echoed back: every notice names the variable only.
 */
function back(notice: string, tone: "ok" | "error"): never {
  redirect(`/admin/secrets?notice=${encodeURIComponent(notice)}&tone=${tone}`);
}

export async function saveSecretAction(formData: FormData): Promise<void> {
  const profile = await requireAdminPermission("settings.manage");
  const key = String(formData.get("key") ?? "").trim();
  const value = String(formData.get("value") ?? "");
  if (!key) back("لم يتم تحديد المتغير.", "error");
  if (value.trim().length === 0) back(`لم تُدخل قيمة لـ ${key}.`, "error");
  try {
    await setStoredSecret(key, value, profile.id);
  } catch (error) {
    back(error instanceof Error ? error.message : `تعذر حفظ ${key}.`, "error");
  }
  revalidatePath("/admin/secrets");
  back(`تم حفظ ${key} مشفرًا.`, "ok");
}

export async function clearSecretAction(formData: FormData): Promise<void> {
  await requireAdminPermission("settings.manage");
  const key = String(formData.get("key") ?? "").trim();
  if (!key) back("لم يتم تحديد المتغير.", "error");
  try {
    await clearStoredSecret(key);
  } catch (error) {
    back(error instanceof Error ? error.message : `تعذر حذف ${key}.`, "error");
  }
  revalidatePath("/admin/secrets");
  back(`تم حذف القيمة المخزنة لـ ${key}، وعاد التطبيق إلى قيمة البيئة إن وُجدت.`, "ok");
}

export async function testSecretAction(formData: FormData): Promise<void> {
  await requireAdminPermission("settings.manage");
  const key = String(formData.get("key") ?? "").trim();
  if (!key) back("لم يتم تحديد المتغير.", "error");
  const result = await runCheckAndRecord(key);
  revalidatePath("/admin/secrets");
  back(`${key}: ${result.message}`, result.ok ? "ok" : "error");
}

/**
 * Fill the vault from the host environment. Insert-only: a value already stored
 * is skipped, so running this can never undo a rotation. Names and counts are
 * reported; no value is ever echoed.
 */
export async function syncSecretsAction(): Promise<void> {
  const profile = await requireAdminPermission("settings.manage");
  const result = await syncSecretsFromEnvironment(profile.id, "manual");
  revalidatePath("/admin/secrets");
  if (result.reason) {
    back(`تعذرت المزامنة: ${result.reason}`, "error");
  }
  if (result.stored.length === 0) {
    back(`لا جديد: كل المتغيرات الموجودة في البيئة محفوظة بالفعل (${result.skipped.length}).`, "ok");
  }
  back(
    `تم حفظ ${result.stored.length} متغيرًا مشفرًا: ${result.stored.join(" · ")}. لم يُستبدل أي متغير محفوظ.`,
    "ok",
  );
}

/** Write the sealed copy of the master key, so a host change cannot take it. */
export async function resealAction(): Promise<void> {
  const profile = await requireAdminPermission("settings.manage");
  const result = await ensureMasterKeySealed(profile.id);
  revalidatePath("/admin/secrets");
  back(result.message, result.ok ? "ok" : "error");
}

/**
 * The Supabase move: open the old seal with the previous service-role key and
 * wrap the same master key under the current one. The previous key arrives in a
 * password field, is used in memory, and is never stored or logged.
 */
export async function resealUnderPreviousKeyAction(formData: FormData): Promise<void> {
  const profile = await requireAdminPermission("settings.manage");
  const previous = String(formData.get("previousKey") ?? "");
  if (!previous.trim()) back("أدخل مفتاح الخدمة السابق أولًا.", "error");
  const result = await resealUnderServiceKey(previous, profile.id);
  revalidatePath("/admin/secrets");
  back(result.message, result.ok ? "ok" : "error");
}
