"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { enforceAdminRateLimit } from "@/features/admin/services/rate-limit";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { runPostCommitAudit } from "@/features/admin/services/post-commit-audit";
import {
  closeNote,
  insertNote,
  isNoteEntityType,
  NOTE_ENTITY_LABELS,
  type NoteEntityType,
} from "@/features/admin/services/notes";

const NOTES_PATH = "/admin/notes";

function fail(message: string, back?: string): never {
  const target = back ?? NOTES_PATH;
  const separator = target.includes("?") ? "&" : "?";
  redirect(`${target}${separator}error=${encodeURIComponent(message)}`);
}

function backTo(formData: FormData): string | undefined {
  const value = String(formData.get("back") ?? "").trim();
  // Only an admin path may be a return target: an open redirect is one query parameter away.
  if (!value.startsWith("/admin")) return undefined;
  return value;
}

function authorLabel(profile: { email?: string; display_name: string | null }): string {
  return profile.display_name?.trim() || profile.email || "مشرف";
}

/**
 * إنشاء ملاحظة لا يحتاج تصعيدًا: الملاحظة لا تغيّر الموقع ولا تحذف شيئًا، وهي
 * عمل داخلي. تحتاج صلاحية إدارية، وحدًّا للمعدّل، وسطرًا في سجل التدقيق، وهذا
 * كل المطلوب. التصعيد محفوظ للأفعال التي لا رجعة فيها.
 */
export async function createNoteAction(formData: FormData) {
  const admin = await requireAdminPermission("dashboard.view");
  await enforceAdminRateLimit(admin, "admin.notes.create", 60, 60);

  const entityTypeRaw = String(formData.get("entityType") ?? "").trim();
  const entityId = String(formData.get("entityId") ?? "").trim();
  const entityLabel = String(formData.get("entityLabel") ?? "").trim() || null;
  const body = String(formData.get("body") ?? "").trim();
  const back = backTo(formData);

  if (!isNoteEntityType(entityTypeRaw)) fail("نوع العنصر غير صالح.", back);
  const entityType = entityTypeRaw as NoteEntityType;
  if (!entityId) fail("معرّف العنصر مطلوب.", back);
  if (body.length < 4) fail("الملاحظة قصيرة جدًا: أربعة أحرف على الأقل.", back);
  if (body.length > 2000) fail("الملاحظة أطول من الحد (2000 حرف).", back);

  const note = await insertNote({
    entityType,
    entityId,
    entityLabel,
    body,
    authorUserId: admin.id,
    authorLabel: authorLabel(admin),
  });

  const recorded = await runPostCommitAudit(
    () =>
      recordAdminAuditEvent({
        action: "notes.create",
        permission: "dashboard.view",
        resourceType: `admin_note:${entityType}`,
        resourceId: note.id,
        metadata: {
          entityId,
          entityLabel,
          excerpt: body.slice(0, 140),
          entityLabelAr: NOTE_ENTITY_LABELS[entityType],
        },
      }),
    (error) => console.error("[admin/notes] note saved but audit failed:", error),
  );
  if (!recorded) {
    throw new Error("حُفظت الملاحظة، لكن حدث التدقيق لم يُسجَّل. لا تُعِد الإنشاء؛ أبلغ المسؤول.");
  }

  revalidatePath(NOTES_PATH);
  if (back) revalidatePath(back);
  if (back) redirect(back);
  redirect(NOTES_PATH);
}

export async function resolveNoteAction(formData: FormData) {
  const admin = await requireAdminPermission("dashboard.view");
  await enforceAdminRateLimit(admin, "admin.notes.resolve", 60, 60);

  const id = String(formData.get("id") ?? "").trim();
  const back = backTo(formData);
  if (!id) fail("معرّف الملاحظة مطلوب.", back);

  const closed = await closeNote({
    id,
    resolvedByUserId: admin.id,
    resolvedLabel: authorLabel(admin),
  });

  const recorded = await runPostCommitAudit(
    () =>
      recordAdminAuditEvent({
        action: "notes.resolve",
        permission: "dashboard.view",
        resourceType: "admin_note",
        resourceId: closed.id,
        metadata: { entityType: closed.entity_type, entityId: closed.entity_id },
      }),
    (error) => console.error("[admin/notes] note closed but audit failed:", error),
  );
  if (!recorded) {
    throw new Error("أُغلقت الملاحظة، لكن حدث التدقيق لم يُسجَّل. لا تُعِد الإغلاق؛ أبلغ المسؤول.");
  }

  revalidatePath(NOTES_PATH);
  if (back) revalidatePath(back);
  if (back) redirect(back);
  redirect(NOTES_PATH);
}
