export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAnyAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission, type AdminPermission } from "@/features/admin/services/permissions";
import { resolveAnalyticsRange } from "@/features/admin/services/analytics";
import { AnalyticsTabs, type AnalyticsTab } from "./analytics-tabs";
import { PlatformAnalyticsSection } from "./sections/platform";
import { KidsAnalyticsSection } from "./sections/kids";
import { GrowthAnalyticsSection } from "./sections/growth";

export const metadata: Metadata = { title: "مركز التحليلات | إدارة ذِكر" };

/**
 * مركز تحليلات واحد بدل ثلاث شاشات متفرقة. كانت «تحليلات المنصة» و«تحليلات
 * الأطفال» و«النمو والإيرادات» ثلاثة أبواب في القائمة لسؤال واحد: كيف يسير
 * العمل. صار لها عنوان واحد وتبويبات، والعناوين القديمة تُحوّل إلى تبويبها.
 */
const TABS: ReadonlyArray<AnalyticsTab & { permission: AdminPermission }> = [
  { key: "platform", label: "المنصة", permission: "analytics.read", hint: "نشاط الفريق وزيارات اللوحة وأداء المحتوى وحركة الزيارات." },
  { key: "kids", label: "الأطفال", permission: "kids.manage", hint: "ألعاب الأطفال وتقدم اللاعبين، بإحصاءات مجمعة بلا أسماء." },
  { key: "growth", label: "الجمهور والإيرادات", permission: "system.manage", hint: "أداء المنشورات حسب المنصة، وحجم الجمهور، والإيراد اليدوي." },
];

export default async function AnalyticsHubPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string; range?: string; ok?: string; error?: string }>;
}) {
  const params = (searchParams ? await searchParams : {}) ?? {};
  const admin = await requireAnyAdminPermission(TABS.map((tab) => tab.permission));

  const visibleTabs = TABS.filter((tab) => hasAdminPermission(admin.role, tab.permission));
  const active = visibleTabs.find((tab) => tab.key === params.tab) ?? visibleTabs[0];
  const rangeDays = resolveAnalyticsRange(params.range);

  return (
    <Container className="space-y-6 py-10 text-right" dir="rtl">
      <header className="rounded-3xl border border-brand-gold/15 bg-gradient-to-br from-brand-gold/10 via-black/20 to-black/5 p-6 md:p-8">
        <p className="text-xs tracking-[0.2em] text-brand-cream/55">مركز القراءة التشغيلية</p>
        <h1 className="mt-2 text-3xl font-bold text-brand-gold">مركز التحليلات</h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-brand-cream/65">{active.hint} الأرقام غير المتاحة تبقى واضحة ولا تتحول إلى أصفار مصطنعة.</p>
      </header>

      <AnalyticsTabs tabs={visibleTabs} active={active.key} range={params.range} />

      {active.key === "platform" ? <PlatformAnalyticsSection role={admin.role} rangeDays={rangeDays} /> : null}
      {active.key === "kids" ? <KidsAnalyticsSection /> : null}
      {active.key === "growth" ? <GrowthAnalyticsSection ok={params.ok} formError={params.error} /> : null}
    </Container>
  );
}
