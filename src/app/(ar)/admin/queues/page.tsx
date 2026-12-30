import type { Metadata } from "next";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import { readAdminRows } from "@/features/admin/services/safe-read";
import { countLabel } from "@/lib/i18n/arabic-count";
import { supabaseServerAdminCount } from "@/lib/supabase/server";

import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
import { Container } from "@/components/ui/container";
import { AdminEmptyState } from "@/features/admin/components/ui/admin-empty-state";
export const dynamic = "force-dynamic";

type QueueRow = { id?: string; status?: string; created_at?: string; updated_at?: string; error_message?: string | null };
type QueueCard = { key: string; title: string; href: string; rows: QueueRow[]; ok: boolean; statuses: string[]; table: string; exactCounts: Record<string, number | null> | null; failedHref: string | null };

async function exactStatusCounts(table: string, statuses: string[]): Promise<Record<string, number | null> | null> {
  try {
    const entries = await Promise.all(
      statuses.map(async (status) => {
        try {
          return [status, await supabaseServerAdminCount(table, { column: "status", value: status })] as const;
        } catch {
          return [status, null] as const;
        }
      }),
    );
    return Object.fromEntries(entries);
  } catch {
    return null;
  }
}

async function loadQueue(path: string) {
  return readAdminRows<QueueRow>(path);
}

function statusLabel(status: string) {
  return ({ pending: "انتظار", queued: "انتظار", processing: "معالجة", retry_wait: "إعادة المحاولة", partial: "جزئي", failed: "فشل", published: "منشور", completed: "مكتمل", generated: "تم التوليد", approved: "معتمد", cancelled: "ملغى", needs_source: "بحاجة إلى مصدر", needs_replacement: "بحاجة إلى استبدال الفيلم" } as Record<string, string>)[status] ?? status;
}

function QueueCard({ queue }: { queue: QueueCard }) {
  // Review finding P2: counters come from exact per-status counts when available;
  // the 200-row sample is only a fallback and is labeled as such.
  const counts = queue.statuses.map((status) => {
    const exact = queue.exactCounts?.[status];
    return [status, exact ?? queue.rows.filter((row) => row.status === status).length, exact === null || exact === undefined] as const;
  });
  const failed = counts.find(([status]) => status === "failed")?.[1] ?? 0;
  const anySampled = counts.some(([, , sampled]) => sampled);
  return (
    <section className="rounded-3xl border border-brand-gold/10 bg-black/15 p-5" aria-labelledby={`${queue.key}-heading`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`${queue.key}-heading`} className="text-lg font-bold text-brand-gold">{queue.title}</h2>
          <p className="mt-1 text-xs text-brand-cream/40">{queue.ok ? (anySampled ? `العدادات من عينة آخر ${countLabel(queue.rows.length, { one: "عنصر واحد", two: "عنصرين", few: "عناصر", many: "عنصرًا" })}` : `عدادات دقيقة · آخر قراءة ${countLabel(queue.rows.length, { one: "عنصر واحد", two: "عنصرين", few: "عناصر", many: "عنصرًا" })}`) : "تعذر قراءة الطابور"}</p>
        </div>
        <a href={queue.href} className="rounded-xl border border-brand-gold/20 px-3 py-2 text-xs text-brand-gold hover:bg-brand-gold/10">فتح المركز</a>
      </div>
      {!queue.ok ? (
        <div role="alert" className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] p-3 text-sm text-brand-cream/60">البيانات غير متاحة حاليًا، ولم يتم تحويلها إلى أصفار.</div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {counts.map(([status, count]) => {
              const value = <p className="mt-1 text-2xl font-bold tabular-nums">{count.toLocaleString("ar-EG-u-nu-latn")}</p>;
              // A failure count is the one number on this page that leads somewhere: the row that
              // failed. It used to be as inert as the rest, so the monitor could tell you four had
              // failed and leave you to find them in another section. Only the queues whose own page
              // accepts a filter get the link; the others keep the plain number rather than a link
              // that would land on an unfiltered list and look like it had filtered.
              return (
                <div key={status} className={`rounded-xl border p-3 ${status === "failed" ? "border-red-400/25 bg-red-400/[0.06] text-brand-cream/60" : "border-brand-gold/8 bg-black/10 text-brand-cream"}`}>
                  <p className="text-[11px] opacity-60">{statusLabel(status)}</p>
                  {status === "failed" && queue.failedHref && count > 0 ? (
                    <a href={queue.failedHref} className="block hover:underline" title={queue.failedHref.includes("filter=failed") ? "افتح الفاشلة في طابورها" : "افتح العنصر الفاشل"}>
                      {value}
                    </a>
                  ) : value}
                </div>
              );
            })}
          </div>
          <p className={`mt-4 text-xs ${failed ? "text-red-200" : "text-emerald-200/75"}`}>{failed ? `${countLabel(failed, { one: "عنصر واحد يحتاج إلى تدخل", two: "عنصران يحتاجان إلى تدخل", few: "عناصر تحتاج إلى تدخل", many: "عنصرًا يحتاج إلى تدخل" })}` : "لا يوجد فشل مسجل في القراءة الحالية"}</p>
        </>
      )}
    </section>
  );
}

