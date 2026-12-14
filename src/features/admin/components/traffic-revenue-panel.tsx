import { LocaleLink as Link } from "@/components/layout/locale-link";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import {
  Activity,
  ArrowUpLeft,
  BarChart3,
  CheckCircle2,
  Clock3,
  Eye,
  Globe2,
  Search,
  Share2,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getTrafficRevenueSnapshot } from "@/features/admin/services/traffic-revenue";
import { getGa4ReportingStatusPresentation, getYoutubeAnalyticsStatusPresentation } from "@/features/admin/services/traffic-revenue-metrics";
import { StatCard, StatGrid } from "@/features/admin/components/stat-card";
import { Ga4NoDataNote } from "@/features/admin/components/ga4-no-data-note";

const format = (value: number | null) =>
  value === null ? "غير متاح" : value.toLocaleString("ar-EG-u-nu-latn");

/** The window each block covers, printed on the cards so a number never travels without it. */
const OPS_PERIOD = "آخر ٢٤ ساعة / ٧ أيام · UTC";
const GA4_PERIOD = "آخر ٢٨ يومًا مكتملة · توقيت خاصية GA4";
const YT_PERIOD = "آخر ٢٨ يومًا · تقارير مالك القناة";

export async function TrafficRevenuePanel({
  canManageYouTubeConnection,
}: {
  canManageYouTubeConnection: boolean;
}) {
  const snapshot = await getTrafficRevenueSnapshot().catch(() => null);
  if (!snapshot) {
    return (
      <section className="mt-8 space-y-6" dir="rtl" aria-labelledby="traffic-revenue-heading">
        <Card className="p-5">
          <h2 id="traffic-revenue-heading" className="font-bold text-brand-gold">محرك الزيارات والإيرادات</h2>
          <p role="status" className="mt-2 text-sm leading-7 text-brand-cream/65">
            تعذر تحميل لوحة الزيارات والإيرادات حاليًا. لم يتم استبدال البيانات غير المتاحة بأصفار أو مؤشرات تقديرية؛ أعد المحاولة لاحقًا.
          </p>
        </Card>
      </section>
    );
  }
  const metrics = snapshot.metrics;
  const ga4Status = getGa4ReportingStatusPresentation(
    snapshot.ga4Analytics.status,
    snapshot.integrations.ga4MeasurementConfigured,
  );
  const youtubeAnalyticsStatus = getYoutubeAnalyticsStatusPresentation(snapshot.youtubeAnalytics.status);
  // The sentence about the deleted container belongs beside the zeros it explains, and it
  // should stop appearing once a container is sending again rather than become a stale claim.
  const ga4IsEmpty =
    snapshot.ga4Analytics.status === "connected" &&
    [snapshot.ga4Analytics.activeUsers, snapshot.ga4Analytics.sessions, snapshot.ga4Analytics.pageViews, snapshot.ga4Analytics.events, snapshot.ga4Analytics.keyEvents].every(
      (value) => value === null || value === 0,
    );

  return (
    <section className="mt-8 space-y-6" dir="rtl" aria-labelledby="traffic-revenue-heading">
      <header className="rounded-3xl border border-brand-gold/20 bg-paper-raised p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs tracking-[0.16em] text-ink-faint">GROWTH / TRAFFIC / MONETIZATION</p>
            <h2 id="traffic-revenue-heading" className="mt-2 text-2xl font-bold text-brand-gold">
              محرك الزيارات والإيرادات
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-7 text-brand-cream/55">
              مركز موحّد لمتابعة مصادر الزيارات الحقيقية وأداء المحتوى وقياس تحقيق الدخل من التقارير الفعلية.
            </p>
          </div>
          <Badge variant="outline" className="border-emerald-400/25 text-emerald-200/80">
            <Activity size={13} className="ml-1" /> قراءة تشغيلية مباشرة
          </Badge>
        </div>
        <div className="mt-5 rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-sm leading-7 text-brand-cream/85">
          الزيارات والأرباح لا تُحسب من فتح الموقع آليًا. أرقام الزيارات لن تظهر إلا بعد ربط تقارير المصدر الحقيقي. لا يستخدم هذا المحرك تحديث الصفحات أو النقرات الاصطناعية.
        </div>
      </header>

      <section className="space-y-3" aria-labelledby="growth-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="growth-heading" className="font-bold text-brand-cream">مؤشرات النمو وتحقيق الدخل</h3>
          <span className="text-xs text-ink-faint">
            آخر قراءة: {formatAdminDateTime(snapshot.generatedAt, { locale: "ar-EG-u-nu-latn" })}
          </span>
        </div>
        <StatGrid>
          <StatCard
            label="زيارات الموقع الحقيقية"
            value={null}
            note="يلزم اتصال تقارير GA4"
            period="GA4"
            tone="info"
            icon={Globe2}
          />
          <StatCard label="مقالات منشورة" value={metrics.publishedArticles} note="عدد دقيق من قاعدة البيانات" period="تراكمي" icon={Search} />
          <StatCard label="فيديوهات منشورة" value={metrics.publishedVideos} note="عدد دقيق من قاعدة البيانات" period="تراكمي" icon={Share2} />
          <StatCard label="فيديوهات بانتظار إعادة المحاولة" value={metrics.videoRetryPending} note="لها موعد إعادة محاولة مسجل" period="الآن" tone="warning" icon={Clock3} />
          <StatCard
            label="متوسط رندر الفيديو"
            value={metrics.averageRenderDurationMs7d === null ? null : Math.round(metrics.averageRenderDurationMs7d / 1000)}
            unit="ث"
            note="متوسط آخر 7 أيام UTC"
            period="٧ أيام · UTC"
            icon={Clock3}
          />
        </StatGrid>
      </section>

      <section className="space-y-3" aria-labelledby="ops-trends-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="ops-trends-heading" className="font-bold text-brand-cream">اتجاهات التشغيل — آخر 24 ساعة و7 أيام</h3>
          <span className="text-[11px] text-ink-faint">كل الفترات محسوبة بتوقيت UTC حتى {snapshot.period.end}</span>
        </div>
        <StatGrid>
          <StatCard label="طلبات فيديو خلال 24 ساعة" value={metrics.videoRequested24h} note="تاريخ إنشاء الطلب" period={OPS_PERIOD} icon={Activity} />
          <StatCard label="فيديوهات اكتملت خلال 24 ساعة" value={metrics.videoCompleted24h} note="من تاريخ آخر تحديث لطلب مكتمل" period={OPS_PERIOD} tone="positive" icon={CheckCircle2} />
          <StatCard label="طلبات فيديو خلال 7 أيام" value={metrics.videoRequested7d} note="تاريخ إنشاء الطلب" period={OPS_PERIOD} icon={Activity} />
          <StatCard label="فيديوهات اكتملت خلال 7 أيام" value={metrics.videoCompleted7d} note="من تاريخ آخر تحديث لطلب مكتمل" period={OPS_PERIOD} tone="positive" icon={CheckCircle2} />
        </StatGrid>
      </section>

      <section className="space-y-3" aria-labelledby="ga4-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="ga4-heading" className="font-bold text-brand-cream">تحليلات زيارات الموقع — Google Analytics 4</h3>
          <Badge variant="outline" className={ga4Status.connected ? "border-emerald-400/20 text-emerald-200/80" : "border-amber-300/20 text-amber-100/75"}>
            {ga4Status.label}
          </Badge>
        </div>
        {snapshot.ga4Analytics.status === "connected" ? (
          <>
            <p className="text-xs leading-5 text-brand-cream/45">آخر 28 يومًا مكتملة وفق المنطقة الزمنية لخاصية GA4؛ التحديث كل ساعة.</p>
            {ga4IsEmpty ? <Ga4NoDataNote /> : null}
            <StatGrid>
              <StatCard label="المستخدمون النشطون" value={snapshot.ga4Analytics.activeUsers} note="GA4 Data API" period={GA4_PERIOD} icon={Users} />
              <StatCard label="الجلسات" value={snapshot.ga4Analytics.sessions} note="جلسات الموقع" period={GA4_PERIOD} icon={Activity} />
              <StatCard label="مشاهدات الصفحات" value={snapshot.ga4Analytics.pageViews} note="screenPageViews" period={GA4_PERIOD} icon={Eye} />
              <StatCard
                label="معدل التفاعل"
                value={snapshot.ga4Analytics.engagementRate === null ? null : Number((snapshot.ga4Analytics.engagementRate * 100).toFixed(2))}
                unit="%"
                note="معدل الجلسات المتفاعلة"
                period={GA4_PERIOD}
                icon={BarChart3}
              />
              <StatCard label="الأحداث" value={snapshot.ga4Analytics.events} note="إجمالي الأحداث المسجلة" period={GA4_PERIOD} icon={CheckCircle2} />
              <StatCard label="الأحداث الرئيسية" value={snapshot.ga4Analytics.keyEvents} note="Key events في GA4" period={GA4_PERIOD} tone="positive" icon={CheckCircle2} />
            </StatGrid>
            <div className="grid gap-4 xl:grid-cols-2">
              <Card className="p-5">
                <h4 className="font-semibold text-brand-gold">قنوات الزيارات</h4>
                {snapshot.ga4Analytics.channels?.length ? (
                  <div className="mt-3 divide-y divide-brand-gold/10">
                    {snapshot.ga4Analytics.channels.map((channel) => (
                      <div key={channel.channel} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                        <span className="text-brand-cream/80">{channel.channel}</span>
                        <span className="tabular-nums text-brand-cream/65">{format(channel.sessions)} جلسة · {format(channel.activeUsers)} مستخدم</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="mt-3 text-xs text-brand-cream/45">لا توجد بيانات قنوات للفترة المحددة.</p>}
              </Card>
              <Card className="p-5">
                <h4 className="font-semibold text-brand-gold">أهم صفحات الدخول</h4>
                {snapshot.ga4Analytics.landingPages?.length ? (
                  <div className="mt-3 divide-y divide-brand-gold/10">
                    {snapshot.ga4Analytics.landingPages.map((page) => (
                      <div key={page.page} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                        <span className="max-w-[65%] truncate text-brand-cream/80" dir="ltr">{page.page}</span>
                        <span className="tabular-nums text-brand-cream/65">{format(page.sessions)} جلسة</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="mt-3 text-xs text-brand-cream/45">لا توجد صفحات دخول للفترة المحددة.</p>}
              </Card>
            </div>
          </>
        ) : (
          <Card className="p-5">
            <p className="text-sm leading-7 text-brand-cream/65">
              {snapshot.ga4Analytics.status === "authorization_required"
                ? "رمز GA4 لا يملك صلاحية analytics.readonly أو لا يستطيع الوصول إلى خاصية GA4. أعد التفويض بعد تفعيل Google Analytics Data API ومنح حساب Google صلاحية قراءة للخاصية."
                : snapshot.ga4Analytics.status === "not_configured"
                  ? "يلزم إعداد GOOGLE_CLIENT_ID وGOOGLE_CLIENT_SECRET وGA4_REFRESH_TOKEN وGA4_PROPERTY_ID. لا يكفي وجود Measurement ID لقراءة التقارير." + (snapshot.ga4Analytics.missingEnv?.length ? " الناقص حاليًا: " + snapshot.ga4Analytics.missingEnv.join("، ") + "." : "")
                  : "تعذر الوصول إلى تقارير GA4 حاليًا. لم يتم استبدال البيانات المفقودة بأصفار."}
            </p>
            {snapshot.ga4Analytics.failure ? (
              <p dir="ltr" className="mt-2 text-xs leading-5 text-brand-cream/45">رد Google: {snapshot.ga4Analytics.failure}</p>
            ) : null}
          </Card>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="yt-analytics-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="yt-analytics-heading" className="font-bold text-brand-cream">تحليلات قناة YouTube</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className={snapshot.integrations.youtubeAnalyticsConnected ? "border-emerald-400/20 text-emerald-200/80" : "border-amber-300/20 text-amber-100/75"}>
              {youtubeAnalyticsStatus.label}
            </Badge>
            {canManageYouTubeConnection && (snapshot.youtubeAnalytics.status === "connected" || youtubeAnalyticsStatus.canReauthorize) ? (
              <Link href="/api/admin/social/youtube/connect" className="rounded-lg border border-brand-gold/20 px-3 py-1.5 text-xs text-brand-gold hover:bg-brand-gold/10">
                {snapshot.integrations.youtubeAnalyticsConnected ? "إعادة ربط YouTube" : "ربط YouTube للنشر والتحليلات"}
              </Link>
            ) : null}
          </div>
        </div>
        <p className="text-xs leading-6 text-brand-cream/45">
          الربط يمنح ثلاث صلاحيات معًا: رفع الفيديو (youtube.upload)، وقراءة القناة (youtube.readonly)، وقراءة التقارير (yt-analytics.readonly). إعادة الربط تستبدل التوكن الحالي ولا تمسّ الطابور.
        </p>
        {snapshot.youtubeAnalytics.failure ? (
          <p dir="ltr" className="mt-2 text-xs leading-5 text-brand-cream/45">رد YouTube: {snapshot.youtubeAnalytics.failure}</p>
        ) : null}
        {snapshot.youtubeAnalytics.status === "connected" ? (
          <>
            <p className="text-xs leading-5 text-brand-cream/45">
              الفترة: {snapshot.youtubeAnalytics.startDate} إلى {snapshot.youtubeAnalytics.endDate}. تُحدّث البيانات كل ساعة.
            </p>
            <StatGrid>
              <StatCard label="مشاهدات YouTube" value={snapshot.youtubeAnalytics.views} note="تقارير مالك القناة" period={YT_PERIOD} icon={Eye} />
              <StatCard label="ساعات المشاهدة" value={snapshot.youtubeAnalytics.estimatedMinutesWatched === null ? null : Math.round(snapshot.youtubeAnalytics.estimatedMinutesWatched / 60)} unit="ساعة" note="من إجمالي دقائق المشاهدة" period={YT_PERIOD} icon={Clock3} />
              <StatCard label="متوسط مدة المشاهدة" value={snapshot.youtubeAnalytics.averageViewDurationSeconds} unit="ث" note="متوسط القناة خلال الفترة" period={YT_PERIOD} icon={Activity} />
              <StatCard label="نسبة المشاهدة المتوسطة" value={snapshot.youtubeAnalytics.averageViewPercentage} unit="%" note="متوسط نسبة الفيديو المشاهدة" period={YT_PERIOD} icon={BarChart3} />
              <StatCard label="المشتركون المكتسبون" value={snapshot.youtubeAnalytics.subscribersGained} note="خلال الفترة المحددة" period={YT_PERIOD} tone="positive" icon={Users} />
              <StatCard label="المشتركون المفقودون" value={snapshot.youtubeAnalytics.subscribersLost} note="خلال الفترة المحددة" period={YT_PERIOD} tone="warning" icon={Users} />
              <StatCard label="الإعجابات" value={snapshot.youtubeAnalytics.likes} note="تفاعل على فيديوهات القناة" period={YT_PERIOD} tone="positive" icon={CheckCircle2} />
              <StatCard label="المشاركات" value={snapshot.youtubeAnalytics.shares} note="مشاركة فيديوهات القناة" period={YT_PERIOD} icon={Share2} />
            </StatGrid>
            {snapshot.youtubeAnalytics.trafficSources ? (
              <Card className="p-5">
                <h4 className="font-semibold text-brand-gold">مصادر الزيارات إلى فيديوهات القناة</h4>
                {snapshot.youtubeAnalytics.trafficSources.length ? (
                  <div className="mt-3 divide-y divide-brand-gold/10">
                    {snapshot.youtubeAnalytics.trafficSources.map((source) => (
                      <div key={source.source} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                        <span className="text-brand-cream/80">{source.source}</span>
                        <span className="tabular-nums text-brand-cream/65">{format(source.views)} مشاهدة · {format(source.watchMinutes === null ? null : Math.round(source.watchMinutes / 60))} ساعة مشاهدة</span>
                      </div>
                    ))}
                  </div>
                ) : <p className="mt-3 text-xs text-brand-cream/45">لم تُرجع المنصة مصادر زيارات لهذه الفترة.</p>}
              </Card>
            ) : null}
          </>
        ) : (
          <Card className="p-5">
            <p className="text-sm leading-7 text-brand-cream/65">
              {snapshot.youtubeAnalytics.message || youtubeAnalyticsStatus.description}
            </p>
          </Card>
        )}
      </section>

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-bold text-brand-gold">حالة مصادر البيانات</h3>
          <Badge variant="outline">التكاملات</Badge>
        </div>
        {/* Every source this panel reads, in one list. It used to show GA4 alone under a
            plural heading, inside a two-column grid, so half the row was empty and the
            YouTube source it also reads was missing from its own status list. */}
        <div className="mt-4 divide-y divide-brand-gold/10">
          <div className="flex items-start justify-between gap-3 py-3">
            <div>
              <p className="font-semibold text-brand-cream">Google Analytics 4</p>
              <p className="mt-1 text-xs leading-5 text-brand-cream/45">{ga4Status.measurementDescription}</p>
              <p className="mt-1 text-xs leading-5 text-brand-cream/45">{ga4Status.description}</p>
            </div>
            <Badge variant="outline" className={"shrink-0 " + (ga4Status.connected ? "border-emerald-400/20 text-emerald-200/80" : "border-amber-300/20 text-amber-100/75")}>{ga4Status.label}</Badge>
          </div>
          <div className="flex items-start justify-between gap-3 py-3">
            <div>
              <p className="font-semibold text-brand-cream">YouTube Analytics</p>
              <p className="mt-1 text-xs leading-5 text-brand-cream/45">
                {snapshot.integrations.youtubeAnalyticsConnected
                  ? "يقرأ التقارير بتوكن مالك القناة عبر yt-analytics.readonly."
                  : "غير مربوط: لا تُقرأ تقارير القناة حتى يكتمل التفويض."}
              </p>
              <p className="mt-1 text-xs leading-5 text-brand-cream/45">{youtubeAnalyticsStatus.description}</p>
            </div>
            <Badge variant="outline" className={"shrink-0 " + (snapshot.integrations.youtubeAnalyticsConnected ? "border-emerald-400/20 text-emerald-200/80" : "border-amber-300/20 text-amber-100/75")}>{youtubeAnalyticsStatus.label}</Badge>
          </div>
        </div>
        {snapshot.unavailable.length > 0 ? (
          <p role="status" className="mt-3 text-xs leading-6 text-amber-100/65">
            تعذر قراءة: {snapshot.unavailable.join("، ")}. عُرضت كبيانات غير متاحة بدلًا من أصفار غير مؤكدة.
          </p>
        ) : null}
      </Card>

      <Card className="p-5">
        <h3 className="font-bold text-brand-gold">مراكز التشغيل الحالية</h3>
        <p className="mt-1 text-xs leading-6 text-brand-cream/45">
          إعادة استخدام الأنظمة الموجودة بدل تشغيل مجدولات متعارضة أو إنشاء طوابير مكررة.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Link href="/admin/memory" className="flex items-center justify-between gap-3 rounded-xl border border-brand-gold/10 p-3 text-sm text-brand-cream/80 transition hover:border-brand-gold/30 hover:bg-brand-gold/5">
            ذاكرة الوسائط <ArrowUpLeft size={16} className="text-brand-gold" />
          </Link>
          <Link href="/admin/seo" className="flex items-center justify-between gap-3 rounded-xl border border-brand-gold/10 p-3 text-sm text-brand-cream/80 transition hover:border-brand-gold/30 hover:bg-brand-gold/5">
            إعدادات SEO <ArrowUpLeft size={16} className="text-brand-gold" />
          </Link>
          <Link href="/admin/automation" className="flex items-center justify-between gap-3 rounded-xl border border-brand-gold/10 p-3 text-sm text-brand-cream/80 transition hover:border-brand-gold/30 hover:bg-brand-gold/5">
            مركز الأتمتة <ArrowUpLeft size={16} className="text-brand-gold" />
          </Link>
        </div>
      </Card>
    </section>
  );
}
