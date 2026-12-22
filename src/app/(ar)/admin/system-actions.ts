"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdminPermission, requireAnyAdminPermission } from "@/features/admin/services/admin";
import { requireAdminStepUp } from "@/features/admin/services/security";
import { recordAdminAuditEvent } from "@/features/admin/services/audit";
import { runPostCommitAudit } from "@/features/admin/services/post-commit-audit";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";
import { dispatchGitHubWorkflow } from "@/lib/github/dispatch-workflow";
import { buildRunNowRequestValueFilter } from "@/features/videos/services/background-job-outcome";
import { isVideoAutomationEnabled } from "@/features/videos/services/background-job-settings";
import { purgeLeaseBlocksGeneration, readPurgeLease } from "@/features/videos/services/video-purge-lease";
import { getEditableAdminSettingDefinition, validateAdminSettingValue } from "@/features/admin/config/settings-registry";
import { getAdminSettingVersionById, restoreAdminSettingVersion, saveAdminSettingVersion } from "@/features/admin/services/setting-versions";

function formValue(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}


type AdminAuditEvent = Parameters<typeof recordAdminAuditEvent>[0];
async function recordAdminAuditEventSafely(event: AdminAuditEvent): Promise<boolean> {
  return runPostCommitAudit(
    () => recordAdminAuditEvent(event),
    (error) => console.error("[admin/system] audit event failed after committed mutation:", error),
  );
}

// Step-up here follows the configured policy and nothing else. The "always" policy used to
// force a code the owner could not produce while the setting said the policy was off, and
// the permission check below it is what actually decides whether the caller may act.
export async function saveAdminSettingAction(formData: FormData) {
  const key = formValue(formData, "key");
  if (!key) throw new Error("مفتاح الإعداد مطلوب.");
  const definition = getEditableAdminSettingDefinition(key);
  if (!definition || definition.category === "video") {
    throw new Error("إعداد الإدارة غير معروف أو غير مسموح به في هذا النموذج.");
  }

  const profile = definition.stepUpPolicy === "none"
    ? await requireAdminPermission(definition.permission)
    : await requireAdminStepUp(definition.permission, "/admin/settings");
  const rawValue = formData.getAll("value").map((value) => String(value).trim()).at(-1) ?? "";
  const validation = validateAdminSettingValue(key, rawValue);
  if (!validation.ok) throw new Error(validation.error);
  const value = validation.value;

  await saveAdminSettingVersion({ key, value, actorUserId: profile.id });

  await recordAdminAuditEventSafely({
    action: "admin.settings.update",
    permission: definition.permission,
    resourceType: "admin_settings",
    resourceId: key,
    metadata: { value },
  });

  for (const path of definition.revalidatePaths) revalidatePath(path);
}

export async function saveVideoAutomationSettingAction(formData: FormData) {
  const key = formValue(formData, "key");
  const definition = getEditableAdminSettingDefinition(key);
  if (!definition || definition.category !== "video") {
    throw new Error("إعداد أتمتة الفيديو غير معروف أو غير قابل للتحرير.");
  }
  const profile = await requireAdminStepUp(definition.permission, "/admin/automation");

  if (key === "video_automation_enabled") {
    const purgeRows = await supabaseServerAdminRequest<Array<{ value: unknown; updated_at?: string; description?: string }>>(
      "/rest/v1/admin_settings?key=eq.video_purge_in_progress&select=value,updated_at,description&limit=1",
    );
    const lease = readPurgeLease(purgeRows);
    // An expired lease must not block the control that repairs the pipeline, and the
    // refusal has to say which state it refused on rather than calling everything
    // "the purge is running".
    if (purgeLeaseBlocksGeneration(lease)) {
      throw new Error(
        lease.state === "expired"
          ? "انتهت مهلة قفل التنظيف لكن لم يُحرَّر؛ أعد المحاولة بعد لحظات."
          : "لا يمكن تغيير تشغيل أتمتة الفيديو أثناء تنظيف ملفات التوليد" + (lease.ageMinutes !== null ? ` (منذ ${lease.ageMinutes} دقيقة).` : "."),
      );
    }
  }

  const rawValue = formData.getAll("value").map((value) => String(value).trim()).at(-1) ?? "";
  const validation = validateAdminSettingValue(key, rawValue);
  if (!validation.ok) throw new Error(validation.error);
  const value = validation.value;

  await saveAdminSettingVersion({ key, value, actorUserId: profile.id });

  await recordAdminAuditEventSafely({
    action: "admin.video_automation.setting_update",
    permission: definition.permission,
    resourceType: "admin_settings",
    resourceId: key,
    metadata: { value },
  });

  for (const path of definition.revalidatePaths) revalidatePath(path);
}

