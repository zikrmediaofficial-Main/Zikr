import { t } from "@/lib/i18n/messages";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import Image from 'next/image';
import { getRequestLocale } from '@/lib/i18n/server';
import { Container } from '@/components/ui/container';
import { getSiteSetting, getSectionVisibility, getSectionDisplayOrder } from '@/features/site-content/services/site-content';
import { getArticles } from '@/features/articles/services/articles';
import { FeaturedVideos } from '@/features/home/components/featured-videos';
import { HomeInteractive, HomeEssentials } from '@/features/home/components/home-interactive';
import { HomePersonal } from '@/features/home/components/home-personal';
import { CARD_PAPER, CARD_DARK, CHIP } from '@/features/home/components/card-grammar';
import { SITE_CATALOG, CATALOG_ITEMS, getCatalogItemKey, catalogGroupAnchor, isArabicOnlyHref } from '@/lib/navigation/catalog';
import { resolveIcon as resolveCatalogIcon } from '@/components/ui/icon-registry';
import type { LucideIcon } from 'lucide-react';
import AndroidReleaseCard from '@/components/platform/android-release-card';

import { withTimeout } from "@/lib/with-timeout";
// A page names itself and the root template appends " | ZIKR", so the home title carries no
// brand of its own. Before this the home route declared a canonical and no title at all, which is
// the one tag every visitor and every crawler sees first.
export const metadata: import("next").Metadata = {
  title: "القرآن والذكر والتعلّم",
  alternates: { canonical: "/" },
};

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

/**
 * The homepage reads in this order:
 *
 *   1. what ZIKR is and the one thing to do next   (hero)
 *   2. what today looks like here                  (verse + prayer times)
 *   3. what is inside                              (the seven sections)
 *   4. where a newcomer starts                     (guided paths)
 *   5. what is new                                 (articles + videos)
 *   6. what season it is                           (Ramadan and occasions)
 *   7. where else people go                        (twelve destinations)
 *   8. the utilities                               (daily tools)
 *   9. the official channels, then the app         (social + one app strip)
 *
 * Two rules keep it honest: the block order lives here and nowhere else, and
 * every route that used to be linked from this page still is. The old page put
 * a 707px Android release panel second, repeated its own navigation three times
 * (a seven-card map, an eight-card link wall, a 32-link footer) and left the
 * first screen without a single concrete word about what the site holds.
 */


const DAILY_TOOLS = [
  { href: '/wird', ar: 'الورد اليومي', en: 'Daily Wird', icon: 'Sun', text: 'خطة بسيطة للقراءة والذكر والاستمرارية.', textEn: 'Build a steady reading and remembrance routine.' },
  { href: '/qibla', ar: 'القبلة', en: 'Qibla', icon: 'Navigation', text: 'حدد اتجاه القبلة من جهازك.', textEn: 'Find the Qibla direction using your device.' },
  { href: '/wird/memorization', ar: 'الحفظ', en: 'Memorization', icon: 'Brain', text: 'قسّم الحفظ والمراجعة إلى جلسات قابلة للمتابعة.', textEn: 'Organize memorization and revision into trackable sessions.' },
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
    href: '/wird/memorization',
    ar: 'ابنِ خطة حفظ',
    en: 'Build a memorization plan',
    textAr: 'قسّم الحفظ والمراجعة إلى جلسات قصيرة يمكن متابعتها وتطويرها.',
    textEn: 'Break memorization and review into short sessions you can track and improve.',
    icon: 'Brain',
  },
] as const;

/**
 * Twelve destinations, not a link wall.
 *
 * The old page carried every group's sub-links in eight coloured cards, which
 * repeated the seven-section map above it and the footer below it. These twelve
 * are the deep pages that lost their homepage entry when that wall went, chosen
 * so nothing that was linked yesterday is missing today: the Mushaf, tafsir,
 * dua, zakat, the companions, radio, reciters, the two Kids shelves, favourites,
 * hadith and the video library. Labels and icons come from the catalogue, so
 * there is no second copy of the site's vocabulary to drift.
 */
