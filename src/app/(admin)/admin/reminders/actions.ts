"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminStepUp } from "@/features/admin/services/security";
import { enforceAdminRateLimit } from "@/features/admin/services/rate-limit";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { runPostCommitAudit } from "@/features/admin/services/post-commit-audit";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";

const REMINDERS_PATH = "/admin/reminders";

function fail(message: string): never {
  redirect(`${REMINDERS_PATH}?error=${encodeURIComponent(message)}`);
}

type ReminderRow = { id: string; type: string; enabled: boolean };

/**
 * Reminders belong to individual users, so this surface only flips the enabled flag and
 * records who did it. The schedule itself is never rewritten from admin.
 */
export async function toggleReminderAction(formData: FormData) {
  const admin = await requireAdminStepUp("notifications.manage", REMINDERS_PATH);
  await enforceAdminRateLimit(admin, "admin.reminders.toggle", 30, 60);

  const id = String(formData.get("id") ?? "").trim();
  const next = String(formData.get("enabled") ?? "").trim();
  if (!id) fail("معرّف التذكير مطلوب.");
  if (next !== "true" && next !== "false") fail("حالة غير صالحة.");

  const current = await supabaseServerAdminRequest<ReminderRow[]>(
    `/rest/v1/reminders?select=id,type,enabled&id=eq.${encodeURIComponent(id)}&limit=1`,
  );
  const reminder = current[0];
  if (!reminder) fail("التذكير غير موجود.");

  const enabled = next === "true";
  if (reminder.enabled === enabled) {
    revalidatePath(REMINDERS_PATH);
    return;
  }

  const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
    `/rest/v1/reminders?id=eq.${encodeURIComponent(id)}&enabled=eq.${reminder.enabled}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ enabled, updated_at: new Date().toISOString() }),
    },
  );
  if (!Array.isArray(updated) || updated.length === 0) {
    fail("تم تعديل التذكير من مستخدم آخر. حدّث الصفحة ثم أعد المحاولة.");
  }

  await runPostCommitAudit(
    () =>
      recordAdminAuditEvent({
        action: "admin.reminders.toggle",
        permission: "notifications.manage",
        resourceType: "reminders",
        resourceId: id,
        metadata: { type: reminder.type, previousEnabled: reminder.enabled, enabled },
      }),
    (error) => console.error("[admin/reminders] audit event failed after committed mutation:", error),
  );

  revalidatePath(REMINDERS_PATH);
}
