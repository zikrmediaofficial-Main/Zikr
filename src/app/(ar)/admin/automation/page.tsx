export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { formatAdminDate, formatAdminDateTime } from "@/features/admin/lib/format-date";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { supabaseServerAdminCount, supabaseServerAdminRequest } from "@/lib/supabase/server";
import { saveVideoAutomationSettingAction, requestVideoAutomationRunAction } from "@/app/(ar)/admin/system-actions";
import { ADMIN_SETTING_REGISTRY, type EditableAdminSettingDefinition } from "@/features/admin/config/settings-registry";
import { getAdminSettingVersionHistory } from "@/features/admin/services/setting-versions";
import { VideoWorkerHealthBanner } from "@/features/admin/components/video-worker-health-banner";
import { AdminSettingVersionHistoryPanel } from "@/features/admin/components/admin-setting-version-history";
import { AdminCard } from "@/features/admin/components/ui/admin-card";

export const metadata: Metadata = { title: "الأتمتة والمهام | الأدمن" };

const JOB_TABLES = [
  ["content_agent_queue", "طابور وكيل المحتوى"],
  ["content_agent_runs", "تشغيلات وكيل المحتوى"],
  ["video_generation_requests", "طلبات توليد الفيديو"],
  ["content_publish_queue", "طابور النشر داخل الموقع"],
] as const;

type QueueStatus = { status: string };
type VideoAutomationRun = {
  finished_at: string | null;
  created_count: number | null;
  processed_count: number | null;
  completed_count: number | null;
  failed_count: number | null;
  error_summary: string | null;
};

const VIDEO_SETTINGS = ADMIN_SETTING_REGISTRY.filter(
  (setting): setting is EditableAdminSettingDefinition =>
    setting.editable && setting.category === "video",
);

async function readCount(table: string) {
  try {
    return { count: await supabaseServerAdminCount(table), state: "available" as const };
  } catch {
    return { count: null, state: "unavailable" as const };
  }
}

async function readRows<T>(path: string): Promise<{ rows: T[]; ok: boolean }> {
  try {
    const rows = await supabaseServerAdminRequest<T[]>(path, { method: "GET" });
    return { rows: rows ?? [], ok: true };
  } catch {
    return { rows: [], ok: false };
  }
}

