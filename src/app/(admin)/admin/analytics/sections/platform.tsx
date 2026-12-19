import { hasAdminPermission, type AdminRole } from "@/features/admin/services/permissions";
import { getAdminAnalytics, type AnalyticsRange } from "@/features/admin/services/analytics";
import { TrafficRevenuePanel } from "@/features/admin/components/traffic-revenue-panel";
import { AnalyticsDashboard } from "../analytics-dashboard";

/** تبويب «المنصة»: نشاط الفريق وزيارات اللوحة وأداء المحتوى. */
export async function PlatformAnalyticsSection({ role, rangeDays }: { role: AdminRole; rangeDays: AnalyticsRange }) {
  const canManageYouTubeConnection =
    hasAdminPermission(role, "social.manage") && hasAdminPermission(role, "social.publish");
  const data = await getAdminAnalytics(rangeDays);
  const visibleData = {
    ...data,
    topArticles: data.topArticles.filter((article) => article.views > 0),
  };

  return (
    <div className="space-y-8">
      <div className="min-w-0 overflow-x-auto grid-cols-2">
        <AnalyticsDashboard data={visibleData} rangeDays={rangeDays} />
      </div>
      <TrafficRevenuePanel canManageYouTubeConnection={canManageYouTubeConnection} />
    </div>
  );
}
