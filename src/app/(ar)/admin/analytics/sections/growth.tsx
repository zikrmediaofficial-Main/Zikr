import { LocaleLink as Link } from "@/components/layout/locale-link";
import { AdminCard, AdminCardGrid } from "@/features/admin/components/ui/admin-card";
import { AdminTable } from "@/features/admin/components/ui/admin-table";
import { AdminEmptyState } from "@/features/admin/components/ui/admin-empty-state";
import { ADMIN_TYPE } from "@/features/admin/components/ui/admin-type";
import { saveRevenueMonthAction } from "../../omnis/growth/actions";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";
import {
  MANUAL_REVENUE_KEY,
  MIN_COHORT,
  manualRevenueTotals,
  parseManualRevenue,
  revenueReport,
  suppressSmallCohorts,
  totalsByPlatform,
  weeklyTrend,
  type InsightRow,
} from "@/features/admin/omnis/growth-report";

const fmt = (n: number) => n.toLocaleString("en");

async function load() {
  try {
    const [insights, subs] = await Promise.all([
      supabaseServerAdminRequest<InsightRow[]>("/rest/v1/social_post_insights?select=queue_id,platform,metrics,captured_at&order=captured_at.desc&limit=5000", { method: "GET" }),
      supabaseServerAdminRequest<Array<{ platform: string | null }>>("/rest/v1/push_subscriptions?select=platform&is_active=is.true&limit=5000", { method: "GET" }),
    ]);
    const counts: Record<string, number> = {};
    for (const s of subs) counts[s.platform ?? "unknown"] = (counts[s.platform ?? "unknown"] ?? 0) + 1;
    // A failed revenue read must never look like "no revenue recorded": the page
    // reports it separately (review finding P2).
    let revenueError: string | null = null;
    const rev = await supabaseServerAdminRequest<Array<{ value?: unknown }>>(`/rest/v1/site_settings?key=eq.${MANUAL_REVENUE_KEY}&select=value&limit=1`, { method: "GET" }).catch(() => {
      revenueError = "تعذرت قراءة الإيرادات المحفوظة؛ الأرقام أدناه غير معروفة وليست صفرًا.";
      return [];
    });
    return { insights, counts, manual: parseManualRevenue(rev?.[0]?.value), error: null as string | null, revenueError };
  } catch {
    return { insights: [] as InsightRow[], counts: {} as Record<string, number>, manual: [] as ReturnType<typeof parseManualRevenue>, error: "تعذرت قراءة البيانات.", revenueError: null as string | null };
  }
}

