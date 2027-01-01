export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { Container } from "@/components/ui/container";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminEmptyState } from "@/features/admin/components/ui/admin-empty-state";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { readAdminRows } from "@/features/admin/services/safe-read";
import { createAdminNotificationAction, markAdminNotificationsReadAction } from "@/app/(ar)/admin/system-actions";
import { buildOperationalAlerts } from "@/features/admin/lib/operational-alerts";
import { getAdminSnapshot } from "@/features/admin/services/platform";

import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
export const metadata: Metadata = { title: "تنبيهات الإدارة | الأدمن" };

type NotificationRow = { id: string; title: string; body: string; type: string | null; read: boolean; metadata: Record<string, unknown> | null; created_at: string };

/**
 * The state of now, from the same read the dashboard's command centre uses.
 *
 * It is deliberately separate from the log below: the log is what a person wrote, this is what the
 * system can see right now. A failed read returns null and the page says it could not read the
 * state, rather than rendering "nothing needs attention".
 */
async function loadOperationalSnapshot() {
  try {
    return await getAdminSnapshot();
  } catch (error) {
    console.error("[admin/notifications] operational snapshot unavailable", error);
    return null;
  }
}

export default async function AdminNotificationsPage() {
  await requireAdminPermission("notifications.read");
  const snapshot = await loadOperationalSnapshot();
  const operationalAlerts = snapshot
    ? buildOperationalAlerts({ videoFailed: snapshot.queues.videoFailed, videoRequestsHref: "/admin/video/requests" })
    : [];
  const videoQueueRead = snapshot ? snapshot.queues.videoFailed !== null : false;
  const notificationsRead = await readAdminRows<NotificationRow>(
    "/rest/v1/notifications?select=id,title,body,type,read,metadata,created_at&user_id=is.null&order=created_at.desc&limit=100",
  );
  const rows = notificationsRead.ok ? notificationsRead.rows : [];
  const loaded = notificationsRead.ok;

  return (
    <Container className="py-10 space-y-6" dir="rtl">
      <AdminPageHeader
        eyebrow="إدارة التنبيهات"
        title="تنبيهات الإدارة"
        description="قناة تشغيلية للتنبيهات العامة الخاصة بالإدارة، مع سجل تدقيق."
        actions={
          <>
          {/* التذكيرات عمل هذه الصفحة نفسها: إشعار يُقرأ ويُتصرّف به. لها باب واحد في
              الشريط، والثاني يُفتح من هنا، واختبار التغطية يقرأ هذا الرابط. */}
          <Link
            href="/admin/reminders"
            className="rounded-xl border border-brand-gold/20 px-4 py-2 text-sm text-brand-gold hover:bg-brand-gold/10"
          >
            التذكيرات
          </Link>
          <form action={markAdminNotificationsReadAction}><button className="rounded-xl border border-brand-gold/20 px-4 py-2 text-sm text-brand-gold hover:bg-brand-gold/10">تحديد الكل كمقروء</button></form>
          </>
        }
      />

      <section className="space-y-3" aria-labelledby="operational-now-heading">
        <div>
          <h2 id="operational-now-heading" className="text-lg font-bold text-brand-gold">حالة الآن</h2>
          <p className="mt-1 text-xs leading-6 text-brand-cream/45">
            تُحسب عند فتح الصفحة من نفس القراءة التي يستخدمها مركز الإدارة، وتتغير وحدها مع حالة التشغيل. ما يكتبه إنسان يبقى في السجل أدناه، ولا يختلط بهذا.
          </p>
        </div>
        {!snapshot ? (
          <AdminCard>
            <p className="text-sm leading-7 text-amber-200/80">لم تُقرأ حالة التشغيل الآن، فلا يُقال إن كل شيء سليم. السجل أدناه يبقى كما هو.</p>
          </AdminCard>
        ) : operationalAlerts.length > 0 ? (
          operationalAlerts.map((alert) => (
            <AdminCard key={alert.key}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-semibold text-red-100">{alert.title}</h3>
                <span className="rounded-full border border-red-400/30 px-2 py-0.5 text-[11px] text-red-100">{alert.count.toLocaleString("ar-EG-u-nu-latn")}</span>
              </div>
              <p className="mt-2 text-sm leading-7 text-brand-cream/55">{alert.description}</p>
              <Link href={alert.href} className="mt-3 inline-block text-xs text-brand-gold/80 underline underline-offset-4">افتح الطابور</Link>
            </AdminCard>
          ))
        ) : (
          <AdminCard>
            <p className="text-sm leading-7 text-brand-cream/55">
              {videoQueueRead
                ? "لا شيء يحتاج تدخلًا في طابور الفيديو الآن."
                : "عدد طلبات الفيديو الفاشلة لم يُقرأ في هذه القراءة، فلا يُعرض صفرًا."}
            </p>
          </AdminCard>
        )}
      </section>

      <AdminCard>
      <form action={createAdminNotificationAction} className="grid gap-3 md:grid-cols-2">
        <input name="title" required placeholder="عنوان التنبيه" className="rounded-xl border border-brand-gold/10 bg-black/20 px-3 py-2.5 text-sm text-brand-cream" />
        <input name="type" defaultValue="admin" placeholder="النوع" className="rounded-xl border border-brand-gold/10 bg-black/20 px-3 py-2.5 text-sm text-brand-cream" />
        <textarea name="body" required placeholder="نص التنبيه" rows={3} className="md:col-span-2 rounded-xl border border-brand-gold/10 bg-black/20 px-3 py-2.5 text-sm text-brand-cream" />
        <input name="link" placeholder={"رابط اختياري مثل \u2066/admin/health\u2069"} className="rounded-xl border border-brand-gold/10 bg-black/20 px-3 py-2.5 text-sm text-brand-cream" />
        <button type="submit" className="rounded-xl border border-brand-gold/25 px-4 py-2.5 text-sm font-semibold text-brand-gold hover:bg-brand-gold/10">إنشاء تنبيه</button>
      </form>
      </AdminCard>

      <section className="space-y-3">
        {rows.map((row) => {
          const link = typeof row.metadata?.link === "string" ? row.metadata.link : null;
          // Read and unread are the same surface now, and the state is said in words rather than by
          // tinting the card: a card whose colour depends on a class appended to the shared one is a
          // card whose colour depends on stylesheet order.
          return <AdminCard key={row.id}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {!row.read && <span className="h-2 w-2 shrink-0 rounded-full bg-brand-gold" aria-hidden="true" />}
                <h2 className="font-semibold text-brand-cream">{row.title}</h2>
                {!row.read && <span className="rounded-full border border-brand-gold/25 px-2 py-0.5 text-[11px] text-brand-gold">غير مقروء</span>}
              </div>
              <time className="text-[11px] text-ink-faint">{formatAdminDateTime(row.created_at, { locale: "ar-EG-u-nu-latn" })}</time>
            </div>
            <p className="mt-2 text-sm leading-7 text-brand-cream/55">{row.body}</p>
            {link && <a className="mt-2 inline-block text-xs text-brand-gold" href={link}>فتح الرابط</a>}
          </AdminCard>;
        })}
        {!loaded ? (
          <AdminEmptyState tone="unavailable" title="تعذر قراءة التنبيهات." description="لم تُقرأ القائمة من قاعدة البيانات؛ هذا ليس صفرًا ولا يعني عدم وجود تنبيهات." />
        ) : rows.length === 0 ? (
          <AdminEmptyState title="لا توجد تنبيهات مكتوبة." description="يظهر هنا كل تنبيه عام أُنشئ من هذه الصفحة أو من الأنظمة." />
        ) : null}
      </section>
    </Container>
  );
}
