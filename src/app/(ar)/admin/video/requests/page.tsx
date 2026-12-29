import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import AdminVideoRequestsClient from "@/features/admin/video-requests/components/admin-video-requests-client";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import { videoAreaAccess } from "@/features/admin/video-control/video-area-access";
import { ReadOnlyNote } from "@/features/admin/video-control/read-only-note";

export const dynamic = "force-dynamic";

const QUEUE_FILTERS = ["all", "review", "pending", "processing", "completed", "retry_wait", "failed", "cancelled"] as const;
type QueueFilterParam = (typeof QUEUE_FILTERS)[number];

function parseFilter(value: string | string[] | undefined): QueueFilterParam {
  const raw = Array.isArray(value) ? value[0] : value;
  return QUEUE_FILTERS.includes((raw ?? "") as QueueFilterParam) ? (raw as QueueFilterParam) : "all";
}

export const metadata: Metadata = { title: "طلبات الفيديو والطابور | الأدمن" };

export default async function AdminVideoRequestsPage({
  searchParams,
}: {
  searchParams?: Promise<{ filter?: string | string[] }>;
}) {
  const admin = await requireAdminPermission("video.read");
  const access = videoAreaAccess(admin.role);
  const canManageKids = hasAdminPermission(admin.role, "kids.manage");
  const params = (await searchParams) ?? {};
  return (
    <Container className="py-8">
      {!access.canManage ? <ReadOnlyNote /> : null}
      <AdminVideoRequestsClient
        canManageKids={canManageKids}
        canManage={access.canManage}
        canDelete={access.canDelete}
        initialFilter={parseFilter(params.filter)}
      />
    </Container>
  );
}
