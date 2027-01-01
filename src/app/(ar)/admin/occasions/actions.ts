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

function optionalNumber(formData: FormData, key: string, min: number, max: number): number | null {
  const raw = text(formData, key);
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) fail(`قيمة ${key} غير صالحة.`);
  return value;
}

export async function createOccasionAction(formData: FormData) {
  const admin = await requireAdminStepUp("content.manage", OCCASIONS_PATH);
  await enforceAdminRateLimit(admin, "admin.occasions.create", 20, 60);

  const slug = text(formData, "slug").toLowerCase();
  const titleAr = text(formData, "title_ar");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) fail("المعرّف يجب أن يكون حروفًا إنجليزية صغيرة وأرقامًا وشرطات فقط.");
  if (titleAr.length < 2) fail("اسم المناسبة مطلوب.");

  const hijriMonth = optionalNumber(formData, "hijri_month", 1, 12);
  const hijriDay = optionalNumber(formData, "hijri_day", 1, 30);
  const gregorianRaw = text(formData, "gregorian_date");
  if (gregorianRaw && !/^\d{4}-\d{2}-\d{2}$/.test(gregorianRaw)) fail("التاريخ الميلادي يجب أن يكون بصيغة YYYY-MM-DD.");
  if (!hijriMonth && !gregorianRaw) fail("حدد تاريخًا هجريًا متكررًا أو تاريخًا ميلاديًا لمرة واحدة.");

  try {
    await supabaseServerAdminRequest("/rest/v1/occasions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify([
        {
          slug,
          title_ar: titleAr,
          title_en: text(formData, "title_en") || null,
          hijri_month: hijriMonth,
          hijri_day: hijriDay,
          gregorian_date: gregorianRaw || null,
          description_ar: text(formData, "description_ar") || null,
          // The row's recurrence kind is what the resolver reads, so it must match the
          // date fields this form wrote. The richer kinds (annual Gregorian, weekly,
          // monthly Hijri range) are seeded deliberately, not typed into this form.
          recurrence: gregorianRaw ? "one_off" : "hijri_annual",
          is_published: false,
          sort_order: optionalNumber(formData, "sort_order", 0, 9999) ?? 0,
        },
      ]),
    });
  } catch (error) {
    console.error("[admin/occasions] create failed", error);
    fail("تعذر إنشاء المناسبة. تأكد أن المعرّف غير مستخدم.");
  }

  await runPostCommitAudit(
    () =>
      recordAdminAuditEvent({
        action: "admin.occasions.create",
        permission: "content.manage",
        resourceType: "occasions",
        resourceId: slug,
        metadata: { titleAr, hijriMonth, hijriDay, gregorian: gregorianRaw || null },
      }),
    (error) => console.error("[admin/occasions] audit event failed after committed mutation:", error),
  );

  revalidatePath(OCCASIONS_PATH);
}

export async function toggleOccasionPublishedAction(formData: FormData) {
  const admin = await requireAdminStepUp("content.publish", OCCASIONS_PATH);
  await enforceAdminRateLimit(admin, "admin.occasions.publish", 30, 60);

  const id = text(formData, "id");
  const next = text(formData, "is_published");
  if (!id) fail("معرّف المناسبة مطلوب.");
  if (next !== "true" && next !== "false") fail("حالة غير صالحة.");

  const current = await supabaseServerAdminRequest<Array<{ id: string; slug: string; is_published: boolean }>>(
    `/rest/v1/occasions?select=id,slug,is_published&id=eq.${encodeURIComponent(id)}&limit=1`,
  );
  const occasion = current[0];
  if (!occasion) fail("المناسبة غير موجودة.");

  const isPublished = next === "true";
  if (occasion.is_published === isPublished) {
    revalidatePath(OCCASIONS_PATH);
    return;
  }

  const updated = await supabaseServerAdminRequest<Array<{ id: string }>>(
    `/rest/v1/occasions?id=eq.${encodeURIComponent(id)}&is_published=eq.${occasion.is_published}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify({ is_published: isPublished }),
    },
  );
  if (!Array.isArray(updated) || updated.length === 0) {
    fail("تم تعديل المناسبة من مستخدم آخر. حدّث الصفحة ثم أعد المحاولة.");
  }
  await bumpPublicContentCacheVersion("admin occasion publish toggle");

  await runPostCommitAudit(
    () =>
      recordAdminAuditEvent({
        action: "admin.occasions.publish",
        permission: "content.publish",
        resourceType: "occasions",
        resourceId: occasion.slug,
        metadata: { previousPublished: occasion.is_published, isPublished },
      }),
    (error) => console.error("[admin/occasions] audit event failed after committed mutation:", error),
  );

  revalidatePath(OCCASIONS_PATH);
}

/**
 * Record, change, or withdraw the announced date of an occasion.
 *
 * A Hijri row resolves through Umm al-Qura, which is a calculation. When a body announces the date,
 * that announcement is the answer and the calculation is only the fallback, so this is the one place
 * a person can say what was announced, on whose word, and when we recorded it. Sending an empty date
 * withdraws the announcement and the row goes back to being calculated.
 */
export async function announceOccasionDateAction(formData: FormData) {
  const admin = await requireAdminStepUp("content.publish", OCCASIONS_PATH);
  await enforceAdminRateLimit(admin, "admin.occasions.announce", 20, 60);

  const slug = text(formData, "slug");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) fail("معرّف المناسبة غير صالح.");

  const announcedRaw = text(formData, "announced_date");
  const hijriYear = optionalNumber(formData, "announced_hijri_year", 1400, 1500);
  const sourceAr = text(formData, "announced_source_ar");
  if (announcedRaw && !/^\d{4}-\d{2}-\d{2}$/.test(announcedRaw)) fail("التاريخ المُعلن يجب أن يكون بصيغة YYYY-MM-DD.");
  if (announcedRaw && hijriYear === null) fail("السنة الهجرية مطلوبة مع التاريخ المُعلن.");
  if (announcedRaw && sourceAr.length < 3) fail("اكتب مين أعلن التاريخ وامتى.");

  const patch = announcedRaw
    ? {
        date_confidence: "announced",
        announced_date: announcedRaw,
        announced_hijri_year: hijriYear,
        announced_source_ar: sourceAr,
        announced_by: admin.id,
        announced_at: new Date().toISOString(),
      }
    : {
        date_confidence: "calculated",
        announced_date: null,
        announced_hijri_year: null,
        announced_source_ar: null,
        announced_by: null,
        announced_at: null,
      };

  const updated = await supabaseServerAdminRequest<Array<{ slug: string }>>(
    `/rest/v1/occasions?slug=eq.${encodeURIComponent(slug)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify(patch),
    },
  );
  if (!Array.isArray(updated) || updated.length === 0) fail("المناسبة غير موجودة.");
  await bumpPublicContentCacheVersion("admin occasion date announcement");

  await runPostCommitAudit(
    () =>
      recordAdminAuditEvent({
        action: "admin.occasions.announce",
        permission: "content.publish",
        resourceType: "occasions",
        resourceId: slug,
        metadata: { announcedDate: announcedRaw || null, hijriYear, source: sourceAr || null },
      }),
    (error) => console.error("[admin/occasions] audit event failed after committed mutation:", error),
  );

  revalidatePath(OCCASIONS_PATH);
  revalidatePath("/occasions");
}
