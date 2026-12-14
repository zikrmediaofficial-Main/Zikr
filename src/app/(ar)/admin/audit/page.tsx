export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { formatAdminDate, formatAdminDateTime } from "@/features/admin/lib/format-date";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";
import type { AdminAuditRow } from "@/features/admin/services/platform";
import { AdminTable } from "@/features/admin/components/ui/admin-table";

export const metadata: Metadata = { title: "سجل الإدارة | الأدمن" };

function outcomeClass(outcome: AdminAuditRow["outcome"]) {
  if (outcome === "success") return "text-emerald-300";
  if (outcome === "denied") return "text-amber-300";
  return "text-red-300";
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; outcome?: string }>;
}) {
  await requireAdminPermission("audit.read");
  const params = await searchParams;
  const query = String(params.q ?? "").trim().toLocaleLowerCase();
  const outcomeFilter =
    params.outcome === "success" || params.outcome === "denied" || params.outcome === "failed"
      ? params.outcome
      : "";

  let rows: AdminAuditRow[] = [];
  let loadFailed = false;
  try {
    rows = await supabaseServerAdminRequest<AdminAuditRow[]>(
      "/rest/v1/admin_audit_events?select=id,action,permission,resource_type,resource_id,outcome,request_id,metadata,created_at,actor_user_id&order=created_at.desc&limit=300",
      { method: "GET" },
    );
  } catch {
    loadFailed = true;
  }

  const filteredRows = rows.filter((row) => {
    if (outcomeFilter && row.outcome !== outcomeFilter) return false;
    if (!query) return true;
    return [
      row.action,
      row.permission,
      row.resource_type,
      row.resource_id,
      row.request_id,
      row.actor_user_id,
    ].some((value) => String(value ?? "").toLocaleLowerCase().includes(query));
  });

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
          defaultValue={params.q ?? ""}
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

      <p className="text-xs text-ink-faint">
        {loadFailed ? "تعذر تحميل سجل التدقيق." : `المعروض: ${filteredRows.length} من ${rows.length}`}
      </p>

      <AdminTable
        caption="سجل الإدارة المركزي"
        rows={filteredRows}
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
            // A date is one token: wrapped at 390 it reads 1/12 20/2 ,26 9:12: م 00. It keeps its
            // own width and takes its share of the sideways scroll instead.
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
            // Two values with a separator between them, so it wraps at that separator rather than
            // holding the table open on one line.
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
