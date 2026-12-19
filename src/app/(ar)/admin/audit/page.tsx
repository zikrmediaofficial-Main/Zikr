export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { supabaseServerAdminCount, supabaseServerAdminRequest } from "@/lib/supabase/server";
import type { AdminAuditRow } from "@/features/admin/services/platform";
import { AdminAuditView } from "@/features/admin/components/admin-audit-view";

export const metadata: Metadata = { title: "سجل الإدارة | الأدمن" };

const PAGE_SIZE = 300;

const SEARCH_COLUMNS = ["action", "permission", "resource_type", "resource_id", "request_id"] as const;

function sanitizeSearch(value: string): string {
  // PostgREST يقرأ الفاصلة والقوسين والنجمة كصياغة، فتُزال من نص البحث.
  return value.replace(/[,()*"\\]/g, " ").trim();
}

function buildOrFilter(term: string): string | null {
  const clean = sanitizeSearch(term);
  if (!clean) return null;
  const clause = SEARCH_COLUMNS.map((column) => `${column}.ilike.*${clean}*`).join(",");
  // بلا ترميز هنا: URLSearchParams يرمّز مرة واحدة، والترميز المزدوج يجعل
  // PostgREST يقرأ %28 نصًا لا قوسًا.
  return `or=(${clause})`;
}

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
  const query = String(params.q ?? "").trim();
  const outcomeFilter =
    params.outcome === "success" || params.outcome === "denied" || params.outcome === "failed"
      ? params.outcome
      : "";
  const before = typeof params.before === "string" && params.before.trim() ? params.before.trim() : "";
  const filtered = Boolean(query || outcomeFilter);

  const orFilter = buildOrFilter(query);
  const filters: string[] = [];
  if (orFilter) filters.push(orFilter);
  if (outcomeFilter) filters.push(`outcome=eq.${outcomeFilter}`);
  const filterQuery = filters.length ? `&${filters.join("&")}` : "";

  let rows: AdminAuditRow[] = [];
  let loadFailed = false;
  try {
    const select =
      "/rest/v1/admin_audit_events?select=id,action,permission,resource_type,resource_id,outcome,request_id,metadata,created_at,actor_user_id" +
      filterQuery +
      (before ? `&created_at=lt.${encodeURIComponent(before)}` : "") +
      `&order=created_at.desc&limit=${PAGE_SIZE}`;
    rows = await supabaseServerAdminRequest<AdminAuditRow[]>(select, { method: "GET" });
  } catch {
    loadFailed = true;
  }

  // العدّ: السجل كله حين لا تصفية، والمطابق حين تكون هناك تصفية. كل رقم يقول ما يعدّه.
  let total: number | null = null;
  try {
    total = await supabaseServerAdminCount("admin_audit_events");
  } catch {
    total = null;
  }

  let matched: number | null = null;
  if (filtered && !loadFailed) {
    try {
      matched = await supabaseServerAdminCount(
        "admin_audit_events",
        outcomeFilter ? { column: "outcome", value: outcomeFilter } : undefined,
        orFilter ?? undefined,
      );
    } catch {
      matched = null;
    }
  }

  const oldest = rows[rows.length - 1]?.created_at ?? null;
  const olderHref =
    !loadFailed && rows.length === PAGE_SIZE && oldest
      ? buildHref({ q: query || undefined, outcome: outcomeFilter || undefined, before: oldest })
      : null;
  const newerHref = before ? buildHref({ q: query || undefined, outcome: outcomeFilter || undefined }) : null;

  return (
    <AdminAuditView
      rows={rows}
      total={total}
      matched={matched}
      loadFailed={loadFailed}
      query={query}
      outcomeFilter={outcomeFilter}
      olderHref={olderHref}
      newerHref={newerHref}
      pageSize={PAGE_SIZE}
    />
  );
}
