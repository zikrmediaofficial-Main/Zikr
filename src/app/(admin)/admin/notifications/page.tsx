export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { Container } from "@/components/ui/container";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminEmptyState } from "@/features/admin/components/ui/admin-empty-state";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { readAdminRows } from "@/features/admin/services/safe-read";
import { createAdminNotificationAction, markAdminNotificationsReadAction } from "@/app/(admin)/admin/system-actions";

export const metadata: Metadata = { title: "تنبيهات الإدارة | الأدمن" };

type NotificationRow = { id: string; title: string; body: string; type: string | null; read: boolean; metadata: Record<string, unknown> | null; created_at: string };

export default async function AdminNotificationsPage() {
  await requireAdminPermission("notifications.manage");
  const notificationsRead = await readAdminRows<NotificationRow>(
    "/rest/v1/notifications?select=id,title,body,type,read,metadata,created_at&user_id=is.null&order=created_at.desc&limit=100",
  );
  const rows = notificationsRead.ok ? notificationsRead.rows : [];
  const loaded = notificationsRead.ok;

  return (
    <Container className="py-10 space-y-6" dir="rtl">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.2em] text-ink-faint">إدارة التنبيهات</p>
          <h1 className="mt-2 text-3xl font-bold text-brand-gold">تنبيهات الإدارة</h1>
          <p className="mt-2 text-sm leading-7 text-brand-cream/50">قناة تشغيلية للتنبيهات العامة الخاصة بالإدارة، مع سجل تدقيق.</p>
        </div>
        <form action={markAdminNotificationsReadAction}><button className="rounded-xl border border-brand-gold/20 px-4 py-2 text-sm text-brand-gold hover:bg-brand-gold/10">تحديد الكل كمقروء</button></form>
      </header>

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
          <AdminEmptyState title="لا توجد تنبيهات." description="يظهر هنا كل تنبيه عام أُنشئ من هذه الصفحة أو من الأنظمة." />
        ) : null}
      </section>
    </Container>
  );
}
