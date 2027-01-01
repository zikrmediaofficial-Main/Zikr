"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdminStepUp } from "@/features/admin/services/security";
import { enforceAdminRateLimit } from "@/features/admin/services/rate-limit";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { runPostCommitAudit } from "@/features/admin/services/post-commit-audit";
import { bumpPublicContentCacheVersion, supabaseServerAdminRequest } from "@/lib/supabase/server";

import { publishSourceProblem } from "@/features/editorial/publish-gate";
import { isSeparationOfDutiesEnforced, separationOfDutiesProblem } from "@/features/editorial/separation-of-duties";
import { isQuoteVerificationEnabled } from "@/features/editorial/quote-verification";
import { checkContentQuotes } from "@/features/editorial/quote-verification-service";
import { canTransitionReview, isReviewState } from "@/features/editorial/review-transitions";

function target(formData: FormData) {
  const id = String(formData.get("id") ?? "").trim();
  const updatedAt = String(formData.get("updatedAt") ?? "").trim();
  if (!id) throw new Error("معرّف المحتوى مطلوب.");
  return { id, updatedAt };
}

function editorialError(message: string) {
  redirect(`/admin/content?tab=editorial&error=${encodeURIComponent(message)}`);
}

const EDITORIAL_RATE_LIMIT_MESSAGE = "تم تجاوز حد العمليات مؤقتًا. انتظر قليلًا ثم أعد المحاولة.";

async function updateEditorialContentAtVersion(
  id: string,
  expectedUpdatedAt: string,
  patch: Record<string, unknown>,
): Promise<boolean> {
  const rows = await supabaseServerAdminRequest<Array<{ id: string }>>(
    `/rest/v1/content_library?id=eq.${encodeURIComponent(id)}&updated_at=eq.${encodeURIComponent(expectedUpdatedAt)}`,
    {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify(patch),
    },
  );
  return rows.length > 0;
}


async function enforceEditorialRateLimit(
  admin: Awaited<ReturnType<typeof requireAdminStepUp>>,
  bucket: string,
  limit: number,
  windowSeconds: number,
) {
  try {
    await enforceAdminRateLimit(admin, bucket, limit, windowSeconds);
  } catch (error) {
    if (error instanceof Error && error.message === EDITORIAL_RATE_LIMIT_MESSAGE) {
      editorialError(EDITORIAL_RATE_LIMIT_MESSAGE);
    }
    // Infrastructure failures remain visible to monitoring; only expected denials become a UI message.
    throw error;
  }
}


type AdminAuditEvent = Parameters<typeof recordAdminAuditEvent>[0];
async function recordAdminAuditEventSafely(event: AdminAuditEvent): Promise<boolean> {
  return runPostCommitAudit(
    () => recordAdminAuditEvent(event),
    (error) => console.error("[admin/editorial] audit event failed after committed mutation:", error),
  );
}

export async function changeEditorialReviewStatusAction(formData: FormData) {
  const admin = await requireAdminStepUp("knowledge.manage", "/admin/content?tab=editorial");
  await enforceEditorialRateLimit(admin, "editorial.review", 30, 60);
  const { id, updatedAt } = target(formData);
  const status = String(formData.get("status") ?? "").trim();
  if (!isReviewState(status)) editorialError("حالة مراجعة غير صالحة.");

  const sodEnforced = isSeparationOfDutiesEnforced();
  const current = await supabaseServerAdminRequest<Array<{ id: string; updated_at: string; review_status: string; created_by?: string | null }>>(
    `/rest/v1/content_library?select=id,updated_at,review_status${sodEnforced ? ",created_by" : ""}&id=eq.${encodeURIComponent(id)}&limit=1`,
    { method: "GET" },
  );
  if (!current[0]) editorialError("المحتوى غير موجود.");
  if (updatedAt && current[0].updated_at !== updatedAt) editorialError("تم تعديل المحتوى. حدّث الصفحة ثم أعد المحاولة.");
  if (!canTransitionReview(current[0].review_status, status)) {
    editorialError("هذا الانتقال غير مسموح. يجب أن يمر المحتوى بالمراجعة التحريرية ثم العلمية قبل الاعتماد.");
  }

  if (status === "approved") {
    const sodProblem = separationOfDutiesProblem({ enforced: sodEnforced, actorId: admin.id, createdBy: current[0].created_by });
    if (sodProblem) editorialError(sodProblem);
  }

  const expectedUpdatedAt = updatedAt || current[0].updated_at;
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { review_status: status, updated_at: now };
  if (status === "approved" && sodEnforced) patch.approved_by = admin.id;
  if (status === "approved") patch.published = false;
  if (status === "rejected" || status === "draft" || status === "editorial_review" || status === "scholarly_review") patch.published = false;

  let updated = false;
  try {
    updated = await updateEditorialContentAtVersion(id, expectedUpdatedAt, patch);
  } catch (error) {
    console.error("[admin/editorial] review update failed", error);
    editorialError("تعذر تحديث حالة المحتوى. تحقق من الحقول المطلوبة ثم أعد المحاولة.");
  }
  if (!updated) {
    editorialError("تم تعديل المحتوى بواسطة مستخدم آخر. حدّث الصفحة ثم أعد المحاولة.");
  }
  await bumpPublicContentCacheVersion("admin editorial review status change");

  await recordAdminAuditEventSafely({
    action: "editorial.review_status.update",
    permission: "knowledge.manage",
    resourceType: "content_library",
    resourceId: id,
    metadata: { previousStatus: current[0].review_status, nextStatus: status },
  });

  revalidatePath("/admin/content");
  revalidatePath("/admin/content");
  revalidatePath("/admin/content");
}