export default async function AdminAutomationPage() {
  await requireAdminPermission("system.read");

  const jobs = await Promise.all(
    JOB_TABLES.map(async ([table, label]) => ({
      table,
      label,
      ...(await readCount(table)),
    })),
  );

  const [settingsRes, versionHistory] = await Promise.all([
    // The key list is BUILT FROM THE SAME LIST THE PAGE RENDERS, not typed out again.
    //
    // It used to be a hand-written `in.(...)` of eight keys while the page rendered ten: lead margin,
    // render p90 and repair delay were missing from the query, so their inputs always showed the
    // definition's fallback (10, 78, 11) no matter what the store held. Saving one wrote the right
    // value and the page then re-rendered showing the fallback again - a settings page reporting a
    // state it had never read, which is indistinguishable from a save that did not happen.
    readRows<{ key: string; value: unknown }>(
      `/rest/v1/admin_settings?key=in.(${[...VIDEO_SETTINGS.map((setting) => setting.key), "video_automation_run_now"].join(",")})&select=key,value`,
    ),
    getAdminSettingVersionHistory(VIDEO_SETTINGS.map((setting) => setting.key)),
  ]);
  const settings = Object.fromEntries(settingsRes.rows.map((row) => [row.key, row.value]));
  const latestRes = await readRows<VideoAutomationRun>(
    "/rest/v1/video_automation_runs?select=finished_at,created_count,processed_count,completed_count,failed_count,error_summary&order=finished_at.desc&limit=1",
  );
  const videoRes = await readRows<QueueStatus>(
    "/rest/v1/video_generation_requests?select=status&order=created_at.desc&limit=500",
  );
  const sitePublishRes = await readRows<QueueStatus>(
    "/rest/v1/content_publish_queue?select=status&order=scheduled_at.asc&limit=500",
  );

  const unavailable = [
    !settingsRes.ok && "إعدادات التشغيل",
    !latestRes.ok && "آخر تشغيل للعامل",
    !videoRes.ok && "طابور التوليد الداخلي",
    !sitePublishRes.ok && "طابور النشر داخل الموقع",
  ].filter(Boolean) as string[];

  const countStatus = (rows: QueueStatus[], status: string) => rows.filter((row) => row.status === status).length;
  const urgentRun = settings.video_automation_run_now && typeof settings.video_automation_run_now === "object"
    ? settings.video_automation_run_now as { requestedAt?: string; dispatchedAt?: string | null; failedAt?: string | null; error?: string | null; dispatchPending?: boolean; fallbackMessage?: string | null }
    : null;
  const urgentRunStatus = !settingsRes.ok
    ? "تعذر قراءة إعدادات الأتمتة، فلا يمكن قول حالة الطلب العاجل"
    : !urgentRun
      ? "لا يوجد طلب عاجل"
      : urgentRun.dispatchPending
        ? urgentRun.fallbackMessage ?? "تم حفظ الطلب لدورة العامل المجدولة التالية؛ لم يُرسل تشغيل فوري."
        : urgentRun.failedAt
          ? `تعذر إرسال الطلب: ${urgentRun.error ?? "سبب غير متاح"}`
          : urgentRun.dispatchedAt
            ? "أُرسل الطلب إلى GitHub Actions؛ راجع سجل التشغيل للتأكد من نتيجة التنفيذ."
            : "الطلب محفوظ وينتظر التنفيذ.";

  return (
    <Container className="space-y-8 py-10" dir="rtl">
      <VideoWorkerHealthBanner />
      <header>
        <p className="text-xs tracking-[0.2em] text-ink-faint">مركز التشغيل الآلي</p>
        <h1 className="mt-2 text-3xl font-bold text-brand-gold">الأتمتة والتشغيل</h1>
        <p className="mt-2 max-w-4xl text-sm leading-7 text-brand-cream/50">
          مركز مراقبة للوظائف الموجودة فعليًا في الإنتاج. القيم غير المتاحة تظهر كـ«غير متاح» ولا تتحول إلى أصفار.
        </p>
      </header>

      {unavailable.length > 0 ? (
        <div role="alert" className="rounded-2xl border border-red-500/25 bg-red-500/10 p-4 text-sm leading-7 text-brand-cream/60">
          تعذر قراءة: {unavailable.join("، ")}. تم تعطيل حفظ الإعدادات حتى تعود القراءة.
        </div>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {jobs.map((job) => (
          <div key={job.table} className={`rounded-2xl border p-5 ${job.state === "available" ? "border-brand-gold/10 bg-black/15" : "border-red-500/20 bg-red-500/5"}`}>
            <p className="text-xs text-brand-cream/40">{job.label}</p>
            <p className="mt-2 font-mono text-xs text-ink-faint" dir="ltr">{job.table}</p>
            <p className="mt-3 text-3xl font-bold text-brand-gold">{job.count === null ? "غير متاح" : job.count.toLocaleString("ar-EG-u-nu-latn")}</p>
            <p className="mt-1 text-xs text-ink-faint">{job.state === "available" ? "متاح" : "تعذر الاستعلام"}</p>
          </div>
        ))}
      </section>

      <AdminCard className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-brand-gold">تحكم تشغيل الفيديو</h2>
            <p className="mt-1 text-sm leading-6 text-brand-cream/45">الإعدادات محفوظة في قاعدة البيانات ويقرأها عامل GitHub Actions الإنتاجي. الحدود مضبوطة لمنع الاندفاع غير المنضبط.</p>
          </div>
          <form action={requestVideoAutomationRunAction}>
            <button type="submit" disabled={!settingsRes.ok} className="rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-4 py-2 text-sm font-semibold text-brand-gold hover:bg-brand-gold/20 disabled:cursor-not-allowed disabled:opacity-40">
              تشغيل التوليد الآن
            </button>
          </form>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {VIDEO_SETTINGS.map((definition) => {
            const { key, label, description } = definition;
            const value = settings[key];
            const checked = typeof value === "boolean"
              ? value
              : typeof value === "string"
                ? value.trim().toLowerCase() === "true"
                : definition.valueType === "boolean"
                  ? definition.runtimeFallback
                  : false;
            const numericValue = typeof value === "number" && Number.isSafeInteger(value)
              ? value
              : typeof value === "string" && /^-?\\d+$/.test(value.trim())
                ? Number(value)
                : definition.valueType === "integer"
                  ? definition.formFallback
                  : null;
            return (
              <form key={key} action={saveVideoAutomationSettingAction} className="space-y-3 rounded-xl border border-brand-gold/10 bg-black/10 p-4">
                <input type="hidden" name="key" value={key} />
                <div>
                  <h3 className="text-sm font-semibold text-brand-cream/80">{label}</h3>
                  <p className="mt-1 text-xs leading-6 text-brand-cream/40">{description}</p>
                </div>
                {definition.valueType === "boolean" ? (
                  <>
                    <input type="hidden" name="value" value="false" />
                    <label className="flex items-center gap-3 text-sm text-brand-cream/60">
                      <input type="checkbox" name="value" value="true" defaultChecked={checked} className="h-4 w-4" />
                      مفعّل
                    </label>
                  </>
                ) : (
                  <input
                    name="value"
                    type="number"
                    min={definition.minimum}
                    max={definition.maximum}
                    step={1}
                    defaultValue={numericValue ?? definition.formFallback}
                    className="w-full rounded-xl border border-brand-gold/15 bg-black/20 px-3 py-2 text-sm text-brand-cream"
                  />
                )}
                <button type="submit" disabled={!settingsRes.ok} className="rounded-lg border border-brand-gold/20 px-3 py-2 text-xs text-brand-gold hover:bg-brand-gold/10 disabled:cursor-not-allowed disabled:opacity-40">
                  حفظ
                </button>
              </form>
            );
          })}
        </div>

        <AdminSettingVersionHistoryPanel
          history={versionHistory}
          emptyLabel="لا توجد نسخ محفوظة لإعدادات الفيديو بعد."
        />

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-sky-500/15 bg-sky-500/5 p-4 text-sm leading-7 text-sky-100/75">
            التوليد الداخلي يعمل عبر GitHub Actions. عند تفعيل النشر التلقائي، تُرسل الفيديوهات التي اجتازت فحوص QA فقط إلى المنصات المتصلة والمفعّلة. إيقاف هذا المفتاح يوقف النشر الخارجي مع استمرار التوليد والنشر داخل ZIKR.
          </div>
          <div className="rounded-xl border border-brand-gold/10 bg-black/10 p-4 text-sm leading-7 text-brand-cream/55">
            جودة الصوت: <Link href="/admin/video/studio?panel=voices" className="text-brand-gold hover:underline">ملفات الأصوات</Link> · ضبط النص: <Link href="/admin/video/studio?panel=scripts" className="text-brand-gold hover:underline">النصوص</Link> · فحوصات ما قبل النشر: <Link href="/admin/video/quality?tab=checks" className="text-brand-gold hover:underline">QA</Link>
          </div>
        </div>

        <div className="rounded-xl border border-brand-gold/10 bg-black/10 p-4 text-sm text-brand-cream/55">
          <p className="font-semibold text-brand-cream/70">حالة الطلب العاجل</p>
          <p className="mt-1">{urgentRunStatus}</p>
        </div>
      </AdminCard>

      <section className="grid gap-4 lg:grid-cols-2">
        <AdminCard>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-brand-gold">النشر داخل ZIKR</h2>
            <span className="text-xs text-ink-faint">طابور النشر الداخلي</span>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[[ "queued", "في الانتظار" ], [ "processing", "قيد التنفيذ" ], [ "published", "نُشر بالموقع" ], [ "failed", "فشل" ]].map(([status, label]) => (
              <div key={status} className="rounded-xl border border-brand-gold/8 bg-black/10 p-3">
                <p className="text-xs text-ink-faint">{label}</p>
                <p className="mt-1 text-xl font-bold text-brand-cream">{sitePublishRes.ok ? countStatus(sitePublishRes.rows, status) : "غير متاح"}</p>
              </div>
            ))}
          </div>
          {!sitePublishRes.ok ? (
            <p className="mt-3 text-xs leading-6 text-amber-200/70">
              تعذر قراءة طابور النشر الداخلي، فلا تُقرأ الأرقام أعلاه كأصفار. أعد تحميل الصفحة، وإن تكرر تعذر القراءة فافحص اتصال قاعدة البيانات.
            </p>
          ) : null}
        </AdminCard>
      </section>

      <AdminCard className="text-sm leading-7 text-brand-cream/50">
        {latestRes.rows[0] ? (
          // A run whose counters were not recorded did not "do nothing": four tiles read 0 from a
          // column that was never written, which turns an unrecorded run into a quiet one. They
          // read «غير متاح» now, the same word this page already uses when the log itself is
          // unreadable.
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div><span className="text-ink-faint">وقت الانتهاء</span><p className="mt-1 text-brand-cream/75">{latestRes.rows[0].finished_at ? formatAdminDateTime(latestRes.rows[0].finished_at) : "غير معروف"}</p></div>
            <div><span className="text-ink-faint">أُنشئ</span><p className="mt-1 font-bold text-brand-gold">{latestRes.rows[0].created_count ?? "غير متاح"}</p></div>
            <div><span className="text-ink-faint">عولج</span><p className="mt-1 font-bold text-brand-gold">{latestRes.rows[0].processed_count ?? "غير متاح"}</p></div>
            <div><span className="text-ink-faint">اكتمل</span><p className="mt-1 font-bold text-emerald-300">{latestRes.rows[0].completed_count ?? "غير متاح"}</p></div>
            <div><span className="text-ink-faint">فشل</span><p className="mt-1 font-bold text-red-300">{latestRes.rows[0].failed_count ?? "غير متاح"}</p></div>
            <div><span className="text-ink-faint">الحالة</span><p className="mt-1 text-brand-cream/75">{latestRes.rows[0].error_summary ? "توجد أخطاء" : "سليم"}</p></div>
          </div>
        ) : (
          <p>{latestRes.ok ? "لا يوجد سجل تشغيل للعامل حتى الآن." : "غير متاح: تعذر قراءة سجل التشغيل."}</p>
        )}
      </AdminCard>
    </Container>
  );
}
