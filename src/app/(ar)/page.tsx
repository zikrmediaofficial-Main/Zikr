import { t } from "@/lib/i18n/messages";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { HomeHeroArt } from '@/features/home/components/home-hero-art';
import { getRequestLocale } from '@/lib/i18n/server';
import { Container } from '@/components/ui/container';
import { getSiteSetting, getSectionVisibility, getSectionDisplayOrder } from '@/features/site-content/services/site-content';
import { getArticles } from '@/features/articles/services/articles';
import { FeaturedVideos } from '@/features/home/components/featured-videos';
import { HomeInteractive } from '@/features/home/components/home-interactive';
import { SITE_CATALOG, CATALOG_ITEMS, getCatalogItemKey } from '@/lib/navigation/catalog';
import { CARD_TONE_CLASSES, ICON_TONE_CLASSES, toneForGroup } from '@/lib/navigation/tone';
import { resolveIcon as resolveCatalogIcon } from '@/components/ui/icon-registry';
import type { LucideIcon } from 'lucide-react';
import AndroidReleaseCard from '@/components/platform/android-release-card';
import { DualDate } from '@/components/ui/dual-date';

import { withTimeout } from "@/lib/with-timeout";
export const metadata: import("next").Metadata = { alternates: { canonical: "/" } };

// Fully static: prerendered at build time and served straight from the deployed
// assets. An ISR page (revalidate > 0) needs a writable cache at runtime, and on
// the free plan the KV write quota is 1,000 a day, so an ISR page silently falls
// back to rendering on the Worker for every request.
export const dynamic = "force-static";
export const revalidate = false;

// Two of the daily tools sit behind the login gate: /wird and /memorization both
// answer 307 to the canonical /auth/login. Next prefetches every visible link, so
// a public page was issuing an RSC fetch for a protected route, following the
// redirect to the canonical origin, and having it blocked by the CSP's
// connect-src. The fetch never settled, so the homepage never reached network
// idle: the deploy net's headless read waited out its timeout and then measured
// whatever state it happened to catch, which is why the same build read 8 below
// the floor in one run and 13 in another. Prefetching a redirect is also just
// wasted work for a reader on a slow connection.
const AUTH_GATED_PATHS = new Set(['/wird', '/memorization']);
const prefetchFor = (href: string) => (AUTH_GATED_PATHS.has(href) ? false : undefined);

const DAILY_TOOLS = [
  { href: '/wird', ar: 'الورد اليومي', en: 'Daily Wird', icon: 'Sun', text: 'خطة بسيطة للقراءة والذكر والاستمرارية.', textEn: 'Build a steady reading and remembrance routine.' },
  { href: '/qibla', ar: 'القبلة', en: 'Qibla', icon: 'Navigation', text: 'حدد اتجاه القبلة من جهازك.', textEn: 'Find the Qibla direction using your device.' },
  { href: '/memorization', ar: 'الحفظ', en: 'Memorization', icon: 'Brain', text: 'قسّم الحفظ والمراجعة إلى جلسات قابلة للمتابعة.', textEn: 'Organize memorization and revision into trackable sessions.' },
  { href: '/tasbeeh', ar: 'التسبيح', en: 'Tasbeeh', icon: 'CircleDot', text: 'عداد بسيط للذكر مع حفظ التقدم على جهازك.', textEn: 'A simple remembrance counter that keeps your progress on this device.' },
  { href: '/offline-library', ar: 'المكتبة بلا إنترنت', en: 'Offline Library', icon: 'Download', text: 'ارجع للمحتوى المحفوظ عند ضعف الاتصال.', textEn: 'Return to saved resources when your connection is limited.' },
] as const;

