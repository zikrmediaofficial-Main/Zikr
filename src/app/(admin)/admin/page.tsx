import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { AdminPlatformCommandCenter } from "@/features/admin/components/admin-platform-command-center";
import { VideoWorkerHealthBanner } from "@/features/admin/components/video-worker-health-banner";
import { AdminLiveQueueDashboard } from "@/features/admin/components/admin-live-queue-dashboard";
import { AdminTodayPanel } from "@/features/admin/components/admin-today-panel";

export const dynamic = "force-dynamic";

/**
 * The panel opens with the answer, not with the inventory.
 *
 * لوحة اليوم is one read of the tables the control centre already reads, and it answers the
 * question the panel is opened for: did it publish, if not why, and what is waiting for a
 * decision. The command centre that used to be the first screen is kept below the queue as
 * the reference block: it is the inventory of the platform, which is a thing to consult, not
 * a thing to open with.
 */
export default async function AdminDashboardPage() {
  await requireAdminPermission("dashboard.view");

  return (
    <Container className="space-y-8 py-8">
      <AdminTodayPanel />
      <VideoWorkerHealthBanner />
      <AdminLiveQueueDashboard />
      <AdminPlatformCommandCenter />
    </Container>
  );
}
