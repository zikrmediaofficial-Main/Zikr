"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { requireAdminPermission } from "@/features/admin/services/admin";
import {
  clearStoredSecret,
  runCheckAndRecord,
  setStoredSecret,
} from "@/features/admin/services/secret-vault";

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