const GUIDED_PATHS = [
  {
    href: '/quran',
    ar: 'ابدأ بالقرآن',
    en: 'Start with Quran',
    textAr: 'اقرأ أو استمع ثم افتح التفسير عند الحاجة، بدون تشتيت بين أكثر من مسار.',
    textEn: 'Read or listen, then open tafsir when you need context without losing the flow.',
    icon: 'BookOpen',
  },
  {
    href: '/adhkar',
    ar: 'ثبّت وردك اليومي',
    en: 'Build a daily practice',
    textAr: 'اجعل أذكار الصباح والمساء والورد اليومي نقطة ثابتة في يومك.',
    textEn: 'Make morning, evening adhkar and your daily wird part of a consistent routine.',
    icon: 'Sparkles',
  },
  {
    href: '/memorization',
    ar: 'ابنِ خطة حفظ',
    en: 'Build a memorization plan',
    textAr: 'قسّم الحفظ والمراجعة إلى جلسات قصيرة يمكن متابعتها وتطويرها.',
    textEn: 'Break memorization and review into short sessions you can track and improve.',
    icon: 'Brain',
  },
] as const;

function safeSocialUrl(value: string | null | undefined, allowedHosts: readonly string[]): string | null {
  if (!value?.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== 'https:' || !allowedHosts.some((allowed) => host === allowed || host.endsWith('.' + allowed))) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function resolveIcon(name: string): LucideIcon {
  return resolveCatalogIcon(name);
}


const dailyVerse = 'إِنَّ هَٰذَا الْقُرْآنَ يَهْدِي لِلَّتِي هِيَ أَقْوَمُ';

export default async function HomePage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === 'en';
  const dir = isEnglish ? 'ltr' : 'rtl';
  const [homepageSetting, socialSetting, sectionVisibility, sectionOrder] = await Promise.all([
    withTimeout(getSiteSetting('homepage'), null),
    withTimeout(getSiteSetting('social'), null),
    withTimeout(getSectionVisibility(), {}),
    withTimeout(getSectionDisplayOrder(), []),
  ]);
  const isSectionVisible = (href: string) => sectionVisibility[getCatalogItemKey(href)] !== false;
  const orderIndex = new Map(sectionOrder.map((key, index) => [key, index]));
  const bySectionOrder = <T extends { href: string }>(items: T[]) => [...items].sort((a, b) => (orderIndex.get(getCatalogItemKey(a.href)) ?? Number.MAX_SAFE_INTEGER) - (orderIndex.get(getCatalogItemKey(b.href)) ?? Number.MAX_SAFE_INTEGER));
  const socialChannels = [
    {
      key: 'facebook',
      label: 'Facebook',
      url: safeSocialUrl(socialSetting?.facebookPageUrl, ['facebook.com']),
      descriptionAr: 'تابع المنشورات والتحديثات اليومية.',
      descriptionEn: 'Follow daily posts and updates.',
    },
    {
      key: 'youtube',
      label: 'YouTube',
      url: safeSocialUrl(socialSetting?.youtubeChannelUrl, ['youtube.com', 'youtu.be']),
      descriptionAr: 'شاهد الفيديوهات والتلاوات والمحتوى المرئي.',
      descriptionEn: 'Watch videos, recitations and visual content.',
    },
    {
      key: 'instagram',
      label: 'Instagram',
      url: safeSocialUrl(socialSetting?.instagramUrl, ['instagram.com']),
      descriptionAr: 'تابع الصور والمقاطع القصيرة.',
      descriptionEn: 'Follow photos and short-form updates.',
    },
    {
      key: 'x',
      label: 'X',
      url: safeSocialUrl(socialSetting?.xUrl ?? socialSetting?.twitterUrl, ['x.com', 'twitter.com']),
      descriptionAr: 'تابع الأخبار والتنبيهات المختصرة.',
      descriptionEn: 'Follow short updates and announcements.',
    },
  ].filter((channel): channel is typeof channel & { url: string } => Boolean(channel.url));
  const showPrayerTimes = homepageSetting?.showPrayerTimes !== false && isSectionVisible('/prayer-times');
  const showQuickStart = homepageSetting?.showQuickStart !== false;
  const showJourneys = homepageSetting?.showJourneys !== false;
  const showGuidedPaths = homepageSetting?.showGuidedPaths !== false;
  const showEditorialLibrary = homepageSetting?.showEditorialLibrary !== false && isSectionVisible('/articles');
  const showDailyTools = homepageSetting?.showDailyTools !== false;
  const showDailyVerse = homepageSetting?.showDailyVerse !== false && isSectionVisible('/quran');
  const showFeaturedVideos = isSectionVisible('/videos');
  const homeTitle =
    !isEnglish && homepageSetting?.title?.trim()
      ? homepageSetting.title.trim()
      : 'ذِكرٌ';
  const homeBody =
    !isEnglish && homepageSetting?.body?.trim()
      ? homepageSetting.body.trim()
      : t(locale, "page.page.a-focused-islamic-knowledge-and-worship-pl");

  const visibleDailyTools = bySectionOrder(DAILY_TOOLS.filter((item) => isSectionVisible(item.href)));
  const visibleGuidedPaths = bySectionOrder(GUIDED_PATHS.filter((item) => isSectionVisible(item.href)));

  // The public catalog is the same source used by navigation and admin visibility controls.
  const visibleGroups = SITE_CATALOG
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) => isSectionVisible(item.href))
        .sort((a, b) => (orderIndex.get(getCatalogItemKey(a.href)) ?? Number.MAX_SAFE_INTEGER) - (orderIndex.get(getCatalogItemKey(b.href)) ?? Number.MAX_SAFE_INTEGER)),
    }))
    .filter((group) => group.items.length > 0)
    .sort((a, b) => {
      const aOrder = Math.min(...a.items.map((item) => orderIndex.get(getCatalogItemKey(item.href)) ?? Number.MAX_SAFE_INTEGER));
      const bOrder = Math.min(...b.items.map((item) => orderIndex.get(getCatalogItemKey(item.href)) ?? Number.MAX_SAFE_INTEGER));
      return aOrder - bOrder;
    });

  const articles = await withTimeout(getArticles(undefined, 9), []);

  return (
    <div className="min-h-screen overflow-x-hidden bg-brand-emeraldDeep text-brand-cream">
      <section
        className="relative overflow-hidden border-b border-brand-gold/15 bg-[radial-gradient(circle_at_50%_6%,rgba(199,168,107,0.30),transparent_38%),radial-gradient(circle_at_10%_46%,rgba(14,75,69,0.10),transparent_30%),linear-gradient(180deg,#fdfaf2_0%,#f8f2e4_55%,#fbf7ef_100%)]"
        aria-label={t(locale, "page.page.home-page")}
      >
        <Container className="relative z-10 pb-8 pt-8 sm:pb-12 sm:pt-12">
          <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1.08fr)_minmax(300px,0.92fr)]" dir={dir}>
            <div className="w-full min-w-0 text-center lg:text-right">
            <p className="text-xs font-semibold tracking-[0.22em] text-brand-gold/50">
              {t(locale, "page.page.zikr-platform")}
            </p>
            <div
              className="mx-auto my-4 h-px w-28 bg-gradient-to-r from-transparent via-brand-gold/45 to-transparent"
              aria-hidden="true"
            />
            <h1
              className="text-5xl font-bold text-brand-gold sm:text-7xl"
              style={{ fontFamily: 'var(--font-amiri), var(--font-noto-arabic)' }}
            >
              {homeTitle}
            </h1>
            <p
              className="mx-auto mt-4 w-full min-w-0 max-w-3xl break-words text-base leading-8 text-brand-cream/65 sm:text-lg"
              style={{ fontFamily: 'var(--font-amiri), var(--font-noto-arabic)' }}
            >
              {homeBody}
            </p>
            <DualDate locale={isEnglish ? 'en' : 'ar'} className="mt-6" />
            <form action="/search" method="get" role="search" className="mx-auto mt-7 w-full min-w-0 max-w-3xl" dir={dir}>
              <label htmlFor="home-search" className="sr-only">
                {t(locale, "page.page.search-zikr")}
              </label>
              <div className="flex gap-2 rounded-2xl border border-brand-gold/20 bg-black/20 p-1.5 shadow-[0_14px_50px_rgba(0,0,0,0.16)]">
                <input
                  id="home-search"
                  name="q"
                  type="search"
                  placeholder={t(locale, "page.page.search-quran-hadith-stories")}
                  className="min-w-0 flex-1 rounded-xl bg-transparent px-4 py-3 text-sm text-brand-cream outline-none placeholder:text-brand-cream/35"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-xl bg-brand-gold px-5 py-3 text-sm font-bold text-brand-emeraldDeep transition hover:bg-brand-goldSoft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
                >
                  {t(locale, "page.page.search")}
                </button>
              </div>
            </form>
            <div className="mt-5 flex w-full min-w-0 flex-col items-stretch justify-center gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Link href="/sections" className="inline-flex w-full max-w-full justify-center break-words rounded-xl bg-brand-gold px-5 py-3 text-center text-sm font-bold text-brand-emeraldDeep shadow-lg shadow-black/15 transition hover:bg-brand-goldSoft sm:w-auto">
                {t(locale, "page.page.explore-all-sections")}
              </Link>
              <Link href="/wird" prefetch={false} className="inline-flex w-full max-w-full justify-center break-words rounded-xl border border-brand-gold/30 bg-black/15 px-5 py-3 text-center text-sm font-semibold text-brand-cream transition hover:border-brand-gold/60 hover:text-brand-gold sm:w-auto">
                {t(locale, "page.page.start-a-daily-routine")}
              </Link>
            </div>
            <div className="mt-5 flex w-full min-w-0 flex-wrap justify-center gap-2 text-[11px] text-brand-cream/50 lg:justify-start">
              {[t(locale, "page.page.quran-and-verified-references"), t(locale, "page.page.reading-audio-and-daily-tools"), t(locale, "page.page.a-focused-kids-experience")].map((item) => (
                <span key={item} className="rounded-full border border-brand-gold/10 bg-black/15 px-3 py-1.5">{item}</span>
              ))}
            </div>
            </div>
            <div className="relative mx-auto w-full min-w-0 max-w-[320px] sm:max-w-[380px] lg:max-w-[440px]">
              <div
                aria-hidden="true"
                className="on-dark relative aspect-[9/10] overflow-hidden rounded-[2rem] border border-brand-gold/20 bg-[#0b251d] shadow-[0_28px_90px_rgba(18,33,28,.22)]"
              >
                {/* A real image element (not a CSS background) so the browser discovers and
                    prioritises the largest visual immediately; dimensions are fixed
                    by the aspect-ratio box, so there is no layout shift. */}
                <HomeHeroArt />
                <div className="absolute inset-0" style={{ backgroundImage: "linear-gradient(180deg,rgba(4,18,13,.02),rgba(4,18,13,.4))" }} />
              </div>
              <div className="on-dark absolute inset-x-4 bottom-4 rounded-2xl border border-brand-gold/25 bg-[#061610]/85 p-4 shadow-xl backdrop-blur-sm sm:inset-x-6 sm:bottom-6">
                <p className="text-[10px] font-semibold tracking-[0.2em] text-brand-gold/60">{t(locale, "page.page.a-calmer-way-to-learn")}</p>
                <p className="mt-2 break-words text-lg font-bold leading-8 text-brand-cream sm:text-xl">{t(locale, "page.page.read-listen-reflect-and-keep-your-daily-pr")}</p>
                <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-brand-cream/70">
                  <span className="rounded-full border border-brand-gold/20 px-3 py-1.5">{t(locale, "page.page.quran")}</span>
                  <span className="rounded-full border border-brand-gold/20 px-3 py-1.5">{t(locale, "page.page.knowledge")}</span>
                  <span className="rounded-full border border-brand-gold/20 px-3 py-1.5">{t(locale, "page.page.daily-practice")}</span>
                </div>
              </div>
              <div className="on-dark absolute -top-3 left-5 rounded-xl border border-brand-gold/25 bg-[#0b2b22]/95 px-4 py-2 text-xs font-semibold text-brand-gold shadow-lg sm:left-8">{t(locale, "page.page.explore-at-your-own-pace")}</div>
            </div>
          </div>
        </Container>
      </section>

      <section className="border-b border-brand-gold/10 px-3 py-7 sm:px-4 sm:py-9">
        <Container className="max-w-5xl">
          <AndroidReleaseCard />
        </Container>
      </section>

      <main>
        <section hidden={!showDailyVerse} className="bg-[radial-gradient(circle_at_50%_10%,rgba(199,168,107,0.08),transparent_44%)] px-3 py-10 sm:px-4 sm:py-14" aria-labelledby="verse-heading">
          <Container className="mx-auto max-w-4xl text-center">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-gold/45">
              {t(locale, "page.page.daily-reflection")}
            </p>
            <h2 id="verse-heading" className="mt-2 text-2xl font-bold text-brand-gold">
              {t(locale, "page.page.a-verse-to-keep-close")}
            </h2>
            <blockquote className="mt-6 rounded-3xl border border-brand-gold/12 bg-black/15 p-6 sm:p-10" dir="rtl">
              <p className="text-xl font-bold leading-loose text-brand-cream sm:text-3xl" style={{ fontFamily: 'var(--font-amiri)' }}>
                “{dailyVerse}”
              </p>
              <cite className="mt-4 block text-sm not-italic text-brand-gold/55">
                Surah Al-Isra — Verse 9
              </cite>
            </blockquote>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link href="/quran" className="rounded-xl bg-brand-gold px-6 py-3 text-sm font-bold text-brand-emeraldDeep hover:bg-brand-goldSoft">
                {t(locale, "page.page.read-quran")}
              </Link>
              <Link href="/adhkar" className="rounded-xl border border-brand-gold/25 px-6 py-3 text-sm text-brand-cream/75 hover:border-brand-gold hover:text-brand-gold">
                {t(locale, "page.page.open-adhkar")}
              </Link>
            </div>
          </Container>
        </section>

        <section
          className="border-b border-brand-gold/10 px-3 py-8 sm:px-4 sm:py-10"
          aria-labelledby="quick-start-heading"
          hidden={!showQuickStart || visibleGroups.length === 0}
        >
          <Container>
            <div className="mb-5 flex flex-col items-start gap-3 sm:flex-row sm:items-end sm:justify-between" dir={dir}>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-gold/45">
                  {t(locale, "page.page.the-seven-sections")}
                </p>
                <h2 id="quick-start-heading" className="mt-2 text-2xl font-bold text-brand-gold">
                  {t(locale, "page.page.seven-sections-each-with-its-own-path")}
                </h2>
              </div>
              <Link href="/sections" className="shrink-0 text-sm text-brand-gold/65 hover:text-brand-gold">
                {t(locale, "page.page.all-sections")}
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {visibleGroups.map((group) => {
                const GroupIcon = resolveCatalogIcon(group.icon);
                return (
                  <Link
                    key={group.id}
                    href={`/sections#${group.id}`}
                    className="group flex min-h-40 flex-col rounded-2xl border border-brand-gold/25 bg-white/65 p-4 shadow-[0_10px_28px_rgba(14,75,69,0.07)] transition hover:border-brand-gold/55 hover:bg-white/85"
                    dir={dir}
                  >
                    <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-brand-gold/30 bg-brand-gold/10 text-[#8a6828]">
                      <GroupIcon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <h3 className="mt-3 font-bold text-brand-emeraldDeep group-hover:text-[#8a6828]">
                      {isEnglish ? group.en : group.ar}
                    </h3>
                    <p className="mt-1 text-[11px] leading-5 text-brand-emeraldDeep/65">
                      {isEnglish ? group.descriptionEn : group.descriptionAr}
                    </p>
                    <span className="mt-auto pt-2 text-[11px] font-semibold text-[#8a6828]">
                      {group.items.length} {t(locale, "page.page.paths")}
                    </span>
                  </Link>
                );
              })}
            </div>
          </Container>
        </section>

        <section className="border-b border-brand-gold/10 px-3 py-6 sm:px-4 sm:py-8" aria-label={t(locale, "page.page.local-time-and-prayer-times")}>
          <Container>
            <HomeInteractive locale={locale} showPrayerTimes={showPrayerTimes} />
          </Container>
        </section>

        <section className="border-b border-brand-gold/10 px-3 py-7 sm:px-4 sm:py-9" aria-labelledby="seasons-heading">
          <Container>
            <div className="flex flex-wrap items-end justify-between gap-4" dir={dir}>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-gold/45">{t(locale, "page.page.seasons")}</p>
                <h2 id="seasons-heading" className="mt-2 text-2xl font-bold text-brand-gold">{t(locale, "page.page.ramadan-and-the-islamic-occasions")}</h2>
                <p className="mt-2 max-w-2xl text-sm leading-7 text-brand-cream/55">{t(locale, "page.page.dates-for-ramadan-the-last-ten-nights-layl")}</p>
              </div>
              <Link href="/sections#seasons" className="text-sm text-brand-gold/65 hover:text-brand-gold">{t(locale, "page.page.all-sections")}</Link>
            </div>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {[
                { href: '/ramadan', icon: 'MoonStar', ar: 'رمضان', en: 'Ramadan', textAr: 'العشر الأواخر وليلة القدر وعيد الفطر بمواعيدها.', textEn: 'The last ten nights, Laylat al-Qadr and Eid al-Fitr with their dates.' },
                { href: '/occasions', icon: 'CalendarDays', ar: 'المناسبات والأعياد', en: 'Occasions and Eids', textAr: 'المناسبات الإسلامية والأعياد المصرية القادمة.', textEn: 'Upcoming Islamic occasions and Egyptian holidays.' },
              ].map((season) => {
                const SeasonIcon = resolveIcon(season.icon);
                return (
                  <Link
                    key={season.href}
                    href={season.href}
                    className="group flex min-h-24 items-start gap-4 rounded-2xl border border-brand-gold/15 bg-gradient-to-br from-white/[.035] to-black/25 p-4 transition hover:-translate-y-0.5 hover:border-brand-gold/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
                    dir={dir}
                  >
                    <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-gold/15 bg-brand-gold/5 text-brand-gold" aria-hidden="true"><SeasonIcon className="h-6 w-6" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-brand-cream group-hover:text-brand-gold">{isEnglish ? season.en : season.ar}</span>
                      <span className="mt-1 block text-[12px] leading-6 text-brand-cream/45">{isEnglish ? season.textEn : season.textAr}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </Container>
        </section>

        {showFeaturedVideos ? <FeaturedVideos isEnglish={isEnglish} dir={dir} /> : null}

        <section
          className="cv-auto border-b border-brand-gold/10 px-3 py-9 sm:px-4 sm:py-12"
          aria-labelledby="journeys-heading"
          hidden={!showJourneys || visibleGroups.length === 0}
        >
          <Container>
            <div dir={dir}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-gold/45">
                {t(locale, "page.page.organized-journeys")}
              </p>
              <h2 id="journeys-heading" className="mt-2 text-2xl font-bold text-brand-gold">
                {t(locale, "page.page.choose-a-subject-not-a-pile-of-links")}
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-7 text-brand-cream/55">
                {t(locale, "page.page.all-eight-main-groups-are-visible-here-ope")}
              </p>
            </div>

            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              {visibleGroups.map(group => (
                <article
                  key={group.id}
                  className={"rounded-3xl border p-5 shadow-[0_18px_60px_rgba(0,0,0,0.14)] transition duration-200 hover:-translate-y-0.5 sm:p-6 " + CARD_TONE_CLASSES[toneForGroup(group.id)]}
                  dir={dir}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      {(() => {
                        const GroupIcon = resolveIcon(group.icon);
                        return <span className={"inline-flex h-11 w-11 items-center justify-center rounded-xl border " + ICON_TONE_CLASSES[toneForGroup(group.id)]} aria-hidden="true"><GroupIcon className="h-6 w-6" /></span>;
                      })()}
                      <h3 className="mt-3 text-xl font-bold text-brand-gold">
                        {isEnglish ? group.en : group.ar}
                      </h3>
                      <p className="mt-2 text-sm leading-7 text-brand-cream/55">
                        {isEnglish ? group.descriptionEn : group.descriptionAr}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <span className="rounded-full border border-brand-cream/10 px-2.5 py-1 text-[11px] text-brand-cream/55">
                        {group.items.length} {t(locale, "page.page.paths")}
                      </span>
                      <Link
                        href={'/sections#' + group.id}
                        className="rounded-xl border border-brand-gold/20 px-3 py-2 text-xs text-brand-gold/70 hover:border-brand-gold/40 hover:text-brand-gold"
                      >
                        {t(locale, "page.page.explore")}
                      </Link>
                    </div>
                  </div>
                  <div className="mt-5 grid gap-2 sm:grid-cols-3">
                    {group.items.slice(0, 3).map(item => (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="rounded-2xl border border-brand-gold/10 bg-black/15 p-3 hover:border-brand-gold/30"
                      >
                        <div className="flex items-center gap-2">
                          {(() => {
                            const ItemIcon = resolveIcon(item.icon);
                            return <ItemIcon className="h-4 w-4 shrink-0 text-brand-gold/80" aria-hidden="true" />;
                          })()}
                          <p className="text-sm font-bold text-brand-cream">{isEnglish ? item.en : item.ar}</p>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-brand-cream/45">
                          {isEnglish ? item.descriptionEn : item.descriptionAr}
                        </p>
                      </Link>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          </Container>
        </section>


        <section
          className="cv-auto border-b border-brand-gold/10 bg-brand-emerald/6 px-3 py-9 sm:px-4 sm:py-12"
          aria-labelledby="guided-heading"
          hidden={!showGuidedPaths || visibleGuidedPaths.length === 0}
        >
          <Container>
            <div className="flex items-end justify-between gap-4" dir={dir}>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-gold/55">
                  {t(locale, "page.page.guided-starts")}
                </p>
                <h2 id="guided-heading" className="mt-2 text-2xl font-bold text-brand-gold">
                  {t(locale, "page.page.choose-the-next-step-that-fits-you")}
                </h2>
              </div>
              <Link href="/platform" className="text-sm text-brand-gold/70 transition hover:text-brand-gold">
                {t(locale, "page.page.how-zikr-works")}
              </Link>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-3">
              {visibleGuidedPaths.map(path => (
                <Link
                  key={path.href}
                  href={path.href}
                  className="group rounded-3xl border border-brand-gold/13 bg-black/12 p-5 transition hover:-translate-y-0.5 hover:border-brand-gold/35"
                  dir={dir}
                >
                  {(() => {
                    const PathIcon = resolveIcon(path.icon);
                    return <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-brand-gold/15 bg-brand-gold/5 text-brand-gold" aria-hidden="true"><PathIcon className="h-6 w-6" /></span>;
                  })()}
                  <h3 className="mt-4 text-lg font-bold text-brand-cream group-hover:text-brand-gold">
                    {isEnglish ? path.en : path.ar}
                  </h3>
                  <p className="mt-2 text-sm leading-7 text-brand-cream/55">
                    {isEnglish ? path.textEn : path.textAr}
                  </p>
                  <span className="mt-4 inline-block text-xs font-semibold text-brand-gold/65">
                    {t(locale, "page.page.open-path")}
                  </span>
                </Link>
              ))}
            </div>
          </Container>
        </section>

        <section
          className="cv-auto border-b border-brand-gold/10 bg-[#0a332b]/45 px-3 py-9 sm:px-4 sm:py-12"
          aria-labelledby="editorial-heading"
          hidden={!showEditorialLibrary}
          style={{ contentVisibility: 'auto', containIntrinsicSize: '0 560px' }}
        >
          <Container>
            <div className="flex items-end justify-between gap-4" dir={dir}>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-gold/45">
                  {t(locale, "page.page.editorial-library")}
                </p>
                <h2 id="editorial-heading" className="mt-2 text-2xl font-bold text-brand-gold">
                  {t(locale, "page.page.new-material-to-read-and-revisit")}
                </h2>
              </div>
              <Link href="/articles" className="text-sm text-brand-gold/65 hover:text-brand-gold">
                {t(locale, "page.page.open-library")}
              </Link>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {articles.slice(0, 9).map(article => (
                <Link
                  key={article.slug}
                  href={'/articles/' + article.slug}
                  className="group rounded-2xl border border-brand-gold/12 bg-black/15 p-5 hover:border-brand-gold/35"
                  dir={dir}
                >
                  <span className="text-[10px] uppercase tracking-[0.16em] text-brand-gold/45">
                    ZIKR EDITORIAL
                  </span>
                  <h3 className="mt-3 line-clamp-2 text-lg font-bold text-brand-cream group-hover:text-brand-gold">
                    {article.title}
                  </h3>
                  <p className="mt-2 line-clamp-3 text-sm leading-7 text-brand-cream/50">
                    {article.summary}
                  </p>
                  <span className="mt-4 inline-block text-xs text-brand-gold/60">
                    {t(locale, "page.page.read-article")}
                  </span>
                </Link>
              ))}
            </div>
          </Container>
        </section>

        <section
          className="cv-auto border-b border-brand-gold/10 bg-[#071d18]/70 px-3 py-9 sm:px-4 sm:py-12"
          aria-labelledby="social-heading"
          hidden={!isSectionVisible('/videos')}
        >
          <Container>
            <div className="flex flex-wrap items-end justify-between gap-4" dir={dir}>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-gold/50">
                  {t(locale, "page.page.stay-connected")}
                </p>
                <h2 id="social-heading" className="mt-2 text-2xl font-bold text-brand-gold">
                  {t(locale, "page.page.follow-zikr-beyond-the-website")}
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-7 text-brand-cream/55">
                  {t(locale, "page.page.choose-an-official-channel-or-open-the-med")}
                </p>
              </div>
              <Link href="/videos" className="rounded-xl border border-brand-gold/25 px-4 py-2.5 text-sm font-semibold text-brand-gold transition hover:bg-brand-gold/10">
                {t(locale, "page.page.open-media-hub")}
              </Link>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {socialChannels.map((channel) => (
                <a
                  key={channel.key}
                  href={channel.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex min-h-32 flex-col justify-between rounded-2xl border border-brand-gold/15 bg-black/20 p-4 transition hover:-translate-y-0.5 hover:border-brand-gold/40 hover:bg-brand-gold/[.04]"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-base font-bold text-brand-cream group-hover:text-brand-gold">{channel.label}</span>
                    <span className="rounded-full border border-brand-gold/20 px-2 py-1 text-[10px] text-brand-gold/60">{t(locale, "page.page.official")}</span>
                  </span>
                  <span className="mt-4 text-xs leading-6 text-brand-cream/50">
                    {isEnglish ? channel.descriptionEn : channel.descriptionAr}
                  </span>
                  <span className="mt-3 text-xs font-semibold text-brand-gold/75">
                    {t(locale, "page.page.open-channel")}
                  </span>
                </a>
              ))}
              {!socialChannels.length ? (
                <Link href="/videos" className="col-span-2 rounded-2xl border border-brand-gold/15 bg-black/20 p-5 text-sm leading-7 text-brand-cream/65 transition hover:border-brand-gold/40 lg:col-span-4">
                  {t(locale, "page.page.browse-zikr-videos-and-media")}
                </Link>
              ) : null}
            </div>
          </Container>
        </section>

        <section
          className="cv-auto border-b border-brand-gold/10 bg-brand-emerald/10 px-3 py-9 sm:px-4 sm:py-12"
          aria-labelledby="tools-heading"
          hidden={!showDailyTools || visibleDailyTools.length === 0}
          style={{ contentVisibility: 'auto', containIntrinsicSize: '0 420px' }}
        >
          <Container>
            <div dir={dir}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-brand-gold/45">
                {t(locale, "page.page.daily-tools")}
              </p>
              <h2 id="tools-heading" className="mt-2 text-2xl font-bold text-brand-gold">
                {t(locale, "page.page.useful-utilities-without-clutter")}
              </h2>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
              {visibleDailyTools.map(tool => (
                <Link
                  key={tool.href}
                  href={tool.href}
                  prefetch={prefetchFor(tool.href)}
                  className="rounded-2xl border border-brand-gold/12 bg-black/15 p-4 hover:border-brand-gold/35"
                  dir={dir}
                >
                  {(() => {
                    const ToolIcon = resolveIcon(tool.icon);
                    return <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-brand-gold/15 bg-brand-gold/5 text-brand-gold" aria-hidden="true"><ToolIcon className="h-5 w-5" /></span>;
                  })()}
                  <h3 className="mt-3 font-bold text-brand-gold">{isEnglish ? tool.en : tool.ar}</h3>
                  <p className="mt-2 text-xs leading-6 text-brand-cream/50">{isEnglish ? tool.textEn : tool.text}</p>
                </Link>
              ))}
            </div>
            <p className="mt-5 text-xs leading-6 text-brand-cream/35" dir={dir}>
              {t(locale, "page.page.the-homepage-deliberately-avoids-repeating")}
              {' · '}
              {CATALOG_ITEMS.length} {t(locale, "page.page.organized-paths")}
            </p>
          </Container>
        </section>

      </main>
    </div>
  );
}
