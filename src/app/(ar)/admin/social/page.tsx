import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import AdminSocialClient from "./social-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "مركز النشر الاجتماعي | الأدمن" };

export default async function AdminSocialPage({
  searchParams,
}: {
  searchParams?: Promise<{ view?: string }>;
}) {
  const admin = await requireAdminPermission("social.read");
  // التبويب يأتي من العنوان، والافتراضي هو ما كانت الصفحة تعرضه قبل أن يصبح
  // للتبويب عنوان: لا يتغير ما يعرضه رابط قديم.
  const params = (searchParams ? await searchParams : {}) ?? {};
  const view = params.view === "analytics" || params.view === "linking" || params.view === "publishing" ? params.view : "publishing";
  const canPublish = hasAdminPermission(admin.role, "social.publish");
  const canReviewVideos = hasAdminPermission(admin.role, "video.manage");
  return (
    <Container className="py-8">
      <AdminSocialClient canPublish={canPublish} canReviewVideos={canReviewVideos} view={view} />
    </Container>
  );
}
