import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Activity, ArrowUpLeft, BarChart3, CheckCircle2, Clock3, Eye, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { countLabel } from "@/lib/i18n/arabic-count";
import { Card } from "@/components/ui/card";
import { ANALYTICS_RANGES, type AdminAnalytics } from "@/features/admin/services/analytics";
import { StatCard, StatGrid, type StatTone } from "@/features/admin/components/stat-card";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { BreakableValue } from "@/features/admin/components/ui/breakable-value";

const format = (value: number | null) =>
  value === null ? "غير متاح" : value.toLocaleString("ar-EG-u-nu-latn");

const formatDuration = (milliseconds: number | null) => {
  if (milliseconds === null) return "غير متاح";
  const seconds = milliseconds / 1000;
  return seconds >= 60 ? `${(seconds / 60).toFixed(1)} د` : `${seconds.toFixed(1)} ث`;
};

const CONTENT_STATS: Array<{ key: string; label: string }> = [
  { key: "articles", label: "المقالات" },
  { key: "stories", label: "القصص" },
  { key: "duas", label: "الأدعية" },
  { key: "prophets", label: "الأنبياء" },
  { key: "companions", label: "الصحابة" },
  { key: "scholars", label: "العلماء" },
  { key: "videos", label: "الفيديوهات" },
  { key: "quran_surahs", label: "السور القرآنية" },
];

