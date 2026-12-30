import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import { readAdminRows } from "@/features/admin/services/safe-read";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { createRelationAction, toggleRelationPublishedAction } from "./actions";

import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
import { Container } from "@/components/ui/container";
export const dynamic = "force-dynamic";

function relationColumns({
  canPublish,
}: {
  canPublish: boolean;
}): readonly AdminColumn<RelationRow>[] {
  return [
    {
      key: "source",
      header: "المصدر",
      // Slugs are hyphenated, so a narrow column breaks them at their own hyphens rather than
      // anywhere; holding them on one line made the two slug columns wider than the card.
      className: "min-w-[9rem]",
      render: (row) => (
        <>
          <span className="block font-bold">{row.source_slug}</span>
          <span className="block text-[11px] text-ink-faint">{row.source_type}</span>
        </>
      ),
    },
    {
      key: "target",
      header: "الهدف",
      className: "min-w-[9rem]",
      render: (row) => (
        <>
          <span className="block font-bold">{row.target_slug}</span>
          <span className="block text-[11px] text-ink-faint">{row.target_type}</span>
        </>
      ),
    },
    {
      key: "kind",
      header: "النوع",
      className: "text-xs text-brand-cream/60",
      render: (row) => `${row.relation_kind} · ${row.weight}`,
    },
    {
      key: "status",
      header: "الحالة",
      render: (row) => (row.is_published ? "منشور" : "مسودة"),
    },
    {
      key: "action",
      header: "إجراء",
      // A button label that wraps makes the whole row three times taller than its text: the row
      // height follows the tallest cell, and the tallest cell was this one.
      className: "min-w-[7rem]",
      render: (row) =>
        canPublish ? (
          <form action={toggleRelationPublishedAction}>
            <input type="hidden" name="id" value={row.id} />
            <input type="hidden" name="is_published" value={row.is_published ? "false" : "true"} />
            <button
              type="submit"
              className="whitespace-nowrap rounded-full border border-brand-gold/30 px-3 py-1 text-xs text-brand-gold hover:bg-brand-gold/10"
            >
              {row.is_published ? "إلغاء النشر" : "نشر"}
            </button>
          </form>
        ) : (
          <span className="text-xs text-ink-faint">يحتاج صلاحية النشر</span>
        ),
    },
  ];
}

type RelationRow = {
  id: string;
  source_type: string;
  source_slug: string;
  target_type: string;
  target_slug: string;
  relation_kind: string;
  weight: number;
  is_published: boolean;
};

const TYPE_HINTS = "article · dua · dhikr · story · occasion · video · reciter";

export const metadata: Metadata = { title: "الربط بين المحتوى | الأدمن" };

export default async function AdminRelationsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const adminProfile = await requireAdminPermission("content.read");
  const { error } = await searchParams;
  // This page is readable with content.manage, but publishing runs under
  // content.publish. Only offer a control the signed-in role can actually execute.
  const canPublish = hasAdminPermission(adminProfile.role, "content.publish");

  const read = await readAdminRows<RelationRow>(
    "/rest/v1/content_relations?select=id,source_type,source_slug,target_type,target_slug,relation_kind,weight,is_published&order=weight.desc,created_at.desc&limit=200",
  );
  const rows = read.ok ? read.rows : [];
  const published = rows.filter((row) => row.is_published).length;

  return (
    <Container className="max-w-5xl py-8" dir="rtl">
      <AdminPageHeader
      title="الربط بين المحتوى"
      description={<>روابط موجّهة بين عناصر المحتوى (مقال بمقال، مقال بمناسبة، دعاء بقصة). الربط يُنشأ غير منشور، ولا يظهر للزوّار قبل النشر.</>}
/>

      {error ? (
        <p role="alert" className="mb-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-brand-cream/60">
          {error}
        </p>
      ) : null}

      <section className="mb-6 rounded-3xl border border-brand-gold/10 bg-black/15 p-5">
        <h2 className="text-lg font-bold text-brand-gold">إضافة ربط</h2>
        <form action={createRelationAction} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-brand-cream/60">
            نوع المصدر
            <input name="source_type" required placeholder="article" className="mt-1 w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-sm text-brand-cream" />
          </label>
          <label className="text-xs text-brand-cream/60">
            معرّف المصدر
            <input name="source_slug" required placeholder="virtues-of-dhikr" className="mt-1 w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-sm text-brand-cream" />
          </label>
          <label className="text-xs text-brand-cream/60">
            نوع الهدف
            <input name="target_type" required placeholder="occasion" className="mt-1 w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-sm text-brand-cream" />
          </label>
          <label className="text-xs text-brand-cream/60">
            معرّف الهدف
            <input name="target_slug" required placeholder="ramadan" className="mt-1 w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-sm text-brand-cream" />
          </label>
          <label className="text-xs text-brand-cream/60">
            نوع العلاقة
            <input name="relation_kind" placeholder="related" className="mt-1 w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-sm text-brand-cream" />
          </label>
          <label className="text-xs text-brand-cream/60">
            الترتيب
            <input name="weight" inputMode="numeric" defaultValue="0" className="mt-1 w-full rounded-xl border border-brand-gold/20 bg-black/30 px-3 py-2 text-sm text-brand-cream" />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" className="rounded-full border border-brand-gold/30 bg-brand-gold/10 px-4 py-2 text-sm text-brand-gold">
              إنشاء
            </button>
          </div>
        </form>
        <p className="mt-3 text-[11px] text-ink-faint">
          الأنواع المتاحة: {TYPE_HINTS}. المعرّفات بحروف إنجليزية صغيرة وأرقام وشرطات.
        </p>
      </section>

      <section className="rounded-3xl border border-brand-gold/10 bg-black/15 p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-bold text-brand-gold">القائمة</h2>
          <p className="text-xs text-brand-cream/50">
            {rows.length} ربط · منشور {published}
          </p>
        </div>
        <div className="mt-4">
          <AdminTable
            rows={read.ok ? rows : []}
            unavailable={!read.ok}
            getRowKey={(row) => row.id}
            emptyTitle="لا توجد روابط بعد."
            emptyDescription="أضف ربطًا من النموذج أعلاه ليظهر هنا."
            columns={relationColumns({ canPublish })}
          />
        </div>
      </section>

      <p className="mt-6 text-xs text-ink-faint">
        العودة إلى <Link className="text-brand-gold" href="/admin">لوحة التحكم</Link>
      </p>
    </Container>
  );
}
