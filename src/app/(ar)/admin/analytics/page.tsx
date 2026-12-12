export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import { getAdminAnalytics, resolveAnalyticsRange } from "@/features/admin/services/analytics";
import { AnalyticsDashboard } from "./analytics-dashboard";
import { TrafficRevenuePanel } from "@/features/admin/components/traffic-revenue-panel";
import { readTikTokConnection } from "@/features/social/services/tiktok-connection";

export const metadata: Metadata = { title: "تحليلات المنصة | إدارة ذِكر" };

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams?: Promise<{ range?: string }>;
}) {
  const admin = await requireAdminPermission("analytics.read");
  // The window is the page's, not the service's: one switch, honoured by every
  // section that reads it, instead of a different fixed period per block.
  const params = searchParams ? await searchParams : {};
  const rangeDays = resolveAnalyticsRange(params.range);
  const canManageYouTubeConnection =
    hasAdminPermission(admin.role, "social.manage") &&
    hasAdminPermission(admin.role, "social.publish");
  const data = await getAdminAnalytics(rangeDays);
  // The social accounts the page reports on are read from the same credential
  // store the publisher uses, so an unlinked account shows as unavailable
  // instead of a zero that looks measured.
  const tiktok = await readTikTokConnection();
  const visibleData = {
    ...data,
    topArticles: data.topArticles.filter((article) => article.views > 0),
  };
  return (
    <Container className="space-y-8 py-10 text-right">
      <header className="rounded-3xl border border-brand-gold/15 bg-gradient-to-br from-brand-gold/10 via-black/20 to-black/5 p-6 md:p-8">
        <p className="text-xs tracking-[0.2em] text-brand-cream/55">مركز القراءة التشغيلية</p>
        <h1 className="mt-2 text-3xl font-bold text-brand-gold">تحليلات المنصة</h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-brand-cream/65">راقب نشاط فريق الإدارة، زيارات صفحات اللوحة، وأداء المحتوى من مكان واحد. الأرقام غير المتاحة تبقى واضحة ولا تتحول إلى أصفار مصطنعة.</p>
      </header>
      <div className="min-w-0 overflow-x-auto grid-cols-2">
        <AnalyticsDashboard data={visibleData} rangeDays={rangeDays} tiktok={tiktok} />
      </div>
      <TrafficRevenuePanel canManageYouTubeConnection={canManageYouTubeConnection} />
    </Container>
  );
}
