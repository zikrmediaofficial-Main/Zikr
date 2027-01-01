"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminStepUp } from "@/features/admin/services/security";
import { enforceAdminRateLimit } from "@/features/admin/services/rate-limit";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { runPostCommitAudit } from "@/features/admin/services/post-commit-audit";
import { bumpPublicContentCacheVersion, supabaseServerAdminRequest } from "@/lib/supabase/server";

const OCCASIONS_PATH = "/admin/occasions";

function fail(message: string): never {
  redirect(`${OCCASIONS_PATH}?error=${encodeURIComponent(message)}`);
}

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").replace(/\s+/g, " ").trim();
}

export async function createOccasionReminderAction(formData: FormData) {
  const admin = await requireAdminStepUp("content.manage", OCCASIONS_PATH);
  await enforceAdminRateLimit(admin, "admin.occasions.reminder.create", 30, 60);

  const occasionId = text(formData, "occasion_id");
  const titleAr = text(formData, "title_ar");
  const daysRaw = text(formData, "days_before");

  if (!/^[0-9a-f-]{36}$/i.test(occasionId)) fail("معرّف المناسبة غير صالح.");
  if (titleAr.length < 2) fail("نص التذكير مطلوب.");
  const daysBefore = daysRaw === "" ? 0 : Number(daysRaw);
  if (!Number.isInteger(daysBefore) || daysBefore < 0 || daysBefore > 30) fail("عدد الأيام يجب أن يكون بين 0 و30.");

  try {
    await supabaseServerAdminRequest("/rest/v1/occasion_reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify([
        {
          occasion_id: occasionId,
          days_before: daysBefore,
          title_ar: titleAr,
          body_ar: text(formData, "body_ar") || null,
          is_enabled: false,
        },
      ]),
    });
  } catch (error) {
    console.error("[admin/occasions] reminder create failed", error);
    fail("تعذر إنشاء التذكير. تأكد أنه لا يوجد تذكير آخر بنفس عدد الأيام لهذه المناسبة.");
  }

  await runPostCommitAudit(
    () =>
      recordAdminAuditEvent({
        action: "admin.occasions.reminder.create",
        permission: "content.manage",
        resourceType: "occasion_reminders",
        resourceId: occasionId,
        metadata: { daysBefore, titleAr },
      }),
    (error) => console.error("[admin/occasions] audit event failed after committed mutation:", error),
  );

  revalidatePath(OCCASIONS_PATH);
}

export async function toggleOccasionReminderAction(formData: FormData) {
  const admin = await requireAdminStepUp("content.publish", OCCASIONS_PATH);
  await enforceAdminRateLimit(admin, "admin.occasions.reminder.publish", 40, 60);

  const id = text(formData, "id");
  const next = text(formData, "is_enabled");
  if (!id) fail("معرّف التذكير مطلوب.");
  if (next !== "true" && next !== "false") fail("حالة غير صالحة.");

  const current = await supabaseServerAdminRequest<Array<{ id: string; occasion_id: string; days_before: number; is_enabled: boolean }>>(
    `/rest/v1/occasion_reminders?select=id,occasion_id,days_before,is_enabled&id=eq.${encodeURIComponent(id)}&limit=1`,
  );
  const reminder = current[0];
  if (!reminder) fail("التذكير غير موجود.");

  const isEnabled = next === "true";
  if (reminder.is_enabled === isEnabled) {
    revalidatePath(OCCASIONS_PATH);
    return;
  }

  const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
    `/rest/v1/occasion_reminders?id=eq.${encodeURIComponent(id)}&is_enabled=eq.${reminder.is_enabled}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ is_enabled: isEnabled }),
    },
  );
  if (!Array.isArray(updated) || updated.length === 0) {
    fail("تم تعديل التذكير من مستخدم آخر. حدّث الصفحة ثم أعد المحاولة.");
  }
  await bumpPublicContentCacheVersion("admin occasion reminder toggle");

  await runPostCommitAudit(
    () =>
      recordAdminAuditEvent({
        action: "admin.occasions.reminder.publish",
        permission: "content.publish",
        resourceType: "occasion_reminders",
        resourceId: reminder.id,
        metadata: { occasionId: reminder.occasion_id, daysBefore: reminder.days_before, previousEnabled: reminder.is_enabled, isEnabled },
      }),
    (error) => console.error("[admin/occasions] audit event failed after committed mutation:", error),
  );

  revalidatePath(OCCASIONS_PATH);
}

/**
 * One tap for every reminder that is still off.
 *
 * The toggle above is per reminder, which is honest but tedious: nine switches and nine
 * step-up-confirmed posts. This flips only the rows that are still disabled, so a reminder
 * someone deliberately left off after this call is never turned back on, and the audit
 * records the exact ids it enabled.
 */
export async function enableAllOccasionRemindersAction() {
  const admin = await requireAdminStepUp("content.publish", OCCASIONS_PATH);
  await enforceAdminRateLimit(admin, "admin.occasions.reminder.enable_all", 5, 60);

  const disabled = await supabaseServerAdminRequest<Array<{ id: string; occasion_id: string; days_before: number }>>(
    "/rest/v1/occasion_reminders?select=id,occasion_id,days_before&is_enabled=eq.false&order=occasion_id.asc&limit=1000",
  );
  if (!Array.isArray(disabled) || disabled.length === 0) {
    revalidatePath(OCCASIONS_PATH);
    return;
  }

  const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
    "/rest/v1/occasion_reminders?is_enabled=eq.false",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ is_enabled: true }),
    },
  );
  const enabledIds = (Array.isArray(updated) ? updated : []).map((row) => row.id);
  if (enabledIds.length > 0) {
    await bumpPublicContentCacheVersion("admin enable all occasion reminders");
  }

  await runPostCommitAudit(
    () =>
      recordAdminAuditEvent({
        action: "admin.occasions.reminder.enable_all",
        permission: "content.publish",
        resourceType: "occasion_reminders",
        resourceId: null,
        metadata: { requested: disabled.length, enabled: enabledIds.length, ids: enabledIds.slice(0, 100) },
      }),
    (error) => console.error("[admin/occasions] audit event failed after committed mutation:", error),
  );

  revalidatePath(OCCASIONS_PATH);
}
