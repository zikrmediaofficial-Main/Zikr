import { LocaleLink as Link } from "@/components/layout/locale-link";

export type AnalyticsTab = { key: string; label: string; hint: string };

/**
 * تبويبات مركز التحليلات. كل تبويب رابط حقيقي، لا حالة داخل المتصفح: العنوان
 * يحمل التبويب، فيمكن مشاركته وحفظه في المفضلة، ويبقى زر الرجوع يعمل.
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
    <nav aria-label="أقسام مركز التحليلات" className="border-b border-brand-gold/10 pb-px">
      <ul className="flex gap-1 overflow-x-auto" role="list">
        {tabs.map((tab) => {
          const selected = tab.key === active;
          const href = `/admin/analytics?tab=${tab.key}${range ? `&range=${range}` : ""}`;
          return (
            <li key={tab.key} className="shrink-0">
              <Link
                href={href}
                aria-current={selected ? "page" : undefined}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-t-xl border-b-2 px-4 py-3 text-sm transition ${
                  selected
                    ? "border-brand-gold bg-brand-gold/10 font-semibold text-brand-gold"
                    : "border-transparent text-brand-cream/60 hover:border-brand-gold/30 hover:text-brand-gold"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
