"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminStepUp } from "@/features/admin/services/security";
import { enforceAdminRateLimit } from "@/features/admin/services/rate-limit";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { runPostCommitAudit } from "@/features/admin/services/post-commit-audit";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";

const RELATIONS_PATH = "/admin/relations";

const SLUG_PATTERN = /^[a-z0-9]+(?:[-_/][a-z0-9]+)*$/;

function fail(message: string): never {
  redirect(`${RELATIONS_PATH}?error=${encodeURIComponent(message)}`);
}

function text(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").replace(/\s+/g, " ").trim();
}

function slug(formData: FormData, key: string): string {
  const value = text(formData, key).toLowerCase();
  if (!SLUG_PATTERN.test(value)) fail(`قيمة ${key} غير صالحة: حروف إنجليزية صغيرة وأرقام وشرطات فقط.`);
  return value;
}

export async function createRelationAction(formData: FormData) {
  const admin = await requireAdminStepUp("content.manage", RELATIONS_PATH);
  await enforceAdminRateLimit(admin, "admin.relations.create", 40, 60);

  const sourceType = slug(formData, "source_type");
  const sourceSlug = slug(formData, "source_slug");
  const targetType = slug(formData, "target_type");
  const targetSlug = slug(formData, "target_slug");
  const relationKind = text(formData, "relation_kind").toLowerCase() || "related";
  if (!SLUG_PATTERN.test(relationKind)) fail("نوع العلاقة غير صالح.");

  if (sourceType === targetType && sourceSlug === targetSlug) fail("لا يمكن ربط المحتوى بنفسه.");

  const weightRaw = text(formData, "weight");
  const weight = weightRaw ? Number(weightRaw) : 0;
  if (!Number.isInteger(weight) || weight < 0 || weight > 9999) fail("الترتيب يجب أن يكون رقمًا بين 0 و9999.");

  try {
    await supabaseServerAdminRequest("/rest/v1/content_relations", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify([
        {
          source_type: sourceType,
          source_slug: sourceSlug,
          target_type: targetType,
          target_slug: targetSlug,
          relation_kind: relationKind,
          weight,
          is_published: false,
        },
      ]),
    });
  } catch (error) {
    console.error("[admin/relations] create failed", error);
    fail("تعذر إنشاء الربط. تأكد أن نفس الربط غير موجود بالفعل.");
  }

  await runPostCommitAudit(
    () =>
      recordAdminAuditEvent({
        action: "admin.relations.create",
        permission: "content.manage",
        resourceType: "content_relations",
        resourceId: `${sourceType}:${sourceSlug}->${targetType}:${targetSlug}`,
        metadata: { relationKind, weight },
      }),
    (error) => console.error("[admin/relations] audit event failed after committed mutation:", error),
  );

  revalidatePath(RELATIONS_PATH);
}

export async function toggleRelationPublishedAction(formData: FormData) {
  const admin = await requireAdminStepUp("content.publish", RELATIONS_PATH);
  await enforceAdminRateLimit(admin, "admin.relations.publish", 60, 60);

  const id = text(formData, "id");
  const next = text(formData, "is_published");
  if (!id) fail("معرّف الربط مطلوب.");
  if (next !== "true" && next !== "false") fail("حالة غير صالحة.");

  const current = await supabaseServerAdminRequest<Array<{ id: string; source_type: string; source_slug: string; target_type: string; target_slug: string; is_published: boolean }>>(
    `/rest/v1/content_relations?select=id,source_type,source_slug,target_type,target_slug,is_published&id=eq.${encodeURIComponent(id)}&limit=1`,
  );
  const relation = current[0];
  if (!relation) fail("الربط غير موجود.");

  const isPublished = next === "true";
  if (relation.is_published === isPublished) {
    revalidatePath(RELATIONS_PATH);
    return;
  }

  const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
    `/rest/v1/content_relations?id=eq.${encodeURIComponent(id)}&is_published=eq.${relation.is_published}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ is_published: isPublished }),
    },
  );
  if (!Array.isArray(updated) || updated.length === 0) {
    fail("تم تعديل الربط من مستخدم آخر. حدّث الصفحة ثم أعد المحاولة.");
  }

  await runPostCommitAudit(
    () =>
      recordAdminAuditEvent({
        action: "admin.relations.publish",
        permission: "content.publish",
        resourceType: "content_relations",
        resourceId: `${relation.source_type}:${relation.source_slug}->${relation.target_type}:${relation.target_slug}`,
        metadata: { previousPublished: relation.is_published, isPublished },
      }),
    (error) => console.error("[admin/relations] audit event failed after committed mutation:", error),
  );

  revalidatePath(RELATIONS_PATH);
}
