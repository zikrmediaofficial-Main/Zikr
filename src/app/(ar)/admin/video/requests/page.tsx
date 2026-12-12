import { Container } from "@/components/ui/container";
import AdminVideoRequestsClient from "@/features/admin/video-requests/components/admin-video-requests-client";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";

export const dynamic = "force-dynamic";

const QUEUE_FILTERS = ["all", "review", "pending", "processing", "completed", "retry_wait", "failed", "cancelled"] as const;
type QueueFilterParam = (typeof QUEUE_FILTERS)[number];

function parseFilter(value: string | string[] | undefined): QueueFilterParam {
  const raw = Array.isArray(value) ? value[0] : value;
  return QUEUE_FILTERS.includes((raw ?? "") as QueueFilterParam) ? (raw as QueueFilterParam) : "all";
}

export default async function AdminVideoRequestsPage({
  searchParams,
}: {
  searchParams?: Promise<{ filter?: string | string[] }>;
}) {
  const admin = await requireAdminPermission("video.manage");
  const canManageKids = hasAdminPermission(admin.role, "kids.manage");
  const params = (await searchParams) ?? {};
  return (
    <Container className="py-8">
      <AdminVideoRequestsClient
        canManageKids={canManageKids}
        canDelete={hasAdminPermission(admin.role, "video.delete")}
        initialFilter={parseFilter(params.filter)}
      />
    </Container>
  );
}
