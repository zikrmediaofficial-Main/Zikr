import { LocaleLink as Link } from "@/components/layout/locale-link";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";

type WorkerRun = { status?: string; runId?: string; runUrl?: string; at?: string; event?: string };

/** The scheduled worker runs every 6 hours; a gap longer than this means it is broken or not starting. */
const STALE_AFTER_HOURS = 14;

async function safeRows<T>(path: string): Promise<T[] | null> {
  try {
    return (await supabaseServerAdminRequest<T[]>(path, { method: "GET" })) ?? [];
  } catch {
    return null;
  }
}

/**
 * Makes a broken video worker visible on the admin dashboard and the automation page.
 * It combines the outcome the GitHub workflow records (admin_settings.video_worker_last_run)
 * with the last time the worker actually processed the queue (video_automation_runs).
 */
export async function VideoWorkerHealthBanner() {
  const [settingRows, runRows] = await Promise.all([
    safeRows<{ value: WorkerRun }>("/rest/v1/admin_settings?key=eq.video_worker_last_run&select=value&limit=1"),
    safeRows<{ finished_at: string | null; processed_count: number | null; failed_count: number | null; completed_count: number | null }>(
      "/rest/v1/video_automation_runs?select=finished_at,processed_count,failed_count,completed_count&order=finished_at.desc.nullslast&limit=1",
    ),
  ]);
  if (settingRows === null && runRows === null) return null;

  const last = settingRows?.[0]?.value ?? null;
  const lastFinished = runRows?.[0]?.finished_at ?? null;
  const hoursSince = lastFinished ? (Date.now() - new Date(lastFinished).getTime()) / 3_600_000 : null;
  const failed = last?.status === "failure" || last?.status === "cancelled";
  const stale = hoursSince !== null && hoursSince > STALE_AFTER_HOURS;
  if (!failed && !stale) return null;

  // A run that processed films and refused them is not a broken worker, and on 2026-12-18 this banner
  // called the worker «متعطل» after a film was refused by the motion gate - which is the alert telling
  // the truth in the wrong words. A refusal names how many and says the worker ran; only a run that
  // processed nothing, or a queue nobody touched for fourteen hours, is an outage.
  const processed = runRows?.[0]?.processed_count ?? 0;
  const refused = runRows?.[0]?.failed_count ?? 0;
  const refusalsOnly = failed && processed > 0 && refused > 0 && !stale;
  if (refusalsOnly) {
    return (
      <div role="status" dir="rtl" className="mb-6 rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm leading-7 text-brand-cream/85">
        <p className="font-bold">العامل يعمل، وآخر تشغيل رفض {refused} من {processed} فيلمًا</p>
        <p className="mt-1 text-amber-100/80">
          الفيلم المرفوض لم يُنتج ولم يُنشر، والسبب مسجّل على الطلب نفسه - افتح سجل التشغيل لترى السبب بالاسم.
          هذا ليس عطلًا في العامل.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          {last?.runUrl && /^https:\/\/github\.com\//.test(last.runUrl) ? (
            <a href={last.runUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-amber-400/40 px-3 py-1.5 text-xs hover:bg-amber-400/10">
              فتح سجل التشغيل في GitHub
            </a>
          ) : null}
          <Link href="/admin/automation" className="rounded-lg border border-amber-400/40 px-3 py-1.5 text-xs hover:bg-amber-400/10">
            صفحة الأتمتة
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div role="alert" dir="rtl" className="mb-6 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm leading-7 text-brand-cream/85">
      <p className="font-bold">تنبيه: عامل توليد الفيديو متعطل</p>
      <p className="mt-1 text-red-100/80">
        {failed
          ? `آخر تشغيل في GitHub Actions انتهى بحالة «${last?.status === "cancelled" ? "ملغى" : "فشل"}»${last?.at ? ` بتاريخ ${formatAdminDateTime(last.at, { locale: "ar-EG", ...({ timeZone: "Africa/Cairo" }) })}` : ""}.`
          : null}{" "}
        {stale && lastFinished
          ? `آخر معالجة فعلية للطابور كانت قبل ${Math.floor(hoursSince ?? 0)} ساعة (الحد المتوقع ${STALE_AFTER_HOURS} ساعة).`
          : null}
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        {last?.runUrl && /^https:\/\/github\.com\//.test(last.runUrl) ? (
          <a href={last.runUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-red-400/40 px-3 py-1.5 text-xs hover:bg-red-500/10">
            فتح سجل التشغيل في GitHub
          </a>
        ) : null}
        <Link href="/admin/automation" className="rounded-lg border border-red-400/40 px-3 py-1.5 text-xs hover:bg-red-500/10">
          صفحة الأتمتة
        </Link>
      </div>
    </div>
  );
}
