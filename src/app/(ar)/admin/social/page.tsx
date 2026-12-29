import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import AdminSocialClient from "./social-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "مركز النشر الاجتماعي | الأدمن" };

export default async function AdminSocialPage() {
  const admin = await requireAdminPermission("social.read");
  const canPublish = hasAdminPermission(admin.role, "social.publish");
  const canReviewVideos = hasAdminPermission(admin.role, "video.manage");
  return (
    <Container className="py-8">
      <AdminSocialClient canPublish={canPublish} canReviewVideos={canReviewVideos} />
    </Container>
  );
}