export function AnalyticsDashboard({ data, rangeDays }: { data: AdminAnalytics; rangeDays: number }) {
  const maxActivity = Math.max(...data.activityByDay.map((item) => item.count), 1);
  const maxRouteViews = Math.max(...data.routeViews.map((item) => item.views), 1);
  const contentStats = CONTENT_STATS.map((item) => ({ ...item, value: data.stats[item.key] ?? null }));
  const columns: readonly AdminColumn<(typeof data.templatePerformance)[number]>[] = [
    {
      key: "scene",
      header: "القالب",
      className: "min-w-[12rem]",
      render: (item) => {
        const averageRatio =
          item.averageRenderDurationMs && data.templatePerformance[0]?.averageRenderDurationMs
            ? Math.min(100, Math.max(8, (item.averageRenderDurationMs / data.templatePerformance[0].averageRenderDurationMs) * 100))
            : 0;
        return (
          <>
            <p className="font-mono text-sm text-brand-cream" dir="ltr">
              <BreakableValue value={item.scene} boundaries="-_." />
            </p>
            <div className="mt-2 h-1.5 w-28 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-brand-gold/80" style={{ width: `${averageRatio}%` }} />
            </div>
          </>
        );
      },
    },
    {
      key: "average",
      header: "متوسط الرندر",
      className: "min-w-[6rem] whitespace-nowrap font-semibold tabular-nums text-brand-gold",
      render: (item) => formatDuration(item.averageRenderDurationMs),
    },
    {
      key: "range",
      header: "الأسرع / الأبطأ",
      className: "min-w-[8rem] whitespace-nowrap text-xs tabular-nums text-brand-cream/55",
      render: (item) => (
        <>
          {formatDuration(item.fastestRenderDurationMs)} <span className="px-1 text-brand-cream/50">/</span>{" "}
          {formatDuration(item.slowestRenderDurationMs)}
        </>
      ),
    },
    {
      key: "measured",
      header: "الطلبات المقاسة",
      className: "min-w-[7rem] whitespace-nowrap tabular-nums",
      render: (item) => (
        <>
          {format(item.measuredRenders)} <span className="text-xs text-ink-faint">من {format(item.totalRequests)}</span>
        </>
      ),
    },
    {
      key: "success",
      header: "النجاح",
      className: "min-w-[5rem] whitespace-nowrap tabular-nums",
      render: (item) => {
        const successRate = item.totalRequests ? Math.round((item.completedRequests / item.totalRequests) * 100) : 0;
        return `${successRate}%`;
      },
    },
    {
      key: "status",
      header: "الحالة",
      className: "min-w-[7rem]",
      render: (item) => (
        <span className="inline-flex items-center gap-1 text-xs text-emerald-200/75">
          <CheckCircle2 size={14} /> {item.failedRequests ? `${format(item.failedRequests)} فشل` : "مستقر"}
        </span>
      ),
    },
  ];

  const maxContentCount = Math.max(
    ...contentStats.map((item) => (item.value === null ? 0 : item.value)),
    1,
  );
  // Every card carries the window it covers, so a number never travels to the
  // owner without saying what period it belongs to.
  // The window the numbers below cover, in the page's own words, so a tile never
  // says "7 days" while the reader has the 28-day range selected.
  const rangeLabel = countLabel(rangeDays, { one: "يوم واحد", two: "يومين", few: "أيام", many: "يومًا" });
  // The page-view tile is a count for the window, so it shows the exact total when
  // the count-only read succeeded. The sampled rows only feed the breakdowns below.
  const visitsAreExact = data.dashboardVisitsTotal !== null && data.dashboardVisitsTotal !== undefined;
  const auditSampleIsTruncated = data.truncated?.auditEvents ?? false;
  // A floor is written as digits then "+", wrapped in Unicode isolates so the
  // right-to-left paragraph cannot move the sign in front of the number and make
  // it read as a plus sign rather than "at least this many".
  const floorMark = (value: number) => `\u2066${format(value)}+\u2069`;
  const metrics: Array<{
    label: string;
    value: number | null;
    /** Set when the number needs its own qualifier in the value's own line: a floor
     *  printed as a floor, not as a total with the caveat in small type underneath. */
    displayValue?: string;
    note: string;
    period: string;
    icon: typeof Users;
    tone: StatTone;
  }> = [
    { label: "المستخدمون المسجلون", value: data.userCount, note: "إجمالي الحسابات", period: "تراكمي", icon: Users, tone: "neutral" },
    {
      label: "مستخدمون نفذوا إجراءً",
      value: data.activeUsers,
      displayValue:
        auditSampleIsTruncated && data.activeUsers !== null ? floorMark(data.activeUsers) : undefined,
      note: `من آخر 500 عملية تدقيق خلال ${rangeLabel}`,
      period: auditSampleIsTruncated ? "حد أدنى · عينة ٥٠٠" : `${rangeDays === 7 ? "٧ أيام" : countLabel(rangeDays, { one: "يوم واحد", two: "يومين", few: "أيام", many: "يومًا" })} · عينة ٥٠٠`,
      icon: Activity,
      tone: auditSampleIsTruncated ? "warning" : "positive",
    },
    {
      label: "زيارات لوحة التحكم",
      value: visitsAreExact ? data.dashboardVisitsTotal : data.dashboardVisits,
      displayValue:
        !visitsAreExact && data.dashboardVisits !== null ? floorMark(data.dashboardVisits) : undefined,
      note: visitsAreExact
        ? `آخر ${rangeLabel} · الإجمالي الدقيق للفترة`
        : `تعذر قراءة الإجمالي · العدد من آخر ٥٠٠ سجل فقط`,
      period: visitsAreExact ? `${rangeDays === 7 ? "٧ أيام" : countLabel(rangeDays, { one: "يوم واحد", two: "يومين", few: "أيام", many: "يومًا" })}` : "حد أدنى · عينة ٥٠٠",
      icon: Eye,
      tone: visitsAreExact ? "info" : "warning",
    },
    {
      label: "مشاهدات أعلى مقال",
      value: data.topArticlesAvailable ? (data.topArticles[0]?.views ?? 0) : null,
      note: !data.topArticlesAvailable
        ? "تعذر تحميل بيانات المقالات"
        : data.topArticles[0]?.title ??
          (data.publishedArticlesCount === 0
            ? "لا توجد مقالات منشورة"
            : data.publishedArticlesCount === null
              ? "تعذر قراءة عدد المقالات المنشورة"
              : "لا توجد مشاهدات مسجلة لمقال منشور"),
      period: "أعلى مقال منشور",
      icon: BarChart3,
      tone: "warning",
    },
  ];
  // A metric we could not read does not get a card. The owner's rule: if the
  // number is unavailable, remove the field, because a card that exists only to
  // say it has nothing is worse than a card that is not there.
  const availableMetrics = metrics.filter(
    (metric) => metric.value !== null && !Number.isNaN(metric.value),
  );

  return (
    <div className="space-y-7" dir="rtl">
      {data.unavailable.length ? (
        <div role="status" className="rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm leading-7 text-brand-cream/60">
          بعض مصادر التحليلات غير متاحة حالياً: {data.unavailable.join("، ")}. لم يتم استبدالها بأرقام تقديرية أو أصفار غير مؤكدة.
        </div>
      ) : null}

      {data.partial.length ? (
        <div role="status" className="rounded-2xl border border-amber-400/25 bg-amber-400/10 p-4 text-sm leading-7 text-brand-cream/60">
          أرقام هذه المصادر جزئية لأن الاستعلام بلغ حد الصفوف: {data.partial.join("، ")}. اعتبرها حدًا أدنى.
          {(data.sampleTotals.pageViews !== null || data.sampleTotals.auditEvents !== null || data.sampleTotals.videoRequests !== null) && (
            <span className="block mt-1 text-xs">
              الإجمالي الدقيق للفترة:{" "}
              {data.sampleTotals.pageViews !== null && `زيارات لوحة التحكم ${data.sampleTotals.pageViews} · `}
              {data.sampleTotals.auditEvents !== null && `نشاط الإدارة ${data.sampleTotals.auditEvents} · `}
              {data.sampleTotals.videoRequests !== null && `طلبات الفيديو ذات المشاهد ${data.sampleTotals.videoRequests}`}
            </span>
          )}
        </div>
      ) : null}
      {/* One window for the whole page. Every block below reads it, so two numbers
          side by side always cover the same days. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="نطاق المدة" className="flex flex-wrap gap-1 rounded-xl border border-brand-gold/15 bg-black/15 p-1">
          {ANALYTICS_RANGES.map((days) => (
            <Link
              key={days}
              href={days === 7 ? "/admin/analytics" : `/admin/analytics?range=${days}`}
              aria-current={rangeDays === days ? "true" : undefined}
              className={
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition " +
                (rangeDays === days
                  ? "bg-brand-gold text-brand-emeraldDeep"
                  : "text-brand-cream/60 hover:bg-brand-gold/10 hover:text-brand-gold")
              }
            >
              {days === 7 ? "٧ أيام" : days === 28 ? "٢٨ يومًا" : "٩٠ يومًا"}
            </Link>
          ))}
        </div>
        <p className="text-xs text-brand-cream/40">
          النطاق: آخر {countLabel(rangeDays, { one: "يوم واحد", two: "يومين", few: "أيام", many: "يومًا" })} من {data.periodStart.slice(0, 10)} · آخر توليد {data.generatedAt.slice(0, 16).replace("T", " ")} بتوقيت UTC · تُخزَّن النتيجة ٣٠ ثانية
        </p>
      </div>

      <section className="space-y-2" aria-label="مؤشرات المنصة">
        <StatGrid>
          {availableMetrics.map(({ label, value, displayValue, note, period, icon, tone }) => (
            <StatCard
              key={label}
              label={label}
              value={value}
              displayValue={displayValue}
              note={note}
              period={period}
              tone={tone}
              icon={icon}
              size="hero"
            />
          ))}
        </StatGrid>
      </section>

      <section aria-labelledby="template-performance-heading">
        <Card className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-brand-gold/10 px-5 py-4">
            <div>
              <h2 id="template-performance-heading" className="flex items-center gap-2 font-bold text-brand-gold">
                <Clock3 size={17} /> أداء القوالب البصرية
              </h2>
              <p className="mt-1 text-xs leading-5 text-brand-cream/45">
                {data.templateTotalsSource === "exact"
                  ? "أعداد الطلبات من كل السجلات · متوسطات الرندر من آخر ١٠٠٠ طلب"
                  : "متوسط زمن الرندر المسجل في Supabase لكل scene · آخر ١٠٠٠ طلب"}
              </p>
            </div>
            <Badge variant="outline" className="border-emerald-400/20 text-emerald-200/80">
              {data.templateTotalsSource === "exact" ? "إجمالي كامل" : "قياس فعلي · عينة"}
            </Badge>
          </div>
          {!data.templatePerformanceAvailable ? (
            <p className="p-8 text-center text-sm leading-7 text-amber-100/70">تعذر تحميل قياسات القوالب حالياً. ستبقى البيانات غير مؤكدة بدلاً من عرض أرقام تقديرية.</p>
          ) : !data.templatePerformance.length ? (
            <div className="p-8 text-center">
              <p className="text-sm text-brand-cream/60">لا توجد قياسات مسجلة بعد.</p>
              <p className="mt-2 text-xs leading-6 text-ink-faint">ستظهر القوالب هنا بعد اكتمال تشغيلات التوليد القادمة.</p>
            </div>
          ) : (
            <AdminTable
              rows={data.templatePerformance}
              getRowKey={(item) => item.scene}
              emptyTitle="لا توجد قياسات مسجلة بعد."
              emptyDescription="ستظهر القوالب هنا بعد اكتمال تشغيلات التوليد القادمة."
              columns={columns}
            />
          )}
        </Card>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.25fr_.75fr]">
        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-brand-gold">إيقاع الزيارات</h2>
              <p className="mt-1 text-xs text-brand-cream/45">
                آخر {countLabel(rangeDays, { one: "يوم واحد", two: "يومين", few: "أيام", many: "يومًا" })} حسب UTC ·{" "}
                {rangeDays > 28 ? "كل عمود أسبوع" : "كل عمود يوم"} ·{" "}
                {data.activitySource === "exact" ? "عدّ دقيق لكل فترة" : "من آخر ٥٠٠ سجل — حد أدنى"}
              </p>
            </div>
            <Badge variant="outline" className="border-brand-gold/20">أسبوعي</Badge>
          </div>
          <div className="mt-7 flex h-44 items-end gap-2 sm:gap-4">
            {data.activityByDay.map((item, index) => {
              const width = item.count === 0 ? 0 : Math.max(8, (item.count / maxActivity) * 100);
              return (
                <div key={item.label + "-" + index} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                  <span className="text-[10px] tabular-nums text-brand-cream/45">{format(item.count)}</span>
                  <div className="flex h-full w-full max-w-10 items-end overflow-hidden rounded-t-lg bg-white/5">
                    <div
                      className="w-full rounded-t-lg bg-gradient-to-t from-brand-gold/40 to-brand-gold transition-all"
                      style={{ height: String(width) + "%" }}
                      aria-label={item.label + ": " + format(item.count)}
                    />
                  </div>
                  <span className="text-[11px] text-brand-cream/55">{item.label}</span>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-[11px] leading-5 text-ink-faint">
            الأرقام تخص زيارات صفحات الإدارة المسجلة فقط، وليست زيارات الموقع العامة.
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-brand-gold">أكثر المسارات زيارة</h2>
              <p className="mt-1 text-xs text-brand-cream/45">من عينة آخر 500 زيارة خلال 7 أيام</p>
            </div>
            <ArrowUpLeft size={18} className="text-brand-gold/70" />
          </div>
          <div className="mt-5 space-y-3">
            {data.routeViews.length ? (
              data.routeViews.map((item) => {
                const width = item.views <= 0 ? 0 : Math.max(8, (item.views / maxRouteViews) * 100);
                return (
                  <div key={item.route}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-mono text-brand-cream/65" dir="ltr">{item.route}</span>
                      <span className="tabular-nums text-brand-gold">{format(item.views)}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-sky-300/80" style={{ width: String(width) + "%" }} />
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="py-8 text-center text-sm text-brand-cream/50">لا توجد زيارات مسجلة خلال الفترة المحددة.</p>
            )}
          </div>
        </Card>
      </section>

      <section className="space-y-4" aria-labelledby="content-inventory-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="content-inventory-heading" className="text-xl font-bold text-brand-gold">جرد المحتوى حسب القسم</h2>
            <p className="mt-1 text-sm leading-6 text-brand-cream/45">
              عدد السجلات الموجودة في كل جدول. هذه الأعداد تشمل المنشور والمسودات معاً، ولا تعني أن كل عنصر جاهز للنشر.
            </p>
          </div>
          <Link href="/admin/content" className="text-xs text-brand-gold hover:underline">إدارة المحتوى</Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {contentStats.map((item) => {
            const width = item.value === null || item.value <= 0 ? 0 : Math.max(3, (item.value / maxContentCount) * 100);
            return (
              <Card key={item.key} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm text-brand-cream/65">{item.label}</p>
                  <p className="text-xl font-bold tabular-nums text-brand-cream">{format(item.value)}</p>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-emerald-300/75" style={{ width: String(width) + "%" }} />
                </div>
                <p className="mt-2 text-[11px] text-ink-faint">
                  {item.value === null ? "تعذر قراءة المصدر" : "سجلات قاعدة البيانات"}
                </p>
              </Card>
            );
          })}
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
        <Card className="overflow-x-auto p-0">
          <div className="flex items-center justify-between border-b border-brand-gold/10 px-5 py-4">
            <div>
              <h2 className="font-bold text-brand-gold">الأداء التحريري</h2>
              <p className="mt-1 text-xs text-brand-cream/45">أفضل المقالات المنشورة حسب المشاهدات</p>
            </div>
            <Link href="/admin/content" className="text-xs text-brand-gold hover:underline">إدارة المحتوى</Link>
          </div>
          <div className="divide-y divide-brand-gold/8">
            {data.topArticles.map((article, index) => {
              const width = article.views <= 0 ? 0 : Math.max(7, (article.views / Math.max(data.topArticles[0]?.views || 1, 1)) * 100);
              return (
                <div key={article.id} className="flex items-center gap-3 px-5 py-3.5">
                  <span className="w-6 text-xs text-brand-gold/70">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-brand-cream/80">{article.title}</p>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                      <div className="h-full rounded-full bg-emerald-300/70" style={{ width: String(width) + "%" }} />
                    </div>
                  </div>
                  <span className="text-xs tabular-nums text-brand-cream/55">{format(article.views)}</span>
                </div>
              );
            })}
            {!data.topArticles.length ? (
              <p className="p-8 text-center text-sm text-brand-cream/50">
                {!data.topArticlesAvailable
                  ? "تعذر تحميل أداء المقالات؛ تحقق من اتصال قاعدة البيانات."
                  : data.publishedArticlesCount === 0
                    ? "لا توجد مقالات منشورة لعرضها."
                    : data.publishedArticlesCount === null
                      ? "تعذر قراءة عدد المقالات المنشورة، فلا يمكن القول إن القائمة فارغة لعرضها."
                      : "المقالات المنشورة موجودة، لكن لا مشاهدات مسجلة لأي منها بعد."}
              </p>
            ) : null}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="font-bold text-brand-gold">قراءة سريعة</h2>
          <div className="mt-4 space-y-3 text-sm leading-7 text-brand-cream/65">
            <p className="rounded-xl border border-brand-gold/10 bg-black/15 p-3">
              زيارات لوحة الإدارة تقيس استخدام صفحات الأدمن، ولا تمثل عدد زوار الموقع أو جلسات المستخدمين العامة.
            </p>
            <p className="rounded-xl border border-sky-400/15 bg-sky-400/5 p-3 text-sky-100/70">
              مقياس المستخدمين النشطين يعتمد على حسابات نفذت إجراءً إدارياً مسجلاً خلال آخر 7 أيام، وليس على مجرد فتح الموقع.
            </p>
            <p className="rounded-xl border border-emerald-400/15 bg-emerald-400/5 p-3 text-brand-cream/60">
              مخطط توزيع المحتوى يقارن عدد السجلات فقط. راجع حالة النشر والمراجعة قبل اعتبار القسم مكتملاً.
            </p>
          </div>
        </Card>
      </section>
    </div>
  );
}
