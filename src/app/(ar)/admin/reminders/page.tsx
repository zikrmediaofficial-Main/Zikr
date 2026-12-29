import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { countLabel } from "@/lib/i18n/arabic-count";
import { formatAdminDate, formatAdminDateTime } from "@/features/admin/lib/format-date";
import { AdminTable } from "@/features/admin/components/ui/admin-table";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { readAdminRows } from "@/features/admin/services/safe-read";
import { supabaseServerAdminCount } from "@/lib/supabase/server";
import { toggleReminderAction } from "./actions";

import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
import { Container } from "@/components/ui/container";
export const dynamic = "force-dynamic";

type ReminderRow = { id: string; type: string | null; enabled: boolean | null; created_at: string | null; updated_at: string | null };

const TYPE_LABELS: Record<string, string> = {
  prayer: "الصلاة",
  adhkar: "الأذكار",
  quran: "القرآن",
  fasting: "الصيام",
  custom: "مخصص",
};

async function exactCount(filter?: { column: string; value?: string }): Promise<number | null> {
  try {
    return await supabaseServerAdminCount("reminders", filter);
  } catch {
    return null;
  }
}

export const metadata: Metadata = { title: "التذكيرات | الأدمن" };

export default async function AdminRemindersPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAdminPermission("notifications.read");
  const { error } = await searchParams;

  const [read, total, enabled, disabled] = await Promise.all([
    readAdminRows<ReminderRow>("/rest/v1/reminders?select=id,type,enabled,created_at,updated_at&order=created_at.desc&limit=50"),
    exactCount(),
    exactCount({ column: "enabled", value: "true" }),
    exactCount({ column: "enabled", value: "false" }),
  ]);
  const rows = read.ok ? read.rows : [];

  const byType = rows.reduce<Record<string, number>>((acc, row) => {
    const key = row.type ?? "غير محدد";
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});

  const cards = [
    { label: "إجمالي التذكيرات", value: total },
    { label: "مفعّلة", value: enabled },
    { label: "معطّلة", value: disabled },
  ];

  return (
    <Container className="max-w-5xl py-8" dir="rtl">
      <AdminPageHeader
      title="التذكيرات"
      description={<>جدول التذكيرات يحمل جدول كل مستخدم على حدة، فهذه الشاشة تعرض الأعداد والنوع وتفعّل أو توقف التذكير فقط، ولا تعرض أو تعدّل مواعيد أحد.</>}
/>

      {error ? (
        <p role="alert" className="mb-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-brand-cream/60">
          {error}
        </p>
      ) : null}

      <section className="mb-6 grid gap-3 sm:grid-cols-3">
        {cards.map((card) => (
          <div key={card.label} className="rounded-3xl border border-brand-gold/10 bg-black/15 p-5">
            <p className="text-xs text-brand-cream/50">{card.label}</p>
            <p className="mt-2 text-2xl font-bold text-brand-gold">{card.value ?? "—"}</p>
            {card.value === null ? <p className="mt-1 text-[11px] text-brand-cream/40">تعذر العد الدقيق</p> : null}
          </div>
        ))}
      </section>

      <section className="mb-6 rounded-3xl border border-brand-gold/10 bg-black/15 p-5">
        <h2 className="text-lg font-bold text-brand-gold">التوزيع حسب النوع</h2>
        {Object.keys(byType).length === 0 ? (
          <p className="mt-2 text-sm text-brand-cream/50">لا توجد تذكيرات مسجّلة.</p>
        ) : (
          <ul className="mt-3 flex flex-wrap gap-2 text-sm text-brand-cream/70">
            {Object.entries(byType).map(([type, count]) => (
              <li key={type} className="rounded-full border border-brand-gold/20 px-3 py-1">
                {TYPE_LABELS[type] ?? type}: {count}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11px] text-brand-cream/40">
          {rows.length === 0
            ? "الأعداد حسب النوع: العينة فارغة."
            : `الأعداد حسب النوع من عينة آخر ${countLabel(rows.length, { one: "صف واحد", two: "صفين", few: "صفوف", many: "صفًا" })}.`}
        </p>
      </section>

      <section className="rounded-3xl border border-brand-gold/20 bg-paper-raised p-5">
        <h2 className="text-lg font-bold text-brand-gold">أحدث التذكيرات</h2>
        <div className="mt-4">
          <AdminTable
            caption="أحدث التذكيرات"
            rows={read.ok ? rows : []}
            getRowKey={(row) => row.id}
            unavailable={!read.ok}
            emptyTitle="لا توجد صفوف لعرضها."
            emptyDescription={read.ok ? undefined : "تعذّرت قراءة التذكيرات، وهذا لا يعني أنها فارغة."}
            columns={[
              { key: "type", header: "النوع", render: (row) => <span className="text-ink">{TYPE_LABELS[row.type ?? ""] ?? row.type ?? "غير محدد"}</span> },
              { key: "state", header: "الحالة", render: (row) => <span className="text-ink-soft">{row.enabled ? "مفعّل" : "معطّل"}</span> },
              {
                key: "created",
                header: "أُنشئ",
                render: (row) => (
                  <span className="text-xs text-ink-soft">{formatAdminDate(row.created_at)}</span>
                ),
              },
              {
                key: "action",
                header: "إجراء",
                render: (row) => (
                  <form action={toggleReminderAction}>
                    <input type="hidden" name="id" value={row.id} />
                    <input type="hidden" name="enabled" value={row.enabled ? "false" : "true"} />
                    <button type="submit" className="rounded-full border border-brand-gold/30 px-3 py-1 text-xs text-brand-gold hover:bg-brand-gold/10">
                      {row.enabled ? "إيقاف" : "تفعيل"}
                    </button>
                  </form>
                ),
              },
            ]}
          />
        </div>
      </section>

      <p className="mt-6 text-xs text-brand-cream/40">
        العودة إلى <Link className="text-brand-gold" href="/admin">لوحة التحكم</Link>
      </p>
    </Container>
  );
}
