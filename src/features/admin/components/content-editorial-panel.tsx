// لوحة السير التحريري: كانت صفحة مستقلة على /admin/editorial، وهي الآن تبويب داخل /admin/content.
// نفس الجدول ونفس الإجراءات (editorial-actions) ونفس الصلاحية knowledge.manage.

import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { readAdminRows } from "@/features/admin/services/safe-read";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import { changeEditorialReviewStatusAction, publishApprovedContentAction, unpublishContentAction } from "@/app/(ar)/admin/editorial-actions";
import { canTransitionReview } from "@/features/editorial/review-transitions";


type Row = {
  id: string;
  title_ar: string;
  title_en: string | null;
  review_status: string;
  published: boolean;
  source_id: string | null;
  updated_at: string;
  author_name: string | null;
  reviewer_name: string | null;
};

const STATUS = ["draft", "editorial_review", "scholarly_review", "approved", "rejected"] as const;
const label: Record<string, string> = {
  draft: "مسودة",
  editorial_review: "مراجعة تحريرية",
  scholarly_review: "مراجعة شرعية",
  approved: "معتمد",
  rejected: "مرفوض",
};

export async function ContentEditorialPanel({
  searchParams,
}: {
  searchParams?: Promise<{ error?: string }>;
}) {
  const adminProfile = await requireAdminPermission("knowledge.read");
  // من يملك القراءة يرى السجل، ومن يملك knowledge.manage يرى أزراره. الإجراءات
  // نفسها تحرس نفسها على الخادم، فلا يتحول إخفاء زر إلى صلاحية.
  const canManage = hasAdminPermission(adminProfile.role, "knowledge.manage");
  const params = searchParams ? await searchParams : {};
  const editorialRead = await readAdminRows<Row>(
    "/rest/v1/content_library?select=id,title_ar,title_en,review_status,published,source_id,updated_at,author_name,reviewer_name&order=updated_at.desc&limit=200",
  );
  const rows = editorialRead.ok ? editorialRead.rows : [];
  const loaded = editorialRead.ok;
  const pending = rows.filter((row) => row.review_status !== "approved" && !row.published).length;
  const approved = rows.filter((row) => row.review_status === "approved" && !row.published).length;
  const published = rows.filter((row) => row.published).length;

  const columns: readonly AdminColumn<Row>[] = [
    {
      key: "title",
      header: "العنوان",
      className: "min-w-[11rem]",
      render: (row) => (
        <>
          <div className="font-medium text-brand-cream/80">{row.title_ar}</div>
          {row.title_en && <div className="mt-1 text-xs text-ink-faint">{row.title_en}</div>}
        </>
      ),
    },
    {
      key: "status",
      header: "الحالة",
      break: "keep",
      render: (row) => (
        <span className="rounded-full border border-brand-gold/15 px-2 py-1 text-xs text-brand-cream/60">
          {label[row.review_status] ?? row.review_status}
        </span>
      ),
    },
    { key: "author", header: "الكاتب", className: "min-w-[7rem] text-brand-cream/45", render: (row) => row.author_name ?? "—" },
    { key: "reviewer", header: "المراجع", className: "min-w-[7rem] text-brand-cream/45", render: (row) => row.reviewer_name ?? "—" },
    {
      key: "source",
      header: "المصدر",
      break: "keep",
      className: "min-w-[8rem] text-xs",
      render: (row) =>
        row.source_id ? <span className="text-emerald-300">مرتبط</span> : <span className="text-amber-300">مطلوب قبل النشر</span>,
    },
    {
      key: "updated",
      header: "آخر تعديل",
      className: "min-w-[9rem] whitespace-nowrap text-xs text-brand-cream/40",
      render: (row) => formatAdminDateTime(row.updated_at, { locale: "ar-EG-u-nu-latn" }),
    },
    {
      key: "actions",
      header: "الإجراء",
      // Several actions per row: the column takes a width and every label stays on one line, or
      // the wrapped labels set the height of the whole row.
      className: "min-w-[9rem]",
      render: (row) => (
        <div className="flex flex-wrap items-center gap-2">
          {!canManage ? <span className="text-xs text-ink-faint">للعرض فقط</span> : null}
          {canManage && STATUS.filter((next) => canTransitionReview(row.review_status, next)).map((next) => (
            <form key={next} action={changeEditorialReviewStatusAction}>
              <input type="hidden" name="id" value={row.id} />
              <input type="hidden" name="updatedAt" value={row.updated_at} />
              <input type="hidden" name="status" value={next} />
              <button type="submit" className="whitespace-nowrap rounded-lg border border-brand-gold/10 px-2.5 py-1.5 text-xs text-brand-gold/80 hover:bg-brand-gold/10">
                {label[next]}
              </button>
            </form>
          ))}
          {canManage && row.published && (
            <form action={unpublishContentAction}>
              <input type="hidden" name="id" value={row.id} />
              <input type="hidden" name="updatedAt" value={row.updated_at} />
              <button type="submit" className="whitespace-nowrap rounded-lg border border-amber-400/20 bg-amber-500/5 px-2.5 py-1.5 text-xs text-brand-cream/60">
                إلغاء النشر
              </button>
            </form>
          )}
          {canManage && row.review_status === "approved" && !row.published && (
            <form action={publishApprovedContentAction}>
              <input type="hidden" name="id" value={row.id} />
              <input type="hidden" name="updatedAt" value={row.updated_at} />
              <button
                type="submit"
                disabled={!row.source_id}
                className="whitespace-nowrap rounded-lg border border-emerald-400/20 bg-emerald-500/5 px-2.5 py-1.5 text-xs text-brand-cream/60 disabled:cursor-not-allowed disabled:opacity-30"
              >
                {row.source_id ? "نشر" : "اربط المصدر أولًا"}
              </button>
            </form>
          )}
        </div>
      ),
    },
  ];

  return (
    <section className="space-y-6" dir="rtl">
      <header>
        <p className="text-xs tracking-[0.2em] text-ink-faint">EDITORIAL WORKFLOW</p>
        <h2 className="mt-2 text-2xl font-bold text-brand-gold">السير التحريري</h2>
        <p className="mt-2 text-sm leading-7 text-brand-cream/50">مسودة ← مراجعة تحريرية ← مراجعة شرعية ← اعتماد ← نشر. النشر لا يتم إلا بعد الاعتماد وربط مصدر.</p>
      </header>

      {!loaded && (
        <div role="alert" className="rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-brand-cream/60">
          تعذر قراءة محتوى المراجعة من قاعدة البيانات. الأرقام أدناه غير متاحة وليست أصفارًا.
        </div>
      )}

      {params.error && (
        <div role="alert" className="rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-brand-cream/60">
          {params.error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminCard>
          <p className="text-xs text-ink-faint">بانتظار المراجعة</p>
          <p className="mt-2 text-3xl font-bold text-amber-200">{loaded ? pending : "غير متاح"}</p>
        </AdminCard>
        <AdminCard>
          <p className="text-xs text-ink-faint">معتمد وبانتظار النشر</p>
          <p className="mt-2 text-3xl font-bold text-emerald-200">{loaded ? approved : "غير متاح"}</p>
        </AdminCard>
        <AdminCard>
          <p className="text-xs text-ink-faint">منشور</p>
          <p className="mt-2 text-3xl font-bold text-brand-cream">{loaded ? published : "غير متاح"}</p>
        </AdminCard>
      </div>

      <AdminCard padded={false}>
        <AdminTable
          rows={loaded ? rows : []}
          unavailable={!loaded}
          getRowKey={(row) => row.id}
          emptyTitle="لا توجد مواد في السير التحريري بعد."
          emptyDescription="تظهر هنا المواد التي تحتاج مراجعة أو اعتمادًا."
          columns={columns}
        />
      </AdminCard>
    </section>
  );
}
