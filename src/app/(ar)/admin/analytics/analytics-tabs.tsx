import { AdminTabBar } from "@/features/admin/components/ui/admin-tab-bar";

export type AnalyticsTab = { key: string; label: string; hint: string };

/**
 * تبويبات مركز التحليلات. الشكل من AdminTabBar؛ هذا الملف يعرف فقط عنوان الشريط
 * وكيف يُبنى رابط التبويب، حتى يبقى الشكل الواحد في مكان واحد.
 */
export function AnalyticsTabs({
  tabs,
  active,
  range,
}: {
  tabs: readonly AnalyticsTab[];
  active: string;
  range?: string;
}) {
  return (
    <AdminTabBar
      variant="underline"
      label="أقسام مركز التحليلات"
      items={tabs}
      active={active}
      hrefFor={(key) => `/admin/analytics?tab=${key}${range ? `&range=${range}` : ""}`}
    />
  );
}
