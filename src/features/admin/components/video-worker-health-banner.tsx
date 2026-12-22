import { LocaleLink as Link } from "@/components/layout/locale-link";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import {
  WORKER_STALE_AFTER_HOURS,
  resolveVideoWorkerHealth,
  type RefusedFilm,
  type WorkerRunCounts,
  type WorkerRunNote,
} from "@/features/admin/lib/video-worker-health";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";

async function safeRows<T>(path: string): Promise<T[] | null> {
  try {
    return (await supabaseServerAdminRequest<T[]>(path, { method: "GET" })) ?? [];
  } catch {
    return null;
  }
}

/**
 * The film the last run refused, if it refused one.
 *
 * Read from `video_generation_requests` inside the run's own window, because that row is the only
 * place the distinction between "a gate refused this film" and "the worker died" exists today: a
 * refusal carries the gate's sentence in `error_details`, an abort leaves no row at all. This is a
 * bridge - see the note in features/admin/lib/video-worker-health.ts - and it goes away when the
 * run record carries a refusal count.
 */
async function refusedFilmForRun(counts: WorkerRunCounts | null): Promise<RefusedFilm> {
  const startedAt = counts?.startedAt ? Date.parse(counts.startedAt) : Number.NaN;
  if (!Number.isFinite(startedAt)) return null;
  // The worker writes its rows as it goes; a film refused late in a run can be stamped a little
  // after the run's own finish, so the window is generous at the end and exact at the start.
  const until = new Date(startedAt + 60 * 60_000).toISOString();
  const rows = await safeRows<{
    id: string;
    status: string | null;
    error_message: string | null;
    error_details: string | null;
  }>(
    "/rest/v1/video_generation_requests?status=in.(failed,retry_wait,cancelled)" +
      "&updated_at=gte." + encodeURIComponent(new Date(startedAt).toISOString()) +
      "&updated_at=lte." + encodeURIComponent(until) +
      "&select=id,status,error_message,error_details&order=updated_at.desc&limit=1",
  );
  const row = rows?.[0];
  if (!row?.id) return null;
  return {
    id: row.id,
    status: row.status,
    reason: (row.error_details ?? "").trim() || (row.error_message ?? "").trim(),
  };
}

/**
 * Makes a broken video worker visible on the admin dashboard and the automation page.
 *
 * It combines the outcome the GitHub workflow records (admin_settings.video_worker_last_run) with
 * the last time the worker actually processed the queue (video_automation_runs), and then asks the
 * film rows whether the run refused a film - because a refusal and an outage used to look the same
 * here, and on 2026-12-20 six films the gates had correctly refused were announced as a broken
 * worker. The decision itself lives in resolveVideoWorkerHealth, where it is tested.
 */
export async function VideoWorkerHealthBanner() {
  const [settingRows, runRows] = await Promise.all([
    safeRows<{ value: WorkerRunNote }>("/rest/v1/admin_settings?key=eq.video_worker_last_run&select=value&limit=1"),
    safeRows<{
      started_at: string | null;
      finished_at: string | null;
      processed_count: number | null;
      failed_count: number | null;
      completed_count: number | null;
      metadata: { claimAudit?: { runId?: string } } | null;
    }>(
      "/rest/v1/video_automation_runs?select=started_at,finished_at,processed_count,failed_count,completed_count,metadata&order=finished_at.desc.nullslast&limit=1",
    ),
  ]);
  if (settingRows === null && runRows === null) return null;

  const last = settingRows?.[0]?.value ?? null;
  const row = runRows?.[0] ?? null;
  const counts: WorkerRunCounts | null = row
    ? {
        startedAt: row.started_at ?? null,
        finishedAt: row.finished_at ?? null,
        processed: Number(row.processed_count ?? 0),
        failed: Number(row.failed_count ?? 0),
        completed: Number(row.completed_count ?? 0),
      }
    : null;
  // The sentence this banner renders used to be assembled from two different runs: the status and
  // the link come from admin_settings.video_worker_last_run (the workflow's own record) and the
  // counts from the newest video_automation_runs row, so it could say "the last run refused 7 of 7"
  // about a run it did not link and link a run it had not counted. The row carries the GitHub run
  // id - the worker writes `videoClaimRunId`, which is "<GITHUB_RUN_ID>.<attempt>" - so the two can
  // be compared, and when they cannot be shown to match the banner says which half it is showing.
  const rawRowRunId = row?.metadata?.claimAudit?.runId;
  const rowRunId = typeof rawRowRunId === "string" && rawRowRunId.trim() ? rawRowRunId.trim().split(".")[0] : null;
  const sameRun = Boolean(rowRunId && last?.runId && rowRunId === String(last.runId).trim());
  const runFailed = last?.status === "failure" || last?.status === "cancelled";
  const refusedFilm = runFailed ? await refusedFilmForRun(counts) : null;
  const health = resolveVideoWorkerHealth({ note: last, counts, refusedFilm, sameRun, now: Date.now() });

  if (health.kind === "healthy") return null;

  if (health.kind === "refusals") {
    return (
      <div role="status" dir="rtl" className="mb-6 rounded-2xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm leading-7 text-brand-cream/85">
        <p className="font-bold">
          {health.countsFromLinkedRun
            ? health.processed > 0
              ? `العامل يعمل، وآخر تشغيل رفض ${health.refused} من ${health.processed} فيلمًا`
              : "العامل يعمل، وآخر تشغيل رفض الفيلم الذي حاول إنتاجه"
            : health.processed > 0
              ? `العامل يعمل، وآخر معالجة للطابور رفضت ${health.refused} من ${health.processed} فيلمًا`
              : "العامل يعمل، وآخر معالجة للطابور رفضت الفيلم الذي حاولت إنتاجه"}
        </p>
        {health.countsFromLinkedRun ? null : (
          <p className="mt-1 text-amber-100/70">
            الأرقام من آخر معالجة سجّلها الطابور، والرابط أدناه إلى آخر تشغيل سجّله المشغّل - وهما تشغيلان مختلفان.
          </p>
        )}
        <p className="mt-1 text-amber-100/80">
          الفيلم المرفوض لم يُنتج ولم يُنشر، والسبب مسجّل على الطلب نفسه
          {health.filmId ? ` (${health.filmId.slice(0, 8)})` : ""}
          {health.reason ? `: ${health.reason}` : ""}.
          هذا ليس عطلًا في العامل.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          {health.runUrl ? (
            <a href={health.runUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-amber-400/40 px-3 py-1.5 text-xs hover:bg-amber-400/10">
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
        {health.failed
          ? `آخر تشغيل في GitHub Actions انتهى بحالة «${health.status === "cancelled" ? "ملغى" : "فشل"}»${last?.at ? ` بتاريخ ${formatAdminDateTime(last.at, { locale: "ar-EG", ...({ timeZone: "Africa/Cairo" }) })}` : ""}.`
          : null}{" "}
        {health.stale && counts?.finishedAt
          ? `آخر معالجة فعلية للطابور كانت قبل ${Math.floor(health.hoursSince ?? 0)} ساعة (الحد المتوقع ${WORKER_STALE_AFTER_HOURS} ساعة).`
          : null}
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        {health.runUrl ? (
          <a href={health.runUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-red-400/40 px-3 py-1.5 text-xs hover:bg-red-500/10">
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
