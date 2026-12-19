import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { Container } from "@/components/ui/container";
import type { AdminAuditRow } from "@/features/admin/services/platform";
import { AdminTable } from "@/features/admin/components/ui/admin-table";

/**
 * سجل الإدارة، مفصولًا عن القراءة حتى يُرسم الفريم من هذا المكوّن نفسه.
 *
 * العدّ عدّ الجدول لا عدّ الصفحة: الصفحة كانت تقول «المعروض: 300 من 300» على جدول
 * فيه 484، وهو أسوأ موضع ممكن لرقم كاذب. وحين تكون هناك تصفية، العدّ يصف النتائج
 * المطابقة لا السجل كله، ويقول ذلك بلفظه.
 *
 * على الهاتف لا جدول: سبعة أعمدة لا تعمل على 390px، وكان الجدول يُمرَّر أفقيًا
 * فيخرج نصف الصفحة عن الشاشة. البطاقات بنفس الترتيب، ونفس المعلومات، ونفس
 * الإجراءات، كما في صفحة الملاحظات.
 */

function outcomeClass(outcome: AdminAuditRow["outcome"]) {
  if (outcome === "success") return "text-emerald-700";
  if (outcome === "denied") return "text-amber-700";
  return "text-red-700";
}

function MetadataDetails({ row }: { row: AdminAuditRow }) {
  return (
    <details>
      <summary className="cursor-pointer text-[11px] text-ink-faint">البيانات</summary>
      <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono text-[10px] leading-5 text-ink-soft">
        {JSON.stringify(row.metadata ?? {}, null, 2)}
      </pre>
    </details>
  );
}

