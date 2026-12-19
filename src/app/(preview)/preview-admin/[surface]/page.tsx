import { notFound } from "next/navigation";
import { AdminPreviewShell } from "@/features/admin/components/admin-preview-shell";
import { AdminAuditView } from "@/features/admin/components/admin-audit-view";
import { AdminNotesView } from "@/features/admin/components/admin-notes-view";
import {
  AUDIT_FIXTURE_TOTAL,
  NOTE_FIXTURE_ROWS,
  auditFixtureRows,
} from "@/features/admin/preview/fixtures";

export const dynamic = "force-dynamic";

/**
 * سطح المعاينة الذي تُرسم منه الفريمات: خارج (ar) حتى لا يرث SiteShell، فلا شريط
 * موقع عام ولا شريط تثبيت داخل فريم إداري. يُرجع 404 في الإنتاج إلا إذا فُتح
 * صراحةً بمتغيّر ADMIN_PREVIEW=1.
 *
 * العناوين: /preview-admin/audit و/preview-admin/notes، مع ?view=filtered
 * لصفحة السجل المصفّاة.
 */
export default async function PreviewAdminSurface({
  params,
  searchParams,
}: {
  params: Promise<{ surface: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  if (process.env.NODE_ENV === "production" && process.env.ADMIN_PREVIEW !== "1") notFound();

  const { surface } = await params;
  const { view } = await searchParams;

  if (surface === "audit") {
    const filtered = view === "filtered";
    const rows = filtered ? auditFixtureRows(97) : auditFixtureRows(300);
    return (
      <AdminPreviewShell>
        <AdminAuditView
          rows={rows}
          total={AUDIT_FIXTURE_TOTAL}
          matched={filtered ? 97 : null}
          loadFailed={false}
          query={filtered ? "content" : ""}
          outcomeFilter=""
          olderHref={filtered ? null : "/preview-admin/audit?before=2026-12-12T04%3A53%3A00%2B02%3A00"}
          newerHref={null}
          pageSize={300}
        />
      </AdminPreviewShell>
    );
  }

  if (surface === "notes") {
    return (
      <AdminPreviewShell>
        <AdminNotesView
          rows={NOTE_FIXTURE_ROWS}
          allRows={NOTE_FIXTURE_ROWS}
          totalOpen={NOTE_FIXTURE_ROWS.length}
          readable
          filter={null}
        />
      </AdminPreviewShell>
    );
  }

  notFound();
}
