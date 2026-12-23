/**
 * Every approved film must have a way to be published.
 *
 * Reads the three records that decide it - the approval on the request, the catalog row, the site-publication
 * queue row - and prints the findings worst first. Exits non-zero when there is one, so a scheduled run of this
 * script is the alarm: on 2026-12-20 a fully approved film sat unpublished for three days and every screen said
 * it was approved, because the human approval path wrote a queue row and the automated path did not.
 *
 * It publishes nothing and repairs nothing. A finding is for a person to decide about, and the decision differs
 * by shape: an unpublished catalog row needs a queue row, an approved request with no catalog row needs the row
 * the generator never wrote, and a queue row that says published over an unpublished catalog row needs whoever
 * unpublished it to say so.
 *
 * Usage: tsx scripts/jobs/approved-but-unpublished.ts
 */
import { supabaseServerAdminRequest } from "@/lib/supabase/admin-rest";
import {
  auditApprovedPublication,
  formatApprovalPublicationAudit,
} from "@/features/videos/services/approval-publication-audit";

type RequestRow = { id: string; status: string | null; category: string | null };
type CatalogRow = { id: string; published: boolean | null; videoGenerationRequestId?: string | null };
type QueueRow = { id: string; content_id: string; status: string | null; published_at: string | null };

async function main() {
  // Only approved requests are selected, on the server: the audit ignores everything else and there is no reason
  // to move a thousand generation payloads to find out which of them are approved.
  const requests = await supabaseServerAdminRequest<RequestRow[]>(
    "/rest/v1/video_generation_requests?content->>approvalStatus=eq.approved&select=id,status,category&limit=2000",
  );
  const catalog = await supabaseServerAdminRequest<CatalogRow[]>(
    "/rest/v1/videos?select=id,published,metadata->>videoGenerationRequestId&limit=5000",
  );
  const queue = await supabaseServerAdminRequest<QueueRow[]>(
    "/rest/v1/content_publish_queue?content_table=eq.videos&select=id,content_id,status,published_at&limit=5000",
  );

  const audit = auditApprovedPublication({
    requests: (requests ?? []).map((row) => ({
      id: row.id,
      status: row.status,
      category: row.category,
      approvalStatus: "approved",
    })),
    catalog: (catalog ?? []).map((row) => ({
      id: row.id,
      published: row.published,
      requestId: row.videoGenerationRequestId ?? null,
    })),
    queue: (queue ?? []).map((row) => ({
      id: row.id,
      contentId: row.content_id,
      status: row.status,
      publishedAt: row.published_at,
    })),
  });

  console.log("[approved-but-unpublished] " + formatApprovalPublicationAudit(audit));
  if (audit.findings.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("[approved-but-unpublished] the audit could not run:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