const DESTINATION_HREFS = [
  '/mushaf',
  '/tafsir',
  '/dua',
  '/zakat',
  '/companions',
  '/radio',
  '/reciters',
  '/kids/games',
  '/kids/adventures',
  '/favorites',
  '/hadith',
  '/videos',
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
  const showEditorialLibrary = homepageSetting?.showEditorialLibrary !== false && isSectionVisible('/library');
  const showDailyTools = homepageSetting?.showDailyTools !== false;
  const showDailyVerse = homepageSetting?.showDailyVerse !== false && isSectionVisible('/quran');
  const showFeaturedVideos = isSectionVisible('/videos');
  // The Arabic heading is the brand in Arabic. An English reader gets the brand in Latin:
  // serving «ذِكرٌ» as the H1 of an English page was the audit's first home-page defect.
  const homeTitle = isEnglish
    ? 'ZIKR'
    : homepageSetting?.title?.trim() || 'ذِكرٌ';
  const homeBody =
    !isEnglish && homepageSetting?.body?.trim()
      ? homepageSetting.body.trim()
      : t(locale, "home.promise");

  const visibleDailyTools = bySectionOrder(DAILY_TOOLS.filter((item) => isSectionVisible(item.href)));
  const visibleGuidedPaths = bySectionOrder(GUIDED_PATHS.filter((item) => isSectionVisible(item.href)));

  // The public catalog is the same source used by navigation and admin visibility controls.
  const visibleGroups = SITE_CATALOG
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) => isSectionVisible(item.href) && !(isEnglish && isArabicOnlyHref(item.href)))
        .sort((a, b) => (orderIndex.get(getCatalogItemKey(a.href)) ?? Number.MAX_SAFE_INTEGER) - (orderIndex.get(getCatalogItemKey(b.href)) ?? Number.MAX_SAFE_INTEGER)),
    }))
    .filter((group) => group.items.length > 0)
    .sort((a, b) => {
      const aOrder = Math.min(...a.items.map((item) => orderIndex.get(getCatalogItemKey(item.href)) ?? Number.MAX_SAFE_INTEGER));
      const bOrder = Math.min(...b.items.map((item) => orderIndex.get(getCatalogItemKey(item.href)) ?? Number.MAX_SAFE_INTEGER));
      return aOrder - bOrder;
    });

  const destinations = DESTINATION_HREFS.flatMap((href) => {
    const item = CATALOG_ITEMS.find((entry) => entry.href === href);
    return item && isSectionVisible(item.href) ? [item] : [];
  });

  const articles = await withTimeout(getArticles(undefined, 9), []);
  const showHighlights = (showEditorialLibrary && articles.length > 0) || showFeaturedVideos;

  return (
    <div className="min-h-screen overflow-x-hidden bg-brand-emeraldDeep text-brand-cream">
      <section
        className="relative overflow-hidden border-b border-brand-gold/15 bg-[radial-gradient(circle_at_50%_6%,rgba(199,168,107,0.30),transparent_38%),radial-gradient(circle_at_10%_46%,rgba(14,75,69,0.10),transparent_30%),linear-gradient(180deg,#fdfaf2_0%,#f8f2e4_55%,#fbf7ef_100%)]"
        aria-label={t(locale, "page.page.home-page")}
      >
        <Container className="relative z-10 pb-8 pt-8 sm:pb-10 sm:pt-12 lg:pb-0 lg:pt-10">
          <div className="mx-auto grid w-full min-w-0 max-w-6xl grid-cols-1 items-end gap-6 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] lg:gap-6" dir={dir}>
            <div className="w-full min-w-0 text-center lg:text-right">
            <p className="text-xs font-semibold tracking-[0.22em] text-[#74551a]">
              {t(locale, "page.page.zikr-platform")}
            </p>
            <div
              className="mx-auto my-4 h-px w-28 bg-gradient-to-r from-transparent via-brand-gold/45 to-transparent"
              aria-hidden="true"
            />
            <h1
              className="text-6xl font-bold leading-[1.05] tracking-tight text-brand-gold sm:text-8xl"
              style={{ fontFamily: 'var(--font-amiri), var(--font-noto-arabic)' }}
            >
              {homeTitle}
            </h1>
            <p
              className="mx-auto mt-5 w-full min-w-0 max-w-xl break-words text-lg leading-9 text-[#3d4a45] sm:text-xl"
              style={{ fontFamily: 'var(--font-amiri), var(--font-noto-arabic)' }}
            >
              {homeBody}
            </p>
            <div className="mt-5 flex w-full min-w-0 flex-col items-stretch justify-center gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Link href="/wird" prefetch={false} className="inline-flex w-full max-w-full justify-center break-words rounded-xl bg-brand-gold px-5 py-3 text-center text-sm font-bold text-brand-emeraldDeep shadow-lg shadow-black/15 transition hover:bg-brand-goldSoft sm:w-auto">
                {t(locale, "page.page.start-a-daily-routine")}
              </Link>
              <Link href="/sections" className="inline-flex w-full max-w-full justify-center break-words rounded-xl border border-brand-gold/30 bg-black/15 px-5 py-3 text-center text-sm font-semibold text-brand-cream transition hover:border-brand-gold/60 hover:text-brand-gold sm:w-auto">
                {t(locale, "page.page.explore-all-sections")}
              </Link>
            </div>
            <form action="/search" method="get" role="search" className="mx-auto mt-5 w-full min-w-0 max-w-xl" dir={dir}>
              <label htmlFor="home-search" className="sr-only">
                {t(locale, "page.page.search-zikr")}
              </label>
              <div className="flex gap-2 rounded-2xl border border-brand-gold/20 bg-black/10 p-1.5">
                <input
                  id="home-search"
                  name="q"
                  type="search"
                  placeholder={t(locale, "page.page.search-quran-hadith-stories")}
                  className="min-w-0 flex-1 rounded-xl bg-transparent px-4 py-2.5 text-sm text-brand-cream outline-none placeholder:text-[#3d4a45]"
                />
                <button
                  type="submit"
                  className="shrink-0 rounded-xl border border-brand-gold/30 px-4 py-2.5 text-sm font-bold text-brand-gold transition hover:bg-brand-gold/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-gold"
                >
                  {t(locale, "page.page.search")}
                </button>
              </div>
            </form>
            </div>
            {/* The portrait slot. The section pose drops into this frame at the same
                aspect ratio, so the hero does not need a second redesign when the
                placement spec lands; until then the branded illustration fills it. */}
            {/* The host. He is 1:1 with his head anchored at the top, so the frame sets
                width only and the height follows: no crop, no object-cover, no filter, no
                hover scale, and never mirrored in RTL. Cream paper ground, so no disc. */}
            {/* He is the companion, not decoration: tapping him opens the companion
                chat. The full-body export has 40px of clear canvas under his feet, so at
                a 560px height that margin is 21.9px: dropping the image 22px past the
                band's edge puts the soles exactly on the line and the empty margin
                hangs outside it. No plate, because he now stands rather than bleeds. On
                a phone the hero cannot hold both the copy and him, so he takes his own
                band below it.

                The link's own box is only his body: the export is 320px of figure inside
                a 1024px canvas, so at 560 tall he is 175 wide and the rest of the frame
                is clear. Sizing the anchor to 175 and letting the frame hang 192 clear
                pixels to either side puts him next to the copy instead of across a void,
                while the clickable area stays on him and never covers the copy. */}
            <Link
              href="/spiritual-ai"
              data-hero-avatar-slot
              aria-label={isEnglish ? 'Open the companion chat with Layl' : 'افتح شات الرفيق الروحي مع ليل'}
              className="relative hidden w-[175px] min-w-0 shrink-0 items-end justify-start justify-self-start lg:flex lg:h-[560px] lg:ms-6"
            >
              <Image
                src="/video/shows/layl/layl-companion-full-1024.png"
                unoptimized
                alt={isEnglish ? 'Layl on the ZIKR home page' : 'ليل في الصفحة الرئيسية'}
                width={1024}
                height={1024}
                sizes="(max-width: 1024px) 0px, 560px"
                priority
                className="pointer-events-none absolute bottom-[-22px] left-1/2 h-[560px] w-[560px] max-w-none -translate-x-1/2"
              />
            </Link>
          </div>
        </Container>
      </section>


      <HomeEssentials locale={isEnglish ? 'en' : 'ar'} />

      <HomePersonal locale={isEnglish ? 'en' : 'ar'} />

      <main>
        {/* 2. Today: the verse and the prayer times were three separate blocks
            (a verse band, a prayer band, and a date card in the hero). One band
            now answers "what does today look like here" in a single screen. */}
        <section
          className="border-b border-brand-gold/10 bg-[radial-gradient(circle_at_50%_10%,rgba(199,168,107,0.08),transparent_44%)] px-3 py-10 sm:px-4 sm:py-14"
          aria-labelledby="today-heading"
        >
          <Container>
            <div dir={dir}>
              <div data-section-pose-slot className="flex items-center gap-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#74551a]">
                {t(locale, "page.page.daily-reflection")}
              </p>
              <h2 id="today-heading" className="mt-2 text-2xl font-bold tracking-tight text-brand-gold sm:text-3xl">
                {t(locale, "home.today")}
              </h2>
              </div>
            </div>
            <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.02fr)_minmax(0,0.98fr)] lg:items-start">
              <div className="min-w-0" hidden={!showDailyVerse} dir={dir}>
                <blockquote className="rounded-3xl border border-brand-gold/12 bg-black/15 p-6 text-center sm:p-8" dir="rtl">
                  <p className="break-words text-xl font-bold leading-loose text-brand-cream sm:text-2xl" style={{ fontFamily: 'var(--font-amiri)' }}>
                    “{dailyVerse}”
                  </p>
                  <cite className="mt-4 block text-sm not-italic text-[#74551a]">
                    {t(locale, "home.verse-cite")}
                  </cite>
                </blockquote>
                <div className="mt-4 flex flex-wrap justify-center gap-3">
                  <Link href="/quran" className="rounded-xl bg-brand-gold px-5 py-2.5 text-sm font-bold text-brand-emeraldDeep hover:bg-brand-goldSoft">
                    {t(locale, "page.page.read-quran")}
                  </Link>
                  <Link href="/adhkar" className="rounded-xl border border-brand-gold/25 px-5 py-2.5 text-sm text-[#3d4a45] hover:border-brand-gold hover:text-brand-gold">
                    {t(locale, "page.page.open-adhkar")}
                  </Link>
                </div>
              </div>
              <div className="min-w-0" aria-label={t(locale, "page.page.local-time-and-prayer-times")}>
                <HomeInteractive locale={locale} showPrayerTimes={showPrayerTimes} compact />
              </div>
            </div>
          </Container>
        </section>

        {/* 3. What is inside. Each card keeps its three top destinations, so the
            map still reaches the deep pages it used to reach through the wall. */}
        <section
          className="border-b border-brand-gold/10 px-3 py-8 sm:px-4 sm:py-10"
          aria-labelledby="quick-start-heading"
          hidden={!showQuickStart || visibleGroups.length === 0}
        >
          <Container>
            <div className="mb-5 flex flex-col items-start gap-3 sm:flex-row sm:items-end sm:justify-between" dir={dir}>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#74551a]">
                  {t(locale, "page.page.the-seven-sections")}
                </p>
                <h2 id="quick-start-heading" className="mt-2 text-2xl font-bold tracking-tight text-brand-gold sm:text-3xl">
                  {t(locale, "page.page.seven-sections-each-with-its-own-path")}
                </h2>
              </div>
              <Link href="/sections" className="shrink-0 text-sm text-[#74551a] hover:text-brand-gold">
                {t(locale, "page.page.all-sections")}
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {visibleGroups.map((group) => {
                const GroupIcon = resolveCatalogIcon(group.icon);
                return (
                  <div
                    key={group.id}
                    className={CARD_PAPER}
                    dir={dir}
                  >
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-brand-gold/30 bg-brand-gold/10 text-[#8a6828]">
                        <GroupIcon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <Link href={catalogGroupAnchor(group)} className="group min-w-0">
                        <h3 className="font-bold text-brand-emeraldDeep group-hover:text-[#8a6828]">
                          {isEnglish ? group.en : group.ar}
                        </h3>
                        <span className="text-[11px] font-semibold text-[#8a6828]">
                          {group.items.length} {t(locale, "page.page.paths")}
                        </span>
                      </Link>
                    </div>
                    <p className="mt-2 line-clamp-2 text-[11px] leading-5 text-brand-emeraldDeep/65">
                      {isEnglish ? group.descriptionEn : group.descriptionAr}
                    </p>
                    <div className="mt-auto flex flex-wrap gap-1.5 pt-3">
                      {group.items.slice(0, 3).map((item) => (
                        <Link
                          key={item.href}
                          href={item.href}
                          className="rounded-lg border border-brand-gold/20 bg-white/60 px-2 py-1 text-[11px] font-semibold text-brand-emeraldDeep/80 transition hover:border-brand-gold/50 hover:text-[#8a6828]"
                        >
                          {isEnglish ? item.en : item.ar}
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </Container>
        </section>

        {/* 4. Where a newcomer starts. One heading, not three stacked labels. */}
        <section
          className="cv-auto border-b border-brand-gold/10 bg-brand-emerald/6 px-3 py-10 sm:px-4 sm:py-14"
          aria-labelledby="guided-heading"
          hidden={!showGuidedPaths || visibleGuidedPaths.length === 0}
        >
          <Container>
            <div className="flex items-end justify-between gap-4" dir={dir}>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#74551a]">
                  {t(locale, "page.page.guided-starts")}
                </p>
                <h2 id="guided-heading" className="mt-2 text-2xl font-bold tracking-tight text-brand-gold sm:text-3xl">
                  {t(locale, "page.page.choose-the-next-step-that-fits-you")}
                </h2>
              </div>
              <Link href="/platform" className="text-sm text-[#74551a] transition hover:text-brand-gold">
                {t(locale, "page.page.how-zikr-works")}
              </Link>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-3">
              {visibleGuidedPaths.map(path => (
                <Link
                  key={path.href}
                  href={path.href}
                  className={CARD_PAPER}
                  dir={dir}
                >
                  {(() => {
                    const PathIcon = resolveIcon(path.icon);
                    return <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-brand-gold/15 bg-brand-gold/5 text-brand-gold" aria-hidden="true"><PathIcon className="h-6 w-6" /></span>;
                  })()}
                  <h3 className="mt-4 text-lg font-bold text-brand-cream group-hover:text-brand-gold">
                    {isEnglish ? path.en : path.ar}
                  </h3>
                  <p className="mt-2 text-sm leading-7 text-[#3d4a45]">
                    {isEnglish ? path.textEn : path.textAr}
                  </p>
                  <span className="mt-4 inline-block text-xs font-semibold text-[#74551a]">
                    {t(locale, "page.page.open-path")}
                  </span>
                </Link>
              ))}
            </div>
          </Container>
        </section>

        {/* 5. What is new: the articles and the video shelf were two bands, and
            the video cards had no images at all. One band now, and every card
            carries a real poster. */}
        <section
          className="cv-auto border-b border-brand-gold/10 bg-[#0a332b] px-3 py-10 sm:px-4 sm:py-14"
          aria-labelledby="editorial-heading"
          hidden={!showHighlights}
          style={{ contentVisibility: 'auto', containIntrinsicSize: '0 560px' }}
        >
          <Container>
            <div className="flex items-end justify-between gap-4" dir={dir}>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#cbb98a]">
                  {t(locale, "page.page.editorial-library")}
                </p>
                <h2 id="editorial-heading" className="mt-2 text-2xl font-bold text-[#e6d7b3]">
                  {t(locale, "page.page.new-material-to-read-and-revisit")}
                </h2>
              </div>
              <Link href="/library" className="text-sm text-[#cbb98a] hover:text-brand-gold">
                {t(locale, "page.page.open-library")}
              </Link>
            </div>

            {showEditorialLibrary ? (
            <div className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3" dir={dir}>
              {articles.slice(0, 9).map(article => (
                <Link
                  key={article.slug}
                  href={'/library/' + article.slug}
                  className={CARD_DARK}
                >
                  <h3 className="line-clamp-2 text-base font-bold text-[#e6d7b3] group-hover:text-brand-gold">
                    {article.title}
                  </h3>
                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-[#c8c0af]">
                    {article.summary}
                  </p>
                  <span className="mt-3 inline-block text-xs text-[#cbb98a]">
                    {t(locale, "page.page.read-article")}
                  </span>
                </Link>
              ))}
            </div>
            ) : null}

            {showFeaturedVideos ? <FeaturedVideos isEnglish={isEnglish} dir={dir} /> : null}
          </Container>
        </section>

        {/* 6. Seasons, kept but compressed to one row. */}
        <section className="border-b border-brand-gold/10 px-3 py-10 sm:px-4 sm:py-14" aria-labelledby="seasons-heading">
          <Container>
            <div className="flex flex-wrap items-end justify-between gap-4" dir={dir}>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#74551a]">{t(locale, "page.page.seasons")}</p>
                <h2 id="seasons-heading" className="mt-2 text-2xl font-bold tracking-tight text-brand-gold sm:text-3xl">{t(locale, "page.page.ramadan-and-the-islamic-occasions")}</h2>
                <p className="mt-2 max-w-2xl text-sm leading-7 text-[#3d4a45]">{t(locale, "page.page.dates-for-ramadan-the-last-ten-nights-layl")}</p>
              </div>
              <Link href="/sections#seasons" className="text-sm text-[#74551a] hover:text-brand-gold">{t(locale, "page.page.all-sections")}</Link>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {[
                { href: '/ramadan', icon: 'MoonStar', ar: 'رمضان', en: 'Ramadan', textAr: 'العشر الأواخر وليلة القدر وعيد الفطر بمواعيدها.', textEn: 'The last ten nights, Laylat al-Qadr and Eid al-Fitr with their dates.' },
                { href: '/occasions', icon: 'CalendarDays', ar: 'المناسبات والأعياد', en: 'Occasions and Eids', textAr: 'المناسبات الإسلامية والأعياد المصرية القادمة.', textEn: 'Upcoming Islamic occasions and Egyptian holidays.' },
              ].map((season) => {
                const SeasonIcon = resolveIcon(season.icon);
                return (
                  <Link
                    key={season.href}
                    href={season.href}
                    className={CARD_PAPER}
                    dir={dir}
                  >
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-gold/15 bg-brand-gold/5 text-brand-gold" aria-hidden="true"><SeasonIcon className="h-5 w-5" /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold text-brand-cream group-hover:text-brand-gold">{isEnglish ? season.en : season.ar}</span>
                      <span className="mt-1 block text-[12px] leading-6 text-[#3d4a45]">{isEnglish ? season.textEn : season.textAr}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </Container>
        </section>

        {/* 7. Twelve destinations in one row, replacing the eight-card wall. */}
        <section
          className="border-b border-brand-gold/10 px-3 py-10 sm:px-4 sm:py-14"
          aria-labelledby="destinations-heading"
          hidden={!showJourneys || destinations.length === 0}
        >
          <Container>
            <div className="flex flex-wrap items-end justify-between gap-3" dir={dir}>
              <h2 id="destinations-heading" className="text-lg font-bold text-brand-gold">
                {t(locale, "home.destinations")}
              </h2>
              <Link href="/sections" className="text-sm text-[#74551a] hover:text-brand-gold">
                {t(locale, "page.page.all-sections")}
              </Link>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" dir={dir}>
              {destinations.map((item) => {
                const ItemIcon = resolveIcon(item.icon);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={CHIP}
                  >
                    <ItemIcon className="h-4 w-4 shrink-0 text-[#74551a]" aria-hidden="true" />
                    <span className="truncate">{isEnglish ? item.en : item.ar}</span>
                  </Link>
                );
              })}
            </div>
            <p className="mt-4 text-xs leading-6 text-[#3d4a45]" dir={dir}>
              {t(locale, "page.page.the-homepage-deliberately-avoids-repeating")}
              {' · '}
              {CATALOG_ITEMS.length} {t(locale, "page.page.organized-paths")}
            </p>
          </Container>
        </section>

        {/* 8. The utilities, in one row of five. */}
        <section
          className="cv-auto border-b border-brand-gold/10 bg-brand-emerald/10 px-3 py-10 sm:px-4 sm:py-14"
          aria-labelledby="tools-heading"
          hidden={!showDailyTools || visibleDailyTools.length === 0}
          style={{ contentVisibility: 'auto', containIntrinsicSize: '0 320px' }}
        >
          <Container>
            <div dir={dir}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#74551a]">
                {t(locale, "page.page.daily-tools")}
              </p>
              <h2 id="tools-heading" className="mt-2 text-2xl font-bold tracking-tight text-brand-gold sm:text-3xl">
                {t(locale, "page.page.useful-utilities-without-clutter")}
              </h2>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
              {visibleDailyTools.map(tool => (
                <Link
                  key={tool.href}
                  href={tool.href}
                  prefetch={prefetchFor(tool.href)}
                  className={CARD_PAPER}
                  dir={dir}
                >
                  {(() => {
                    const ToolIcon = resolveIcon(tool.icon);
                    return <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-brand-gold/15 bg-brand-gold/5 text-brand-gold" aria-hidden="true"><ToolIcon className="h-5 w-5" /></span>;
                  })()}
                  <h3 className="mt-3 text-sm font-bold text-brand-gold">{isEnglish ? tool.en : tool.ar}</h3>
                  <p className="mt-2 line-clamp-3 text-xs leading-6 text-[#3d4a45]">{isEnglish ? tool.textEn : tool.text}</p>
                </Link>
              ))}
            </div>
          </Container>
        </section>

      {/* The companion gets his own band on a phone: the hero cannot hold the copy,
          the search and a full figure above the tab bar without shrinking him into a
          sliver. Full width, cream ground, no disc. */}
      <section className="lg:hidden bg-[linear-gradient(180deg,#f8f2e4_0%,#fbf7ef_100%)] px-4 pb-8 pt-2">
        <Link
          href="/spiritual-ai"
          aria-label={isEnglish ? 'Open the companion chat with Layl' : 'افتح شات الرفيق الروحي مع ليل'}
          className="mx-auto flex w-full max-w-[320px] justify-center rounded-2xl"
        >
          <Image
            src="/video/shows/layl/layl-companion-full-512.png"
            unoptimized
            alt={isEnglish ? 'Layl on the ZIKR home page' : 'ليل في الصفحة الرئيسية'}
            width={512}
            height={512}
            sizes="320px"
            priority
            className="h-auto w-full max-w-[320px]"
          />
        </Link>
      </section>

        {/* 9. The official channels, then one app strip. */}
        <section
          className="cv-auto border-b border-brand-gold/10 bg-[#071d18] px-3 py-10 sm:px-4 sm:py-14"
          aria-labelledby="social-heading"
          hidden={!isSectionVisible('/videos')}
        >
          <Container>
            <div className="flex flex-wrap items-end justify-between gap-4" dir={dir}>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#cbb98a]">
                  {t(locale, "page.page.stay-connected")}
                </p>
                <h2 id="social-heading" className="mt-2 text-2xl font-bold text-[#e6d7b3]">
                  {t(locale, "page.page.follow-zikr-beyond-the-website")}
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-7 text-[#c8c0af]">
                  {t(locale, "page.page.choose-an-official-channel-or-open-the-med")}
                </p>
              </div>
              <Link href="/videos" className="rounded-xl border border-brand-gold/25 px-4 py-2.5 text-sm font-semibold text-[#e6d7b3] transition hover:bg-brand-gold/10">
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
                  className={CARD_DARK}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-base font-bold text-[#e6d7b3] group-hover:text-brand-gold">{channel.label}</span>
                    <span className="rounded-full border border-brand-gold/20 px-2 py-1 text-[10px] text-[#cbb98a]">{t(locale, "page.page.official")}</span>
                  </span>
                  <span className="mt-4 text-xs leading-6 text-[#c8c0af]">
                    {isEnglish ? channel.descriptionEn : channel.descriptionAr}
                  </span>
                  <span className="mt-3 text-xs font-semibold text-[#cbb98a]">
                    {t(locale, "page.page.open-channel")}
                  </span>
                </a>
              ))}
              {!socialChannels.length ? (
                <Link href="/videos" className={CARD_DARK + ' col-span-2 text-sm leading-7 text-[#c8c0af] lg:col-span-4'}>
                  {t(locale, "page.page.browse-zikr-videos-and-media")}
                </Link>
              ) : null}
            </div>
          </Container>
        </section>

        <div className="px-3 py-8 sm:px-4 sm:py-10">
          <Container className="max-w-5xl">
            <AndroidReleaseCard variant="strip" />
          </Container>
        </div>
      </main>
    </div>
  );
}