export async function publishApprovedContentAction(formData: FormData) {
  const admin = await requireAdminStepUp("content.publish", "/admin/content?tab=editorial");
  await enforceEditorialRateLimit(admin, "editorial.publish", 10, 60);
  const { id, updatedAt } = target(formData);
  const current = await supabaseServerAdminRequest<Array<{ id: string; updated_at: string; review_status: string; published: boolean; source_id: string | null; body_ar?: string | null }>>(
    `/rest/v1/content_library?select=id,updated_at,review_status,published,source_id,body_ar&id=eq.${encodeURIComponent(id)}&limit=1`,
    { method: "GET" },
  );
  if (!current[0]) editorialError("المحتوى غير موجود.");
  if (current[0].review_status !== "approved") editorialError("لا يمكن نشر محتوى قبل اعتماده.");
  if (!current[0].source_id) editorialError("لا يمكن نشر المحتوى قبل ربط مصدر موثوق به.");
  if (updatedAt && current[0].updated_at !== updatedAt) editorialError("تم تعديل المحتوى. حدّث الصفحة ثم أعد المحاولة.");
  const sources = await supabaseServerAdminRequest<Array<{ verified: boolean | null; url: string | null }>>(
    `/rest/v1/content_sources?select=verified,url&id=eq.${encodeURIComponent(String(current[0].source_id))}&limit=1`,
    { method: "GET" },
  );
  const sourceProblem = publishSourceProblem(sources[0]);
  if (sourceProblem) editorialError(sourceProblem);

  // Flagged (SOURCE_TEXT_CHECK_ENABLED): quoted Quran and hadith spans must match the canonical corpus.
  if (isQuoteVerificationEnabled()) {
    let quoteProblem: string | null;
    try {
      quoteProblem = await checkContentQuotes(String(current[0].body_ar ?? ""));
    } catch (error) {
      console.error("[admin/editorial] quote verification unavailable", error);
      quoteProblem = "تعذر التحقق من الاقتباسات الآن. أعد المحاولة بعد قليل.";
    }
    if (quoteProblem) editorialError(quoteProblem);
  }

  const expectedUpdatedAt = updatedAt || current[0].updated_at;
  const now = new Date().toISOString();
  let published = false;
  try {
    published = await updateEditorialContentAtVersion(id, expectedUpdatedAt, {
      published: true,
      published_at: now,
      updated_at: now,
    });
  } catch (error) {
    console.error("[admin/editorial] publish failed", error);
    editorialError("فشل النشر. يجب اعتماد المحتوى وربطه بمصدر موثوق قبل النشر.");
  }
  if (!published) {
    editorialError("تم تعديل المحتوى بواسطة مستخدم آخر. حدّث الصفحة ثم أعد المحاولة.");
  }
  await bumpPublicContentCacheVersion("admin editorial publish");

  await recordAdminAuditEventSafely({
    action: "editorial.publish",
    permission: "content.publish",
    resourceType: "content_library",
    resourceId: id,
  });
  revalidatePath("/admin/content");
  revalidatePath("/admin/content");
  revalidatePath("/admin/content");
}

/** Rollback: takes published content offline without deleting it. Review status is kept, so it can be republished. */
export async function unpublishContentAction(formData: FormData) {
  const admin = await requireAdminStepUp("content.publish", "/admin/content?tab=editorial");
  await enforceEditorialRateLimit(admin, "editorial.unpublish", 10, 60);
  const { id, updatedAt } = target(formData);
  const current = await supabaseServerAdminRequest<Array<{ id: string; updated_at: string; published: boolean }>>(
    `/rest/v1/content_library?select=id,updated_at,published&id=eq.${encodeURIComponent(id)}&limit=1`,
    { method: "GET" },
  );
  if (!current[0]) editorialError("المحتوى غير موجود.");
  if (!current[0].published) editorialError("المحتوى غير منشور بالفعل.");
  if (updatedAt && current[0].updated_at !== updatedAt) editorialError("تم تعديل المحتوى. حدّث الصفحة ثم أعد المحاولة.");

  let unpublished = false;
  try {
    unpublished = await updateEditorialContentAtVersion(id, updatedAt || current[0].updated_at, {
      published: false,
      updated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[admin/editorial] unpublish failed", error);
    editorialError("تعذر إلغاء النشر. أعد المحاولة.");
  }
  if (!unpublished) {
    editorialError("تم تعديل المحتوى بواسطة مستخدم آخر. حدّث الصفحة ثم أعد المحاولة.");
  }
  await bumpPublicContentCacheVersion("admin editorial unpublish");

  await recordAdminAuditEventSafely({
    action: "editorial.unpublish",
    permission: "content.publish",
    resourceType: "content_library",
    resourceId: id,
  });
  revalidatePath("/admin/content");
  revalidatePath("/admin/content");
  revalidatePath("/admin/content");
}
