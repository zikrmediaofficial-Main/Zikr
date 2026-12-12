export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { requireAnyAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission, type AdminPermission } from "@/features/admin/services/permissions";
import { resolveAnalyticsRange } from "@/features/admin/services/analytics";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
import { ADMIN_TYPE } from "@/features/admin/components/ui/admin-type";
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
      <AdminPageHeader
        eyebrow="مركز القراءة التشغيلية"
        title="مركز التحليلات"
        description={`${active.hint} الأرقام غير المتاحة تبقى واضحة ولا تتحول إلى أصفار مصطنعة.`}
      />

      <AnalyticsTabs tabs={visibleTabs} active={active.key} range={params.range} />

      {active.key === "platform" ? <PlatformAnalyticsSection role={admin.role} rangeDays={rangeDays} /> : null}
      {active.key === "kids" ? <KidsAnalyticsSection /> : null}
      {active.key === "growth" ? <GrowthAnalyticsSection ok={params.ok} formError={params.error} /> : null}

      {/* الأرقام هنا تُقرأ من إعدادات تُضبط في مكانين آخرين. الرابط موجود ليجد
          القارئ ما يغيّر الرقم دون أن يدّعي شريط التبويبات أنها تقارير. */}
      <footer className={`border-t border-brand-gold/10 pt-4 ${ADMIN_TYPE.meta}`}>
        الأرقام أعلاه تُقاس على إعدادات تُضبط في مكانين، لا في تقارير أخرى:{" "}
        <Link href="/admin/seo" className="text-brand-gold/80 underline underline-offset-4 hover:text-brand-gold">تحسين الظهور</Link>{" "}
        لبيانات المشاركة والفهرسة، و{" "}
        <Link href="/admin/omnis/experience" className="text-brand-gold/80 underline underline-offset-4 hover:text-brand-gold">تجربة الموقع</Link>{" "}
        لألوان العلامة وتسميات القوائم.
      </footer>
    </Container>
  );
}