export async function restoreAdminSettingVersionAction(formData: FormData) {
  await requireAnyAdminPermission(["settings.manage", "system.manage"]);
  const versionId = formValue(formData, "versionId");
  const version = await getAdminSettingVersionById(versionId);
  if (!version) throw new Error("نسخة الإعداد غير موجودة أو غير صالحة.");

  const definition = getEditableAdminSettingDefinition(version.setting_key);
  if (!definition) throw new Error("لا يمكن استعادة هذا النوع من الإعدادات من سجل النسخ.");

  const settingsPath = definition.category === "video" ? "/admin/automation" : "/admin/settings";
  const profile = definition.category === "video" || definition.stepUpPolicy !== "none"
    ? await requireAdminStepUp(definition.permission, settingsPath)
    : await requireAdminPermission(definition.permission);

  const restored = await restoreAdminSettingVersion({ versionId, actorUserId: profile.id });
  await recordAdminAuditEventSafely({
    action: "admin.settings.restore",
    permission: definition.permission,
    resourceType: "admin_settings",
    resourceId: definition.key,
    metadata: { restoredVersionId: version.id, newVersionId: restored.id, operation: "rollback" },
  });

  for (const path of definition.revalidatePaths) revalidatePath(path);
  revalidatePath(settingsPath);
}

export async function requestVideoAutomationRunAction() {
  const profile = await requireAdminStepUp("system.manage", "/admin/automation");
  // حجم الدفعة يحدد عملًا حقيقيًا: تشغيل بثلاثة بدل العدد المضبوط يستهلك حصة
  // التوليد على عدد لم يختره أحد. لذلك فشل القراءة يوقف الطلب ويقول سببه،
  // ولا يُستبدل بقيمة افتراضية. الافتراضي 3 يبقى فقط عندما تنجح القراءة
  // ولا يوجد صف مضبوط أصلًا.
  const batchRows = await supabaseServerAdminRequest<Array<{ value: unknown }>>(
    "/rest/v1/admin_settings?key=eq.video_automation_batch_size&select=value&limit=1",
  ).catch((error) => {
    console.error("[admin/automation] batch size read failed; refusing to start the run:", error);
    throw new Error("تعذّرت قراءة حجم دفعة التشغيل من الإعدادات، فلم يُطلب أي تشغيل. أعد المحاولة بعد قليل.");
  });
  const rawBatch = Number(batchRows?.[0]?.value ?? 3);
  const batchSize = Number.isInteger(rawBatch) ? Math.min(10, Math.max(1, rawBatch)) : 3;
  const enabledRows = await supabaseServerAdminRequest<Array<{ value: unknown }>>(
    "/rest/v1/admin_settings?key=eq.video_automation_enabled&select=value&limit=1",
  ).catch((error) => {
    console.error("[admin/automation] automation switch read failed; refusing to start the run:", error);
    throw new Error("تعذّرت قراءة مفتاح التشغيل التلقائي، فلم يُطلب أي تشغيل. أعد المحاولة بعد قليل.");
  });
  const configuredEnabled = enabledRows?.[0]?.value;
  if (!isVideoAutomationEnabled(configuredEnabled)) {
    throw new Error("أتمتة الفيديو متوقفة. فعّل «التشغيل التلقائي» أولاً ثم أعد طلب التشغيل.");
  }
  const key = "video_automation_run_now";
  const requestedAt = new Date().toISOString();
  const request = { requestId: randomUUID(), requestedAt, requestedBy: profile.id, dispatchedAt: null as string | null, failedAt: null as string | null, error: null as string | null };
  const requestFilter = buildRunNowRequestValueFilter(request);
  if (!requestFilter) throw new Error("تعذر إنشاء شرط آمن لطلب التشغيل الفوري.");

  try {
    await supabaseServerAdminRequest("/rest/v1/admin_settings?on_conflict=key", {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ key, value: request, updated_by: profile.id, updated_at: requestedAt }),
    });

    await dispatchGitHubWorkflow("generate-ai-video.yml", {
      batch_size: String(batchSize),
      urgent: "true",
      // Who started it, written to the run summary: the runs list labels this and the cron Worker's
      // dispatch identically, so the origin has to travel with the request.
      dispatch_origin: "admin-run-now",
    });

    const dispatchedAt = new Date().toISOString();
    await supabaseServerAdminRequest("/rest/v1/admin_settings?" + requestFilter, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ value: { ...request, dispatchedAt }, updated_at: dispatchedAt }),
    });

    await recordAdminAuditEventSafely({
      action: "admin.video_automation.run_requested",
      permission: "system.manage",
      resourceType: "admin_settings",
      resourceId: key,
      metadata: { requestedAt, batchSize, priority: "urgent", dispatchedDirectly: true },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message === "GitHub workflow dispatch token is not configured.") {
      // Keep the request in the same database queue consumed by the scheduled
      // worker instead of falsely marking it failed when Vercel has no dispatch PAT.
      const queuedAt = new Date().toISOString();
      const queuedRequest = {
        ...request,
        dispatchPending: true,
        queuedForScheduledWorker: true,
        fallbackMessage: "تم حفظ الطلب. سيعالجه عامل الفيديو عند دورة GitHub Actions المجدولة التالية؛ التشغيل الفوري يحتاج ضبط GITHUB_DISPATCH_TOKEN في Vercel.",
      };
      await supabaseServerAdminRequest("/rest/v1/admin_settings?" + requestFilter, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ value: queuedRequest, updated_at: queuedAt }),
      });
      await recordAdminAuditEventSafely({
        action: "admin.video_automation.run_requested_queued",
        permission: "system.manage",
        resourceType: "admin_settings",
        resourceId: key,
        metadata: { requestedAt, batchSize, directDispatch: false, fallback: "scheduled-worker" },
      });
      revalidatePath("/admin/automation");
      return;
    }

    const failedAt = new Date().toISOString();
    await supabaseServerAdminRequest("/rest/v1/admin_settings?" + requestFilter, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ value: { ...request, failedAt, error: message.slice(0, 500) }, updated_at: failedAt }),
    }).catch(() => {});
    await recordAdminAuditEventSafely({
      action: "admin.video_automation.run_requested_failed",
      permission: "system.manage",
      resourceType: "admin_settings",
      resourceId: key,
      outcome: "failed",
      metadata: { requestedAt, batchSize, error: message.slice(0, 500) },
    }).catch(() => {});
    if (message.startsWith("GitHub workflow dispatch failed")) {
      // The failure is already stored on the request and shown on the page as
      // "حالة الطلب العاجل"; rethrowing would replace the whole page with the
      // generic admin error screen (e.g. when the worker workflow is disabled).
      revalidatePath("/admin/automation");
      return;
    }
    throw error;
  }

  revalidatePath("/admin/automation");
}

