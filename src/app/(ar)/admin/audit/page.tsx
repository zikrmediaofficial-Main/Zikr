export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { supabaseServerAdminCount, supabaseServerAdminRequest } from "@/lib/supabase/server";
import type { AdminAuditRow } from "@/features/admin/services/platform";
import { AdminAuditView } from "@/features/admin/components/admin-audit-view";

export const metadata: Metadata = { title: "سجل الإدارة | الأدمن" };

const PAGE_SIZE = 300;

function buildHref(params: { q?: string; outcome?: string; before?: string | null }): string {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.outcome) search.set("outcome", params.outcome);
  if (params.before) search.set("before", params.before);
  const query = search.toString();
  return query ? `/admin/audit?${query}` : "/admin/audit";
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; outcome?: string; before?: string }>;
}) {
  await requireAdminPermission("audit.read");
  const params = await searchParams;
  const query = String(params.q ?? "").trim().toLocaleLowerCase();
  const outcomeFilter =
    params.outcome === "success" || params.outcome === "denied" || params.outcome === "failed"
      ? params.outcome
      : "";
  const before = typeof params.before === "string" && params.before.trim() ? params.before.trim() : "";

  let rows: AdminAuditRow[] = [];
  let loadFailed = false;
  try {
    const select =
      "/rest/v1/admin_audit_events?select=id,action,permission,resource_type,resource_id,outcome,request_id,metadata,created_at,actor_user_id" +
      (before ? `&created_at=lt.${encodeURIComponent(before)}` : "") +
      `&order=created_at.desc&limit=${PAGE_SIZE}`;
    rows = await supabaseServerAdminRequest<AdminAuditRow[]>(select, { method: "GET" });
  } catch {
    loadFailed = true;
  }

  // العدّ من الجدول لا من الصفحة. الصفحة كانت تقول «300 من 300» على جدول فيه 484،
  // وهو أسوأ موضع ممكن لرقم كاذب: صفحة السجل نفسه. الاستعلام رأس واحد على فهرس
  // created_at، وقراءته اليوم أسرع من رسم الجدول.
  let total: number | null = null;
  try {
    total = await supabaseServerAdminCount("admin_audit_events");
  } catch {
    total = null;
  }

  const shownRows = rows.filter((row) => {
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

  const oldest = rows[rows.length - 1]?.created_at ?? null;
  const olderHref = !loadFailed && rows.length === PAGE_SIZE && oldest
    ? buildHref({ q: params.q, outcome: outcomeFilter || undefined, before: oldest })
    : null;
  const newerHref = before ? buildHref({ q: params.q, outcome: outcomeFilter || undefined }) : null;

  return (
    <AdminAuditView
      rows={shownRows}
      total={total}
      loadFailed={loadFailed}
      query={params.q ?? ""}
      outcomeFilter={outcomeFilter}
      olderHref={olderHref}
      newerHref={newerHref}
      pageSize={PAGE_SIZE}
    />
  );
}
