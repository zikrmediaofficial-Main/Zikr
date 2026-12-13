export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { BreakableValue } from "@/features/admin/components/ui/breakable-value";
import { requireAdminPermission } from "@/features/admin/services/admin";
import inventory from "@/features/admin/omnis/db-inventory.generated.json";

export const metadata: Metadata = { title: "استوديو قاعدة البيانات والـ API | ZIKR OMNIS" };

export default async function OmnisDatabaseStudioPage() {
  await requireAdminPermission("system.manage");
  const noPolicy = inventory.tables.filter((t) => t.policies === 0);
  const columns: readonly AdminColumn<(typeof inventory.tables)[number]>[] = [
    // The table name is what the reader came for: it wraps rather than truncating at the fixed
    // machine-value width, because a name cut to 'background_reminder_prefer…' identifies nothing.
    { key: "table", header: "الجدول", className: "min-w-[14rem] font-mono", render: (t) => (
      <span dir="ltr">
        <BreakableValue value={t.table} boundaries="_" />
      </span>
    ) },
    { key: "createdIn", header: "أُنشئ في", break: "keep", className: "font-mono text-brand-cream/55", render: (t) => t.createdIn },
    { key: "rls", header: "RLS", className: "min-w-[4rem]", render: (t) => (t.rls ? "نعم" : "لا") },
    { key: "policies", header: "السياسات", className: "min-w-[4rem] text-brand-cream/70", render: (t) => t.policies },
  ];
  return (
    <Container className="space-y-7 py-8 md:py-10" dir="rtl">
      <header className="space-y-3">
        <Link href="/admin/omnis" className="text-xs text-brand-gold/70 hover:text-brand-gold">← OMNIS</Link>
        <h1 className="text-3xl font-bold text-brand-gold">استوديو قاعدة البيانات والـ API</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          جرد ثابت مولَّد من ملفات الترحيل ومسارات API في المستودع (للقراءة فقط، لا اتصال بقاعدة البيانات الحية). {inventory.migrationCount} ترحيلًا، آخرها {inventory.latestMigration}.
          الجرد يعكس الملفات وليس حالة التطبيق الحية؛ ملفات OMNIS الجديدة قد لا تكون مطبّقة بعد. التحديث: node scripts/generate-db-inventory.mjs.
        </p>
      </header>
      <AdminCard
        padded={false}
        title={`الجداول (${inventory.tables.length})`}
        description={`${noPolicy.length} جدولًا بلا سياسات RLS (وصول عبر مفتاح الخدمة فقط): ${noPolicy.map((t) => t.table).join("، ")}`}
      >
        <AdminTable
          rows={inventory.tables}
          getRowKey={(t) => t.table}
          emptyTitle="الجرد لا يسرد أي جدول."
          emptyDescription="أعد توليد الجرد: node scripts/generate-db-inventory.mjs."
          columns={columns}
        />
      </AdminCard>
      <section className="space-y-2">
        <h2 className="font-bold text-brand-gold">مسارات API ({inventory.routes.length})</h2>
        <ul className="grid gap-1 text-xs sm:grid-cols-2">
          {inventory.routes.map((r) => (
            <li key={r.path} className="rounded-lg border border-brand-gold/10 bg-black/15 p-2"><span className="font-mono" dir="ltr">{r.path}</span> <span className="text-brand-cream/50">{r.methods.join(" ")}</span></li>
          ))}
        </ul>
      </section>
    </Container>
  );
}
