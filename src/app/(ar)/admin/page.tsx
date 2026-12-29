import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { AdminPlatformCommandCenter } from "@/features/admin/components/admin-platform-command-center";
import { VideoWorkerHealthBanner } from "@/features/admin/components/video-worker-health-banner";
import { AdminLiveQueueDashboard } from "@/features/admin/components/admin-live-queue-dashboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "لوحة التحكم | الأدمن" };

export default async function AdminDashboardPage() {
  await requireAdminPermission("dashboard.view");

  return (
    <Container className="py-8">
      <VideoWorkerHealthBanner />
      <AdminPlatformCommandCenter />
      <div className="mt-8">
        <AdminLiveQueueDashboard />
      </div>
    </Container>
  );
}