export async function createAdminNotificationAction(formData: FormData) {
  const profile = await requireAdminStepUp("notifications.manage", "/admin/notifications");
  const title = formValue(formData, "title");
  const body = formValue(formData, "body");
  const link = formValue(formData, "link") || null;
  const type = formValue(formData, "type") || "admin";
  if (!title || !body) throw new Error("العنوان والنص مطلوبان.");

  await supabaseServerAdminRequest("/rest/v1/notifications", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      user_id: null,
      title,
      body,
      type,
      read: false,
      metadata: link ? { link } : {},
    }),
  });

  await recordAdminAuditEventSafely({
    action: "admin.notification.create",
    permission: "notifications.manage",
    resourceType: "notifications",
    metadata: { actor: profile.id, type, link },
  });

  revalidatePath("/admin/notifications");
}

export async function markAdminNotificationsReadAction() {
  await requireAdminPermission("notifications.manage");
  await supabaseServerAdminRequest("/rest/v1/notifications?user_id=is.null&read=eq.false", {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ read: true }),
  });
  await recordAdminAuditEventSafely({
    action: "admin.notification.mark_all_read",
    permission: "notifications.manage",
    resourceType: "notifications",
  });
  revalidatePath("/admin/notifications");
}


const DEFAULT_CUSTOM_SPACE_BY_VARIANT = {
  wan2_2_fast: "zerogpu-aoti/wan2-2-fp8da-aoti-faster",
  wan2_2_fast_extended: "r3gm/wan2-2-fp8da-aoti-preview2",
  ltx_fast: "Lightricks/ltx-video-distilled",
} as const;

export async function saveCustomVideoSpacesAction(formData: FormData) {
  const profile = await requireAdminStepUp("system.manage", "/admin/video/studio?panel=visuals");
  const entries: Array<{ space: string; variant: "wan2_2_fast" | "wan2_2_fast_extended" | "ltx_fast"; enabled: true }> = [];
  const seen = new Set<string>();
  let invalid: "space" | "variant" | "duplicate" | null = null;

  for (let index = 1; index <= 5 && !invalid; index += 1) {
    const enabled = formData.get("enabled_" + index) === "true";
    const rawSpace = String(formData.get("space_" + index) ?? "").trim();
    const variant = String(formData.get("variant_" + index) ?? "wan2_2_fast").trim();
    if (!enabled) continue;
    if (variant !== "wan2_2_fast" && variant !== "wan2_2_fast_extended" && variant !== "ltx_fast") { invalid = "variant"; break; }
    // An enabled row with an empty name uses the public free default for its adapter.
    const space = rawSpace || DEFAULT_CUSTOM_SPACE_BY_VARIANT[variant];
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(space)) { invalid = "space"; break; }
    if (seen.has(space.toLowerCase())) { invalid = "duplicate"; break; }
    seen.add(space.toLowerCase());
    entries.push({ space, variant, enabled: true });
  }
  // Show a readable message on the page instead of crashing the admin module.
  if (invalid) redirect("/admin/video/studio?panel=visuals&spaceError=" + invalid);

  await supabaseServerAdminRequest("/rest/v1/admin_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      key: "video_custom_spaces",
      value: entries,
      updated_by: profile.id,
      updated_at: new Date().toISOString(),
    }),
  });

  await recordAdminAuditEventSafely({
    action: "admin.video_custom_spaces.update",
    permission: "system.manage",
    resourceType: "admin_settings",
    resourceId: "video_custom_spaces",
    metadata: {
      enabledCount: entries.length,
      providers: entries.map(({ space, variant }) => ({ space, variant })),
    },
  });

  revalidatePath("/admin/video/studio");
}