export const metadata: Metadata = { title: "مركز الطوابير | الأدمن" };

export default async function AdminQueuesPage() {
  const admin = await requireAdminPermission("dashboard.view");
  const canViewVideo = hasAdminPermission(admin.role, "video.manage");
  const canViewSocial = hasAdminPermission(admin.role, "social.manage");
  const canViewContent =
    hasAdminPermission(admin.role, "content.manage") ||
    hasAdminPermission(admin.role, "content.publish");
  const canViewTranslation = hasAdminPermission(admin.role, "knowledge.manage");

  const [video, social, content, translation] = await Promise.all([
    canViewVideo ? loadQueue("/rest/v1/video_generation_requests?select=id,status,created_at,updated_at,error_message&order=created_at.desc&limit=200") : null,
    canViewSocial ? loadQueue("/rest/v1/social_publish_queue?select=id,status,created_at,updated_at,error_message&order=created_at.desc&limit=200") : null,
    canViewContent ? loadQueue("/rest/v1/content_publish_queue?select=id,status,created_at,updated_at,error_message&order=created_at.desc&limit=200") : null,
    canViewTranslation ? loadQueue("/rest/v1/content_translation_queue?select=id,status,created_at,updated_at,error_message&order=created_at.desc&limit=200") : null,
  ]);

  const queueSpecs = [
    video ? { key: "video", table: "video_generation_requests", title: "طابور الفيديو", href: "/admin/video/requests", rows: video.ok ? video.rows : [], ok: video.ok, statuses: ["pending", "processing", "completed", "retry_wait", "failed"] } : null,
    social ? { key: "social", table: "social_publish_queue", title: "طابور النشر الاجتماعي", href: "/admin/social", rows: social.ok ? social.rows : [], ok: social.ok, statuses: ["queued", "processing", "published", "partial", "failed"] } : null,
    content ? { key: "content", table: "content_publish_queue", title: "طابور نشر المحتوى", href: "/admin/content?tab=editorial", rows: content.ok ? content.rows : [], ok: content.ok, statuses: ["queued", "processing", "published", "cancelled", "failed"] } : null,
    translation ? { key: "translation", table: "content_translation_queue", title: "طابور الترجمة", href: "/admin/content", rows: translation.ok ? translation.rows : [], ok: translation.ok, statuses: ["queued", "processing", "generated", "approved", "published", "completed", "failed"] } : null,
  ].filter((spec) => spec !== null);
  const exactCountsList = await Promise.all(queueSpecs.map((spec) => exactStatusCounts(spec.table, spec.statuses)));
  const queues: QueueCard[] = queueSpecs.map((spec, index) => {
    const exact = exactCountsList[index];
    const failedRows = spec.rows.filter((row) => row.status === "failed");
    const failedCount = exact?.failed ?? (spec.ok ? failedRows.length : 0);
    // The video queue's page accepts ?filter=failed, so one failure can be opened directly. The
    // others do not take a filter yet, so they get no link rather than one that lies.
    const failedHref =
      spec.key === "video" && failedCount > 0
        ? failedCount === 1 && failedRows[0]?.id
          ? `/admin/video/requests/${failedRows[0].id}`
          : "/admin/video/requests?filter=failed"
        : null;
    return { ...spec, exactCounts: exact, failedHref };
  });
  return <Container className="max-w-[1800px] space-y-6 p-4 md:p-8" dir="rtl">
    <AdminPageHeader
      eyebrow={<>OPERATIONS QUEUE CENTER</>}
      title="مركز الطوابير"
      description={<>قراءة موحدة للطوابير التشغيلية مع إبقاء حالة البيانات غير المتاحة واضحة.</>}
    />
    <div className="grid gap-4 xl:grid-cols-2">{queues.length ? queues.map((queue) => <QueueCard key={queue.key} queue={queue} />) : <AdminEmptyState title="لا توجد طوابير متاحة حسب صلاحيات هذا الحساب." tone="empty" />}</div>
  </Container>;
}
