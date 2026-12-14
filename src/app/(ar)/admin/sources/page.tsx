export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { Container } from "@/components/ui/container";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { BreakableValue } from "@/features/admin/components/ui/breakable-value";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";
import { setSourceVerifiedAction } from "./actions";

export const metadata: Metadata = { title: "مصادر المحتوى | الأدمن" };

type Source = {
  id: string;
  name_ar: string;
  name_en: string | null;
  source_type: string;
  url: string | null;
  license: string | null;
  attribution: string | null;
  authority_level: number;
  verified: boolean;
  notes: string | null;
  updated_at: string;
};

export default async function AdminSourcesPage() {
  await requireAdminPermission("sources.manage");

  // A failed read used to become an empty list, so the counters printed 0 and 0:
  // "no sources" and "nothing needs review" for a read that never happened.
  let sourcesUnavailable = false;
  const sources = await supabaseServerAdminRequest<Source[]>(
    "/rest/v1/content_sources?select=id,name_ar,name_en,source_type,url,license,attribution,authority_level,verified,notes,updated_at&order=authority_level.desc,name_ar.asc&limit=300",
    { method: "GET" },
  ).catch((error) => {
    console.error("[admin/sources] failed to load sources:", error);
    sourcesUnavailable = true;
    return [];
  });
  const count = (value: number) => (sourcesUnavailable ? "غير متاح" : value.toLocaleString("ar-EG-u-nu-latn"));

  const columns: readonly AdminColumn<(typeof sources)[number]>[] = [
    {
      key: "name",
      header: "المصدر",
      className: "min-w-[10rem]",
      render: (source) => (
        <>
          <div className="font-medium text-brand-cream/85">{source.name_ar || source.name_en || "بدون اسم"}</div>
          {source.name_en && <div className="mt-1 text-xs text-ink-faint" dir="ltr">{source.name_en}</div>}
        </>
      ),
    },
    // A type is a machine value: wrapped anywhere it reads as "qu ra n".
    { key: "type", header: "النوع", break: "keep", className: "min-w-[6rem] text-brand-cream/45", render: (source) => source.source_type || "—" },
    {
      // A source URL is long and the reader needs the whole of it, so it wraps instead of holding
      // the table open on one line.
      key: "url",
      header: "الرابط",
      className: "min-w-[10rem] max-w-[18rem] text-xs",
      render: (source) =>
        source.url ? (
          <a href={source.url} target="_blank" rel="noopener noreferrer" className="text-brand-gold/70 hover:text-brand-gold">
            <BreakableValue value={source.url} />
          </a>
        ) : (
          "—"
        ),
    },
    {
      key: "rights",
      header: "الحقوق/النسب",
      className: "min-w-[9rem] text-brand-cream/45",
      render: (source) => [source.license, source.attribution].filter(Boolean).join(" · ") || "—",
    },
    { key: "authority", header: "السلطة", break: "keep", className: "text-brand-gold", render: (source) => source.authority_level },
    {
      key: "verified",
      header: "التحقق",
      break: "keep",
      render: (source) =>
        source.verified ? <span className="text-emerald-300">موثّق</span> : <span className="text-amber-300">غير موثّق</span>,
    },
    {
      key: "updated",
      header: "آخر تحديث",
      className: "min-w-[8rem] whitespace-nowrap text-xs text-brand-cream/40",
      render: (source) => (source.updated_at ? formatAdminDateTime(source.updated_at, { locale: "ar-EG-u-nu-latn" }) : "—"),
    },
    {
      key: "action",
      header: "إجراء",
      // A button label that wraps makes the row as tall as the wrapped label: the row follows its
      // tallest cell, and this cell is the tallest whenever the column is squeezed.
      className: "min-w-[6.5rem]",
      render: (source) => (
        <form action={setSourceVerifiedAction}>
          <input type="hidden" name="id" value={source.id} />
          <input type="hidden" name="verified" value={source.verified ? "false" : "true"} />
          <button type="submit" className="whitespace-nowrap rounded-lg border border-brand-gold/20 px-2.5 py-1.5 text-xs text-brand-gold">
            {source.verified ? "إلغاء التوثيق" : "توثيق"}
          </button>
        </form>
      ),
    },
  ];

  return (
    <Container className="py-10 space-y-6" dir="rtl">
      <header>
        <p className="text-xs tracking-[0.2em] text-ink-faint">SOURCE GOVERNANCE</p>
        <h1 className="mt-2 text-3xl font-bold text-brand-gold">مصادر المحتوى</h1>
        <p className="mt-2 text-sm leading-7 text-brand-cream/50">
          جرد المصادر والحقوق ودرجة السلطة قبل اعتماد المحتوى للنشر.
        </p>
      </header>

      {sourcesUnavailable ? (
        <section role="alert" className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm leading-7 text-ink">
          تعذّرت قراءة جدول المصادر، فالأرقام أدناه غير معروفة وليست صفرًا، والقائمة غير معروضة. أعد تحميل الصفحة قبل أن تعتمد مصدرًا أو تحكم على تغطية الحقوق.
        </section>
      ) : null}

      <section className="grid gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-brand-gold/20 bg-paper-raised p-5">
          <p className="text-xs text-ink-faint">إجمالي المصادر</p>
          <p className="mt-2 text-3xl font-bold text-brand-gold">{count(sources.length)}</p>
        </div>
        <div className="rounded-2xl border border-emerald-600/20 bg-paper-raised p-5">
          <p className="text-xs text-ink-faint">مصادر موثقة</p>
          <p className="mt-2 text-3xl font-bold text-emerald-300">
            {count(sources.filter((source) => source.verified).length)}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-600/25 bg-paper-raised p-5">
          <p className="text-xs text-ink-faint">تحتاج مراجعة</p>
          <p className="mt-2 text-3xl font-bold text-amber-300">
            {count(sources.filter((source) => !source.verified).length)}
          </p>
        </div>
      </section>

      <AdminCard padded={false}>
        <AdminTable
          rows={sources}
          getRowKey={(source) => source.id}
          emptyTitle="لا توجد مصادر مسجلة حاليًا."
          emptyDescription="أضف مصدرًا ليظهر في هذا الجدول."
          columns={columns}
        />
      </AdminCard>
    </Container>
  );
}
