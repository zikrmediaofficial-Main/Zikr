import { LocaleLink as Link } from "@/components/layout/locale-link";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import { readAdminRows } from "@/features/admin/services/safe-read";
import { createRelationAction, toggleRelationPublishedAction } from "./actions";

export const dynamic = "force-dynamic";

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

export default async function AdminRelationsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const adminProfile = await requireAdminPermission("content.manage");
  const { error } = await searchParams;
  // This page is readable with content.manage, but publishing runs under
  // content.publish. Only offer a control the signed-in role can actually execute.
  const canPublish = hasAdminPermission(adminProfile.role, "content.publish");

  const read = await readAdminRows<RelationRow>(
    "/rest/v1/content_relations?select=id,source_type,source_slug,target_type,target_slug,relation_kind,weight,is_published&order=weight.desc,created_at.desc&limit=200",
  );
  const rows = read.rows;
  const published = rows.filter((row) => row.is_published).length;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-brand-gold">الربط بين المحتوى</h1>
        <p className="mt-2 text-sm text-brand-cream/60">
          روابط موجّهة بين عناصر المحتوى (مقال بمقال، مقال بمناسبة، دعاء بقصة). الربط يُنشأ غير منشور، ولا يظهر للزوّار قبل النشر.
        </p>
      </header>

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
        <p className="mt-3 text-[11px] text-brand-cream/40">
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
        {!read.ok ? (
          <p className="mt-3 text-sm text-red-200">تعذر قراءة الروابط الآن.</p>
        ) : rows.length === 0 ? (
          <p className="mt-3 text-sm text-brand-cream/50">لا توجد روابط بعد.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="text-xs text-brand-cream/50">
                <tr>
                  <th className="px-3 py-2">المصدر</th>
                  <th className="px-3 py-2">الهدف</th>
                  <th className="px-3 py-2">النوع</th>
                  <th className="px-3 py-2">الحالة</th>
                  <th className="px-3 py-2">إجراء</th>
                </tr>
              </thead>
              <tbody className="text-brand-cream/80">
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-brand-gold/10">
                    <td className="px-3 py-2">
                      <span className="font-bold">{row.source_slug}</span>
                      <span className="ms-2 text-[11px] text-brand-cream/40">{row.source_type}</span>
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-bold">{row.target_slug}</span>
                      <span className="ms-2 text-[11px] text-brand-cream/40">{row.target_type}</span>
                    </td>
                    <td className="px-3 py-2 text-xs text-brand-cream/60">
                      {row.relation_kind} · {row.weight}
                    </td>
                    <td className="px-3 py-2">{row.is_published ? "منشور" : "مسودة"}</td>
                    <td className="px-3 py-2">
                      {canPublish ? (
                      <form action={toggleRelationPublishedAction}>
                        <input type="hidden" name="id" value={row.id} />
                        <input type="hidden" name="is_published" value={row.is_published ? "false" : "true"} />
                        <button type="submit" className="rounded-full border border-brand-gold/30 px-3 py-1 text-xs text-brand-gold hover:bg-brand-gold/10">
                          {row.is_published ? "إلغاء النشر" : "نشر"}
                        </button>
                      </form>
                      ) : (
                        <span className="text-xs text-brand-cream/40">يحتاج صلاحية النشر</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="mt-6 text-xs text-brand-cream/40">
        العودة إلى <Link className="text-brand-gold" href="/admin">لوحة التحكم</Link>
      </p>
    </main>
  );
}
