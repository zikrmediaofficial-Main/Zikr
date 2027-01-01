import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { AdminPlatformCommandCenter } from "@/features/admin/components/admin-platform-command-center";
import { VideoWorkerHealthBanner } from "@/features/admin/components/video-worker-health-banner";
import { AdminLiveQueueDashboard } from "@/features/admin/components/admin-live-queue-dashboard";
import { LocaleLink as Link } from "@/components/layout/locale-link";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "لوحة التحكم | الأدمن" };

export default async function AdminDashboardPage() {
  await requireAdminPermission("dashboard.view");

  return (
    <Container className="py-8">
      <VideoWorkerHealthBanner />
      <AdminPlatformCommandCenter />
      {/* مركز القيادة سطح بناء لا عمل يومي، فبابه هنا مع حالة النظام لا في شريط العمل.
          اختبار التغطية يقرأ هذا الرابط ليقبل غيابه عن الشريط. */}
      <nav aria-label="أدوات التشغيل" className="mt-8">
        <Link
          href="/admin/omnis"
          className="inline-flex items-center gap-2 rounded-xl border border-brand-gold/20 bg-black/15 px-4 py-2 text-sm text-brand-gold hover:bg-brand-gold/10 on-dark"
        >
          مركز القيادة OMNIS — حالة الوحدات وسجل التنفيذ
        </Link>
      </nav>
      <div className="mt-8">
        <AdminLiveQueueDashboard />
      </div>
    </Container>
  );
}