export function AdminAuditView({
  rows,
  total,
  matched,
  loadFailed,
  query,
  outcomeFilter,
  olderHref,
  newerHref,
  pageSize,
}: {
  rows: readonly AdminAuditRow[];
  total: number | null;
  matched: number | null;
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
  const headCount = filtered
    ? matched === null
      ? `المعروض: ${shown} · تعذّر عدّ المطابق`
      : `المعروض: ${shown} من ${matched} مطابق`
    : total === null
      ? `المعروض: ${shown} · تعذّر عدّ السجل كله`
      : `المعروض: ${shown} من ${total}`;

  return (
    <Container className="w-full max-w-full space-y-5 overflow-x-hidden py-8 sm:space-y-6 sm:py-10" dir="rtl">
      <header>
        <p className="text-xs tracking-[0.18em] text-ink-faint">الأمن والتدقيق</p>
        <h1 className="mt-2 break-words text-2xl font-bold leading-tight text-brand-gold sm:text-3xl">
          سجل الإدارة المركزي
        </h1>
        <p className="mt-2 max-w-3xl break-words text-xs leading-6 text-ink-soft sm:text-sm sm:leading-7">
          سجل append-only للعمليات الإدارية مع البحث والتصفية ومعاينة metadata دون تعديل السجل الأصلي.
        </p>
      </header>

      <form method="get" className="grid gap-2 sm:gap-3 md:grid-cols-[1fr_auto_auto]">
        <input
          name="q"
          defaultValue={query}
          placeholder="ابحث بالإجراء أو المورد أو الطلب…"
          className="w-full rounded-xl border border-brand-gold/15 bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-brand-gold/40 sm:px-4 sm:py-3"
        />
        <select
          name="outcome"
          defaultValue={outcomeFilter}
          className="w-full rounded-xl border border-brand-gold/15 bg-white px-3 py-2.5 text-sm text-ink sm:px-4 sm:py-3"
        >
          <option value="">كل النتائج</option>
          <option value="success">ناجح</option>
          <option value="denied">مرفوض</option>
          <option value="failed">فشل</option>
        </select>
        <button
          type="submit"
          className="w-full rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-5 py-2.5 text-sm font-semibold text-brand-gold sm:py-3"
        >
          تصفية
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[11px] text-ink-faint sm:gap-x-4 sm:text-xs">
        <span className="min-w-0 break-words">
          {loadFailed ? "تعذر تحميل سجل التدقيق." : headCount}
        </span>
        {!loadFailed && filtered && total !== null ? (
          <span className="max-w-full rounded-full border border-brand-gold/25 px-3 py-1 leading-relaxed text-ink-faint">
            السجل كله {total} صفًا
          </span>
        ) : null}
        {!loadFailed && !filtered && total !== null && olderHref ? (
          <span className="max-w-full rounded-full border border-brand-gold/25 bg-brand-gold/10 px-3 py-1 leading-relaxed text-brand-gold">
            أقدم من هذه الصفحة: {total - shown} صفًا
          </span>
        ) : null}
        {!loadFailed && !olderHref && newerHref ? (
          <span className="max-w-full rounded-full border border-brand-gold/25 bg-brand-gold/10 px-3 py-1 leading-relaxed text-brand-gold">
            هذه أقدم صفحة في السجل
          </span>
        ) : null}
        {newerHref ? (
          <a href={newerHref} className="max-w-full rounded-full border border-brand-gold/25 px-3 py-1 leading-relaxed text-brand-gold">
            الأحدث أولًا
          </a>
        ) : null}
        {olderHref ? (
          <a href={olderHref} className="max-w-full rounded-full border border-brand-gold/25 px-3 py-1 leading-relaxed text-brand-gold">
            الأقدم{olderShown ? ` من ${formatAdminDateTime(olderShown)}` : ""}
          </a>
        ) : null}
      </div>

      {/* الهاتف: بطاقات. لا شيء خارج الشاشة، والإجراء في متناول الإبهام. */}
      <ul className="space-y-2 sm:hidden">
        {rows.map((row) => (
          <li key={row.id} className="rounded-2xl border border-brand-gold/20 bg-paper-raised p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-ink-faint">{formatAdminDateTime(row.created_at)}</span>
              <span className={`text-[11px] font-semibold ${outcomeClass(row.outcome)}`}>{row.outcome}</span>
            </div>
            <p className="mt-1 break-words text-sm font-medium text-ink">{row.action}</p>
            <dl className="mt-2 space-y-1 text-[11px] text-ink-soft">
              <div className="flex gap-1">
                <dt className="shrink-0 text-ink-faint">الصلاحية:</dt>
                <dd className="break-all">{row.permission ?? "—"}</dd>
              </div>
              <div className="flex gap-1">
                <dt className="shrink-0 text-ink-faint">المورد:</dt>
                <dd className="break-all">
                  {row.resource_type ?? "—"}
                  {row.resource_id ? ` / ${row.resource_id}` : ""}
                </dd>
              </div>
              <div className="flex gap-1">
                <dt className="shrink-0 text-ink-faint">الطلب:</dt>
                <dd className="break-all font-mono text-[10px]">{row.request_id ?? "—"}</dd>
              </div>
            </dl>
            <div className="mt-2">
              <MetadataDetails row={row} />
            </div>
          </li>
        ))}
        {loadFailed ? (
          <li className="rounded-2xl border border-brand-gold/20 bg-paper-raised p-4 text-sm text-ink-soft">
            لم تُقرأ قاعدة البيانات، وهذا لا يعني أن السجل فارغ. أعد تحميل الصفحة قبل أن تعتمد على غياب حدث.
          </li>
        ) : null}
        {!loadFailed && rows.length === 0 ? (
          <li className="rounded-2xl border border-brand-gold/20 bg-paper-raised p-4 text-sm text-ink-soft">
            لا توجد أحداث مطابقة.
          </li>
        ) : null}
      </ul>

      <div className="hidden sm:block">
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
            {
              key: "outcome",
              header: "النتيجة",
              className: "min-w-[5rem]",
              render: (row) => <span className={`font-semibold ${outcomeClass(row.outcome)}`}>{row.outcome}</span>,
            },
            {
              key: "request_id",
              header: "معرّف الطلب",
              break: "keep",
              render: (row) => <span className="font-mono text-[11px] text-ink-faint">{row.request_id ?? "—"}</span>,
            },
            { key: "metadata", header: "البيانات", render: (row) => <MetadataDetails row={row} /> },
          ]}
        />
      </div>
    </Container>
  );
}