/** تبويب «الجمهور والإيرادات»: أداء المنشورات والاتجاه الأسبوعي وحالة الإيراد اليدوي. */
export async function GrowthAnalyticsSection({ ok, formError }: { ok?: string; formError?: string }) {
  const { insights, counts, manual, error, revenueError } = await load();
  const manualTotals = manualRevenueTotals(manual);
  const totals = totalsByPlatform(insights);
  const trend = weeklyTrend(insights);
  const audience = suppressSmallCohorts(counts);
  const revenue = revenueReport(null);

  return (
    <div className="space-y-7">
      <p className="text-sm leading-7 text-brand-cream/55">
        أداء المنشورات حسب المنصة (آخر لقطة لكل منشور فقط، دون عدّ مزدوج)، واتجاه أسبوعي، وحجم الجمهور بإخفاء الفئات الأقل من {MIN_COHORT}، وحالة الإيرادات. تفاصيل SEO والفهرسة في{" "}
        <Link href="/admin/seo" className="underline">صفحة SEO</Link> وأداء الفيديو في{" "}
        <Link href="/admin/video/quality?tab=performance" className="underline">أداء الفيديو</Link>.
      </p>
      {error ? <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-brand-cream/60">{error}</p> : null}
      <AdminCard title="المنصات">
        <AdminCardGrid columns={3}>
          {totals.map((t) => (
            <AdminCard key={t.platform} className="text-sm">
              <p className="font-semibold text-brand-cream" dir="ltr">{t.platform}</p>
              <p className="text-xs text-brand-cream/60">{fmt(t.posts)} منشور · {fmt(t.views)} مشاهدة · {fmt(t.likes)} إعجاب · {fmt(t.comments)} تعليق</p>
            </AdminCard>
          ))}
          {!totals.length ? <AdminEmptyState title="لا توجد بيانات منصات في هذه اللقطة." description="ما يُعرض هنا هو ما وصل في لقطات الإحصاءات؛ غياب المنصات لا يعني عدم وجود منشورات." /> : null}
        </AdminCardGrid>
      </AdminCard>
      <AdminCard title="الاتجاه الأسبوعي">
        {trend.length ? (
          <ul className="space-y-1 text-sm">
            {trend.map((p) => <li key={p.week} className="flex justify-between rounded-lg border border-brand-gold/10 bg-black/15 px-3 py-2"><span dir="ltr">{p.week}</span><span>{fmt(p.posts)} منشور · {fmt(p.views)} مشاهدة</span></li>)}
          </ul>
        ) : (
          <AdminEmptyState title="لا توجد صفوف اتجاه في هذه اللقطة." description="الاتجاه يُحسب من لقطات الإحصاءات؛ لقطة بلا صفوف ليست أسبوعًا بلا نشر." />
        )}
      </AdminCard>
      <AdminCard title="الجمهور (مشتركو الإشعارات النشطون)">
        <p className="text-sm text-brand-cream/70">{Object.keys(audience).length ? Object.entries(audience).map(([k, v]) => `${k}: ${v ?? `أقل من ${MIN_COHORT}`}`).join("، ") : error ? "غير متاح: تعذّرت قراءة المشتركين في هذه اللقطة." : "لا مشتركين نشطين حاليًا."}</p>
        <p className="text-xs text-brand-cream/40">لا توجد شرائح جمهور تفصيلية: التطبيق لا يجمع بيانات ديموغرافية، وبيانات GA4 تحترم Consent Mode.</p>
      </AdminCard>
      <AdminCard title="الإيرادات">
        {revenueError ? <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-brand-cream/60">{revenueError}</p> : null}
        <p className="text-sm text-brand-cream/70">الفعلي: {revenue.actual ?? "غير متاح"} · التقديري: {revenue.estimated ?? "غير متاح"}</p>
        <p className="text-xs text-brand-cream/40">{revenue.note} يمكنك إدخال إيراد كل شهر يدويًا من لوحة AdSense أو YouTube: الفعلي والتقديري منفصلان، والعملات لا تُجمع معًا، وكل رقم هنا مُدخل منك وليس مسحوبًا تلقائيًا.</p>
        {ok ? <p role="status" className="text-xs text-emerald-200">{ok}</p> : null}
        {formError ? <p role="alert" className="text-xs text-red-200">{formError}</p> : null}
        <form action={saveRevenueMonthAction} className="flex flex-wrap items-end gap-2 text-xs">
          <input name="month" dir="ltr" placeholder="2026-11" required pattern="\d{4}-\d{2}" className="w-28 rounded-lg border border-brand-gold/15 bg-black/30 px-2 py-1.5" />
          <input name="actual" dir="ltr" type="number" step="0.01" min="0" placeholder="الفعلي" className="w-28 rounded-lg border border-brand-gold/15 bg-black/30 px-2 py-1.5" />
          <input name="estimated" dir="ltr" type="number" step="0.01" min="0" placeholder="التقديري" className="w-28 rounded-lg border border-brand-gold/15 bg-black/30 px-2 py-1.5" />
          <input name="currency" dir="ltr" defaultValue="USD" maxLength={3} className="w-16 rounded-lg border border-brand-gold/15 bg-black/30 px-2 py-1.5" />
          <button className="rounded-lg border border-brand-gold/30 bg-brand-gold/10 px-3 py-1.5 font-semibold text-brand-gold">حفظ الشهر</button>
        </form>
        <AdminTable
          caption="آخر 12 شهرًا"
          rows={manual.slice(0, 12)}
          getRowKey={(row) => row.month}
          emptyTitle="لم تُدخل إيرادًا يدويًا بعد."
          emptyDescription="أدخل شهرًا واحدًا على الأقل ليقارن الفعلي بالتقديري."
          columns={[
            { key: "month", header: "الشهر", render: (row) => <span dir="ltr">{row.month}</span> },
            { key: "actual", header: "الفعلي", align: "end", render: (row) => row.actual ?? "—" },
            { key: "estimated", header: "التقديري", align: "end", render: (row) => row.estimated ?? "—" },
            { key: "currency", header: "العملة", render: (row) => row.currency },
          ]}
        />
        {Object.keys(manualTotals).length ? (
          <p className={`mt-2 ${ADMIN_TYPE.meta}`}>
            {Object.entries(manualTotals).map(([currency, total]) => (
              <span key={currency} className="me-3 text-brand-gold">المجموع ({currency}): {total.actual} فعلي · {total.estimated} تقديري</span>
            ))}
          </p>
        ) : null}
      </AdminCard>
    </div>
  );
}
