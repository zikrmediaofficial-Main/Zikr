import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { Container } from "@/components/ui/container";
import type { AdminAuditRow } from "@/features/admin/services/platform";
import { AdminTable } from "@/features/admin/components/ui/admin-table";

/**
 * سجل الإدارة، مفصولًا عن القراءة حتى يُرسم الفريم من هذا المكوّن نفسه.
 *
 * العدّ هنا هو عدّ الجدول، لا عدّ الصفحة. الصفحة كانت تقول «المعروض: 300 من 300»
 * وهي تعني «هذه صفحة من 300»، فتقول لقارئ السجل إن السجل طوله 300 وهو 484.
 * والصفوف الأقدم من آخر صفحة لم يكن لها طريق يُقرأ منه أصلًا.
 */

function outcomeClass(outcome: AdminAuditRow["outcome"]) {
  if (outcome === "success") return "text-emerald-700";
  if (outcome === "denied") return "text-amber-700";
  return "text-red-700";
}

export function AdminAuditView({
  rows,
  total,
  loadFailed,
  query,
  outcomeFilter,
  olderHref,
  newerHref,
  pageSize,
}: {
  rows: readonly AdminAuditRow[];
  total: number | null;
  loadFailed: boolean;
  query: string;
  outcomeFilter: string;
  olderHref: string | null;
  newerHref: string | null;
  pageSize: number;
}) {
  const shown = rows.length;
  const filtered = Boolean(query.trim() || outcomeFilter);
  const olderShown = olderHref ? rows[rows.length - 1]?.created_at ?? null : null;

  return (
    <Container className="space-y-6 py-10" dir="rtl">
      <header>
        <p className="text-xs tracking-[0.18em] text-ink-faint">الأمن والتدقيق</p>
        <h1 className="mt-2 text-3xl font-bold text-brand-gold">سجل الإدارة المركزي</h1>
        <p className="mt-2 text-sm leading-7 text-ink-soft">
          سجل append-only للعمليات الإدارية مع البحث والتصفية ومعاينة metadata دون تعديل السجل الأصلي.
        </p>
      </header>

      <form method="get" className="grid gap-3 md:grid-cols-[1fr_auto_auto]">
        <input
          name="q"
          defaultValue={query}
          placeholder="ابحث بالإجراء أو المورد أو الطلب…"
          className="rounded-xl border border-brand-gold/15 bg-white px-4 py-3 text-sm text-ink outline-none focus:border-brand-gold/40"
        />
        <select name="outcome" defaultValue={outcomeFilter} className="rounded-xl border border-brand-gold/15 bg-white px-4 py-3 text-sm text-ink">
          <option value="">كل النتائج</option>
          <option value="success">ناجح</option>
          <option value="denied">مرفوض</option>
          <option value="failed">فشل</option>
        </select>
        <button type="submit" className="rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-5 py-3 text-sm font-semibold text-brand-gold">
          تصفية
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-ink-faint">
        <span>
          {loadFailed
            ? "تعذر تحميل سجل التدقيق."
            : total === null
              ? `المعروض: ${shown} · تعذّر عدّ السجل كله`
              : `المعروض: ${shown} من ${total}`}
        </span>
        {!loadFailed && total !== null && olderHref ? (
          <span className="rounded-full border border-brand-gold/25 bg-brand-gold/10 px-3 py-1 text-brand-gold">
            {filtered
              ? `العدّ كل السجل (${total})، والتصفية تجري على ${pageSize} صفًا في هذه الصفحة`
              : `أقدم من هذه الصفحة: ${total - shown} صفًا`}
          </span>
        ) : null}
        {!loadFailed && total !== null && !olderHref && newerHref ? (
          <span className="rounded-full border border-brand-gold/25 bg-brand-gold/10 px-3 py-1 text-brand-gold">
            هذه أقدم صفحة في السجل
          </span>
        ) : null}
        {newerHref ? (
          <a href={newerHref} className="rounded-full border border-brand-gold/25 px-3 py-1 text-brand-gold">
            الأحدث أولًا
          </a>
        ) : null}
        {olderHref ? (
          <a href={olderHref} className="rounded-full border border-brand-gold/25 px-3 py-1 text-brand-gold">
            الأقدم {olderShown ? `من ${formatAdminDateTime(olderShown)}` : ""}
          </a>
        ) : null}
      </div>

      <AdminTable
        caption="سجل الإدارة المركزي"
        rows={rows}
        getRowKey={(row) => row.id}
        unavailable={loadFailed}
        emptyTitle={loadFailed ? "تعذر قراءة سجل التدقيق" : "لا توجد أحداث مطابقة."}
        emptyDescription={
          loadFailed
            ? "لم تُقرأ قاعدة البيانات، وهذا لا يعني أن السجل فارغ. أعد تحميل الصفحة قبل أن تعتمد على غياب حدث."
            : undefined
        }
        columns={[
          {
            key: "created_at",
            header: "التاريخ",
            className: "min-w-[9rem] whitespace-nowrap",
            render: (row) => <span className="text-xs text-ink-soft">{formatAdminDateTime(row.created_at)}</span>,
          },
          {
            key: "action",
            header: "الإجراء",
            break: "keep",
            render: (row) => <span className="font-medium text-ink">{row.action}</span>,
          },
          {
            key: "permission",
            header: "الصلاحية",
            break: "keep",
            render: (row) => <span className="text-ink-soft">{row.permission ?? "—"}</span>,
          },
          {
            key: "resource",
            header: "المورد",
            className: "min-w-[10rem]",
            render: (row) => (
              <span className="text-ink-soft">
                {row.resource_type ?? "—"}
                {row.resource_id ? ` / ${row.resource_id}` : ""}
              </span>
            ),
          },
          { key: "outcome", header: "النتيجة", className: "min-w-[5rem]", render: (row) => <span className={`font-semibold ${outcomeClass(row.outcome)}`}>{row.outcome}</span> },
          {
            key: "request_id",
            header: "معرّف الطلب",
            break: "keep",
            render: (row) => <span className="font-mono text-[11px] text-ink-faint">{row.request_id ?? "—"}</span>,
          },
          {
            key: "metadata",
            header: "البيانات",
            render: (row) => (
              <details>
                <summary className="cursor-pointer text-[11px] text-ink-faint">عرض</summary>
                <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-5 text-ink-soft">
                  {JSON.stringify(row.metadata ?? {}, null, 2)}
                </pre>
              </details>
            ),
          },
        ]}
      />
    </Container>
  );
}
