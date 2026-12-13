'use client';

import { useEffect, useMemo, useState } from 'react';
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/layout/language-provider';
import { QuranFullDownload } from '@/features/quran/components/quran-full-download';
import {
  fetchOfflineManifest,
  hydrateOfflineContent,
  clearOfflineLibrary,
  isCacheableOfflinePageRoute,
  getOfflineLibraryStatus,
} from '@/lib/offline-pack';

type Manifest = Awaited<ReturnType<typeof fetchOfflineManifest>>;

const SUPPLEMENTAL_ROUTE_URL = '/offline-content/v2/routes.json';

const PUBLIC_LIBRARY_ROUTES = [
  '/', '/mushaf', '/quran', '/hadith', '/stories', '/adhkar', '/dua', '/duas',
  '/prayer-times', '/qibla', '/tasbeeh', '/audio', '/library', '/knowledge', '/sections',
  '/prophets', '/companions', '/scholars', '/library', '/videos', '/kids',
  '/kids/games', '/kids/adventures', '/kids/audio', '/kids/puzzle', '/kids/videos',
  '/battles', '/battles/conquests', '/tafsir', '/tawasheeh', '/radio', '/reciters',
  '/tawasheeh/poetry', '/wird/memorization', '/wird', '/zakat', '/spiritual-ai',
  '/competitions', '/youtube', '/offline-library', '/about', '/contact',
  '/platform', '/faq', '/privacy', '/terms', '/editorial-policy',
] as const;

const PRIVATE_PREFIXES = [
  '/api', '/auth', '/admin', '/profile', '/favorites', '/settings',
  '/kids/parent-dashboard', '/kids/progress', '/kids/achievements',
];

const DATASET_LABELS: Record<string, string> = {
  surahs: 'السور',
  ayahs: 'الآيات',
  tafsir: 'التفسير',
  hadith_books: 'كتب الحديث',
  hadith: 'الأحاديث',
  prophets: 'الأنبياء',
  prophet_sections: 'فصول قصص الأنبياء',
  battles: 'الغزوات',
  battle_events: 'أحداث الغزوات',
  conquests: 'الفتوحات',
  conquest_events: 'أحداث الفتوحات',
  articles: 'المقالات',
  duas: 'الأدعية',
  kids: 'محتوى الأطفال',
  companions: 'الصحابة',
  companion_stories: 'قصص الصحابة',
  scholars: 'العلماء',
  stories: 'قصص إضافية',
  article_categories: 'تصنيفات المقالات',
  tawasheeh: 'التواشيح',
  quran_reciters: 'قراء القرآن',
  quran_audio: 'مقاطع التلاوة',
  kids_games: 'ألعاب الأطفال',
  kids_game_levels: 'مستويات الألعاب',
  dua_categories: 'تصنيفات الأدعية',
};

const DATASET_LABELS_EN: Record<string, string> = {
  surahs: 'Surahs',
  ayahs: 'Verses',
  tafsir: 'Tafsir',
  hadith_books: 'Hadith books',
  hadith: 'Hadith',
  prophets: 'Prophets',
  prophet_sections: 'Prophet story sections',
  battles: 'Battles',
  battle_events: 'Battle events',
  conquests: 'Conquests',
  conquest_events: 'Conquest events',
  articles: 'Articles',
  duas: 'Supplications',
  kids: 'Kids content',
  companions: 'Companions',
  companion_stories: 'Companion stories',
  scholars: 'Scholars',
  stories: 'Additional stories',
  article_categories: 'Article categories',
  tawasheeh: 'Tawasheeh',
  quran_reciters: 'Quran reciters',
  quran_audio: 'Recitation clips',
  kids_games: 'Kids games',
  kids_game_levels: 'Game levels',
  dua_categories: 'Supplication categories',
};

/**
 * The page copy follows the URL tree. The status lines are built at run time with counts
 * in them, so they live here as functions rather than being assembled from fragments.
 */
/**
 * A measurement that keeps its order inside a right-to-left paragraph.
 *
 * `10280.3 MB` is a number and a unit, one left-to-right run. Two of them in an Arabic
 * sentence were reordered around each other by the bidi algorithm and reached the reader
 * as "MB 10280.3 MB 40.3" with the unit apparently doubled. FSI/PDI isolates each figure
 * so the pair reads the way it was written, in either direction.
 */
export function storageFigure(megabytes: number, copy: { numberLocale: string; megabyte: string }): string {
  const value = megabytes.toLocaleString(copy.numberLocale, { maximumFractionDigits: 1 });
  return "\u2068" + value + " " + copy.megabyte + "\u2069";
}

/** A percentage sign in the reader's script, isolated so the digits stay in order. */
export function percentFigure(percent: number, copy: { numberLocale: string; percentSign: string }): string {
  return "\u2068" + percent.toLocaleString(copy.numberLocale) + copy.percentSign + "\u2069";
}

const COPY = {
  ar: {
    numberLocale: 'ar-EG',
    megabyte: 'ميجابايت',
    percentSign: '٪',
    kicker: 'تطبيق ويب · تخزين المتصفح · ذاكرة مؤقتة · خريطة الموقع',
    title: 'مكتبة ذِكر الكاملة دون إنترنت',
    intro:
      'هذه ليست حزمة لجزء من الموقع فقط. تقوم المكتبة باكتشاف المحتوى العام من ملف المحتوى المحلي، والمسارات الإضافية، وملف خريطة الموقع الفعلي، ثم تحفظ قواعد البيانات والصفحات العامة في دفعات صغيرة حتى لا تسقط العملية بسبب حد عدد الصفحات في طلب واحد.',
    scanning: 'جارٍ فحص مكتبة ذِكر ومصادر المحتوى…',
    discoveredAllFailed: 'تعذر اكتشاف كل الصفحات تلقائيًا؛ يمكنك إعادة المحاولة لتنزيل الحزمة الحالية.',
    completeStatus: (cached: string) =>
      `المكتبة مكتملة محليًا: ${cached} صفحة محفوظة وتم التحقق من قواعد البيانات.`,
    partialStatus: (total: string) =>
      `تم اكتشاف ${total} صفحة عامة. المكتبة تحتاج إلى تحديث أو استكمال.`,
    version: 'الإصدار',
    unavailable: 'غير متاح',
    loadingValue: '…',
    datasets: 'مجموعات البيانات',
    totalRecords: 'إجمالي السجلات',
    discoveredPages: 'الصفحات العامة المكتشفة',
    progressLabel: 'تقدم تجهيز الصفحات',
    progressAria: (percent: number) => `تقدم ${percent}%`,
    routesLine: (cached: string, failed: string) => `${cached} صفحة محفوظة · ${failed} فشلت وتحتاج إعادة محاولة`,
    quotaLine: (text: string) => `مساحة التخزين التقريبية: ${text}`,
    activeBatch: (n: number) => `الدفعة الحالية: ${n}`,
    datasetWord: 'مجموعة بيانات',
    recordsNote: 'سجل/سجلات محفوظة محليًا ضمن الحزمة الأساسية.',
    includesTitle: 'ماذا تشمل المكتبة؟',
    includesTextStrong: 'المحتوى النصي والبيانات:',
    includesText:
      ' القرآن والآيات، التفسير المتاح، كتب الحديث والأحاديث، قصص الأنبياء والصحابة، الغزوات والفتوحات وأحداثها، المقالات، الأدعية ومحتوى الأطفال، وكل مجموعات البيانات التي يوفرها ملف المحتوى المحلي.',
    includesPagesStrong: 'الصفحات العامة:',
    includesPages:
      ' صفحات الأقسام والتفاصيل العامة تُكتشف من خريطة الموقع ومن قوائم المسارات المحلية، لذلك لا تعتمد الحزمة على قائمة ثابتة قد تصبح قديمة بعد إضافة صفحة جديدة.',
    excludesStrong: 'ما لا ننزله تلقائيًا:',
    excludes:
      ' ملفات الصوت والفيديو الخارجية الضخمة، وحسابات المستخدمين وبيانات الإدارة. الصفحات والبيانات الوصفية تظل متاحة عند انقطاع الشبكة، بينما البث الخارجي يحتاج اتصالًا.',
    updateStrong: 'التحديث:',
    update:
      ' استخدم زر التحديث وأنت متصل لإعادة مزامنة البيانات والصفحات. العملية مقسمة إلى دفعات حتى تتعامل بأمان مع مكتبة كبيرة.',
    quickTitle: 'الصفحات والبحث السريع',
    hydrating: 'جارٍ تجهيز المكتبة الكاملة…',
    hydrate: 'تحديث وتجهيز المكتبة كاملة',
    clearing: 'جارٍ إفراغ التخزين…',
    clear: 'إفراغ المكتبة المحلية',
    storageNote: 'الحفظ يتم في تخزين المتصفح المحلي، مع الاحتفاظ بالمفضلة وإعدادات المستخدم.',
    failedDatasetsTitle: 'مجموعات بيانات تحتاج مراجعة',
    failedRoutesTitle: 'صفحات تحتاج إعادة محاولة',
    clearingStatus: 'جارٍ إفراغ المكتبة المحلية مع الإبقاء على الإعدادات والمفضلة…',
    clearedStatus: 'تم إفراغ مكتبة الأوفلاين. اضغط «تحديث وتجهيز المكتبة كاملة» لإعادة تنزيل أحدث نسخة.',
    clearFailed: 'تعذر إفراغ المكتبة المحلية بالكامل. أعد المحاولة بعد إغلاق الصفحات المفتوحة.',
    offline: 'اتصل بالإنترنت أولًا لتنزيل أحدث نسخة كاملة من مكتبة ذِكر.',
    downloading: 'جارٍ تنزيل قواعد البيانات وتجهيز كل الصفحات العامة في حزمة واحدة قابلة للتحقق…',
    routeProgress: (cached: string, total: string) => `تجهيز الصفحات دون اتصال: ${cached} / ${total} صفحة…`,
    bundleFailed: 'تعذر تنزيل الحزمة الأساسية. تحقق من الاتصال وملفات المحتوى ثم أعد المحاولة.',
    fullyComplete: (routes: string, records: string, datasets: string, persistent: boolean) =>
      `اكتملت المكتبة بالكامل: ${routes} صفحة عامة و${records} سجل من ${datasets} مجموعات بيانات. ${persistent ? 'تم طلب حفظ التخزين بصورة دائمة من المتصفح.' : 'قد يحذف المتصفح بعض الملفات عند ضغط مساحة التخزين.'}`,
    datasetsFailed: (names: string) => `مجموعات البيانات التي فشلت: ${names}.`,
    datasetsComplete: 'اكتملت مجموعات البيانات.',
    routesFailed: (count: string) => `صفحات لم تُحفظ: ${count}.`,
    routesSaved: 'تم حفظ جميع الصفحات.',
    routesUnverified: 'لم يكتمل التحقق من تخزين الصفحات.',
    incomplete: (datasetMessage: string, routeMessage: string) =>
      `المكتبة غير مكتملة بعد. ${datasetMessage} ${routeMessage} أعد المحاولة بعد مراجعة الاتصال ومساحة التخزين.`,
    hydrateFailed:
      'حدث خطأ أثناء تجهيز المكتبة. لم يتم تسجيل الحزمة كمكتملة؛ أعد المحاولة بعد التأكد من الاتصال ومساحة التخزين.',
    listSeparator: '، ',
  },
  en: {
    numberLocale: 'en-US',
    megabyte: 'MB',
    percentSign: '%',
    kicker: 'PWA · IndexedDB · Cache Storage · Sitemap',
    title: 'The whole ZIKR library, offline',
    intro:
      'This is not a bundle for one corner of the site. The library discovers public content from the local manifest, the supplemental routes and the real sitemap, then stores the datasets and public pages in small batches so the download does not fail on a per-request page limit.',
    scanning: 'Checking the ZIKR library and its content sources…',
    discoveredAllFailed: 'Some pages could not be discovered automatically. You can retry to download the current bundle.',
    completeStatus: (cached: string) =>
      `The library is complete on this device: ${cached} pages stored and the datasets verified.`,
    partialStatus: (total: string) =>
      `${total} public pages were discovered. The library needs an update or a refresh.`,
    version: 'Version',
    unavailable: 'Not available',
    loadingValue: '…',
    datasets: 'datasets',
    totalRecords: 'Total records',
    discoveredPages: 'Public pages discovered',
    progressLabel: 'Pages prepared',
    progressAria: (percent: number) => `Progress ${percent}%`,
    routesLine: (cached: string, failed: string) => `${cached} pages stored · ${failed} failed and need a retry`,
    quotaLine: (text: string) => `Approximate storage in use: ${text}`,
    activeBatch: (n: number) => `Current batch: ${n}`,
    datasetWord: 'Dataset',
    recordsNote: 'records stored on this device as part of the base bundle.',
    includesTitle: 'What the library covers',
    includesTextStrong: 'Text content and data:',
    includesText:
      ' the Quran and its verses, the available tafsir, the hadith books and their hadith, the stories of the prophets and the companions, the battles and conquests and their events, the articles, the supplications and the kids content, and every dataset the local manifest provides.',
    includesPagesStrong: 'Public pages:',
    includesPages:
      ' section and detail pages are discovered from the sitemap and the local route lists, so the bundle does not depend on a fixed list that goes stale as soon as a page is added.',
    excludesStrong: 'What is not downloaded automatically:',
    excludes:
      ' large external audio and video files, user accounts and admin data. Pages and their metadata stay available when the network drops; external streaming still needs a connection.',
    updateStrong: 'Updating:',
    update:
      ' use the update button while online to resync the data and the pages. The work runs in batches so a large library is handled safely.',
    quickTitle: 'Pages and quick search',
    hydrating: 'Preparing the full library…',
    hydrate: 'Update and prepare the full library',
    clearing: 'Clearing storage…',
    clear: 'Clear the local library',
    storageNote: 'Stored in IndexedDB and Cache Storage, keeping your favourites and settings.',
    failedDatasetsTitle: 'Datasets that need a look',
    failedRoutesTitle: 'Pages that need a retry',
    clearingStatus: 'Clearing the local library and keeping your settings and favourites…',
    clearedStatus: 'The offline library is cleared. Press "Update and prepare the full library" to download the latest copy again.',
    clearFailed: 'The local library could not be cleared completely. Try again after closing the open pages.',
    offline: 'Connect to the internet first to download the latest full copy of the ZIKR library.',
    downloading: 'Downloading the datasets and preparing every public page in one verifiable bundle…',
    routeProgress: (cached: string, total: string) => `Preparing pages for offline use: ${cached} / ${total} pages…`,
    bundleFailed: 'The base bundle could not be downloaded. Check the connection and the manifest files, then try again.',
    fullyComplete: (routes: string, records: string, datasets: string, persistent: boolean) =>
      `The library is complete: ${routes} public pages and ${records} records from ${datasets} datasets. ${persistent ? 'The browser was asked to keep this storage permanently.' : 'The browser may remove some files if storage runs short.'}`,
    datasetsFailed: (names: string) => `Datasets that failed: ${names}.`,
    datasetsComplete: 'The datasets are complete.',
    routesFailed: (count: string) => `Pages not stored: ${count}.`,
    routesSaved: 'Every page was stored.',
    routesUnverified: 'The page storage could not be verified completely.',
    incomplete: (datasetMessage: string, routeMessage: string) =>
      `The library is not complete yet. ${datasetMessage} ${routeMessage} Try again after checking the connection and the storage space.`,
    hydrateFailed:
      'Something failed while preparing the library. The bundle was not recorded as complete; try again after checking the connection and the storage space.',
    listSeparator: ', ',
  },
} as const;

const QUICK_LINKS = {
  ar: [
    ['/mushaf', 'المصحف'], ['/quran', 'القرآن'], ['/hadith', 'الحديث'], ['/adhkar', 'الأذكار'],
    ['/dua', 'الأدعية'], ['/prophets', 'الأنبياء'], ['/companions', 'الصحابة'], ['/scholars', 'العلماء'],
    ['/library', 'المقالات'], ['/stories', 'القصص'], ['/battles', 'الغزوات'], ['/battles/conquests', 'الفتوحات'],
    ['/kids', 'الأطفال'], ['/videos', 'الفيديوهات'], ['/tafsir', 'التفسير'], ['/reciters', 'القراء'],
  ],
  en: [
    ['/mushaf', 'Mushaf'], ['/quran', 'Quran'], ['/hadith', 'Hadith'], ['/adhkar', 'Remembrance'],
    ['/dua', 'Supplications'], ['/prophets', 'Prophets'], ['/companions', 'Companions'], ['/scholars', 'Scholars'],
    ['/library', 'Articles'], ['/stories', 'Stories'], ['/battles', 'Battles'], ['/battles/conquests', 'Conquests'],
    ['/kids', 'Kids'], ['/videos', 'Videos'], ['/tafsir', 'Tafsir'], ['/reciters', 'Reciters'],
  ],
} as const;

function normalizeRoute(value: string): string | null {
  try {
    const url = new URL(value, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    const pathname = (url.pathname === '' ? '/' : url.pathname).replace(/\/+$/, '') || '/';
    if (PRIVATE_PREFIXES.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
      return null;
    }
    return isCacheableOfflinePageRoute(pathname) ? pathname : null;
  } catch {
    return null;
  }
}

async function discoverSitemapRoutes(): Promise<string[]> {
  try {
    const response = await fetch('/sitemap.xml', { cache: 'no-store' });
    if (!response.ok) return [];
    const xml = await response.text();
    const document = new DOMParser().parseFromString(xml, 'application/xml');
    return Array.from(document.querySelectorAll('loc'))
      .map(node => node.textContent?.trim() ?? '')
      .map(normalizeRoute)
      .filter((route): route is string => Boolean(route));
  } catch {
    return [];
  }
}

async function discoverSupplementalRoutes(): Promise<string[]> {
  try {
    const response = await fetch(SUPPLEMENTAL_ROUTE_URL, { cache: 'no-store' });
    if (!response.ok) return [];
    const routes: unknown = await response.json();
    return Array.isArray(routes)
      ? routes
          .filter((route): route is string => typeof route === 'string')
          .map(normalizeRoute)
          .filter((route): route is string => Boolean(route))
      : [];
  } catch {
    return [];
  }
}

export default function OfflineLibraryClient() {
  const { isEnglish } = useLanguage();
  const copy = isEnglish ? COPY.en : COPY.ar;
  const datasetLabels = isEnglish ? DATASET_LABELS_EN : DATASET_LABELS;
  const number = (value: number) => value.toLocaleString(copy.numberLocale);
  const [manifest, setManifest] = useState<Manifest>(null);
  const [discoveredRoutes, setDiscoveredRoutes] = useState<string[]>([]);
  const [status, setStatus] = useState<string>(COPY.ar.scanning);
  const [isHydrating, setIsHydrating] = useState(false);
  const [cachedRoutes, setCachedRoutes] = useState(0);
  const [failedRoutes, setFailedRoutes] = useState<string[]>([]);
  const [failedDatasets, setFailedDatasets] = useState<string[]>([]);
  const [activeBatch, setActiveBatch] = useState(0);
  const [quota, setQuota] = useState<{ usage?: number; quota?: number }>({});
  const [isClearing, setIsClearing] = useState(false);

  // The first status line is set before the reader's language is known on the server, so it
  // follows the page copy once the page knows which tree it is in.
  useEffect(() => {
    setStatus((current) =>
      current === COPY.ar.scanning || current === COPY.en.scanning ? copy.scanning : current,
    );
  }, [copy.scanning]);

  useEffect(() => {
    let mounted = true;

    void Promise.all([
      fetchOfflineManifest(),
      discoverSupplementalRoutes(),
      discoverSitemapRoutes(),
    ]).then(async ([nextManifest, supplementalRoutes, sitemapRoutes]) => {
      if (!mounted) return;
      setManifest(nextManifest);
      const routes = Array.from(
        new Set([
          ...PUBLIC_LIBRARY_ROUTES,
          ...(nextManifest?.routes ?? [])
            .map(normalizeRoute)
            .filter((route): route is string => Boolean(route)),
          ...supplementalRoutes,
          ...sitemapRoutes,
        ]),
      );
      setDiscoveredRoutes(routes);
      const offlineStatus = await getOfflineLibraryStatus(routes);
      if (!mounted) return;
      setCachedRoutes(offlineStatus.cachedRoutes);
      setStatus(
        offlineStatus.complete
          ? copy.completeStatus(offlineStatus.cachedRoutes.toLocaleString(copy.numberLocale))
          : copy.partialStatus(routes.length.toLocaleString(copy.numberLocale))
      );
    }).catch(() => {
      if (!mounted) return;
      setStatus(copy.discoveredAllFailed);
    });

    if ('storage' in navigator && 'estimate' in navigator.storage) {
      void navigator.storage.estimate().then(result => {
        if (!mounted) return;
        setQuota({ usage: result.usage, quota: result.quota });
      }).catch(() => undefined);
    }

    return () => { mounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the discovery runs once per visit
  }, []);

  const datasets = manifest ? Object.entries(manifest.datasets) : [];
  const totalRecords = datasets.reduce((sum, [, item]) => sum + item.count, 0);
  const completionPercent = discoveredRoutes.length === 0
    ? 0
    : Math.min(100, Math.round((cachedRoutes / discoveredRoutes.length) * 100));

  const quotaText = useMemo(() => {
    if (!quota.usage || !quota.quota) return null;
    const usedMb = quota.usage / 1024 / 1024;
    const quotaMb = quota.quota / 1024 / 1024;
    // A number and its unit are one left-to-right run. Inside an Arabic paragraph the
    // bidi algorithm reorders two of them around each other, which is how "40.3 MB /
    // 10280.3 MB" reached the page as "MB 10280.3 MB 40.3": the units doubled in front of
    // the numbers and the pair read backwards. Each figure is isolated so the pair keeps
    // its order, and the unit comes from the copy rather than being hardcoded Latin.
    return `${storageFigure(usedMb, copy)} / ${storageFigure(quotaMb, copy)}`;
  }, [quota, copy]);

  const clearLibrary = async () => {
    if (isHydrating || isClearing) return;
    setIsClearing(true);
    setStatus(copy.clearingStatus);
    try {
      await clearOfflineLibrary();
      setCachedRoutes(0);
      setFailedRoutes([]);
      setStatus(copy.clearedStatus);
    } catch (error) {
      console.warn('[OfflineLibrary] Clear failed', error);
      setStatus(copy.clearFailed);
    } finally {
      setIsClearing(false);
    }
  };

  const hydrate = async () => {
    if (!navigator.onLine) {
      setStatus(copy.offline);
      return;
    }

    if (isHydrating || isClearing) return;

    setIsHydrating(true);
    setCachedRoutes(0);
    setFailedRoutes([]);
    setFailedDatasets([]);
    setActiveBatch(0);

    try {
      // Ask for persistent storage during the user's explicit download action.
      let persistentStorage = false;
      try {
        if ('storage' in navigator && 'persist' in navigator.storage) {
          persistentStorage = await navigator.storage.persist();
        }
      } catch {
        // Browser policy may decline persistence; the download can still proceed.
      }

      const routes = Array.from(new Set(discoveredRoutes));
      setStatus(copy.downloading);

      const result = await hydrateOfflineContent({
        force: true,
        cacheRoutes: true,
        additionalRoutes: routes,
        onRouteProgress: progress => {
          setCachedRoutes(progress.cachedRoutes);
          setFailedRoutes(progress.failedRoutes);
          setStatus(
            copy.routeProgress(
              progress.cachedRoutes.toLocaleString(copy.numberLocale),
              progress.totalRoutes.toLocaleString(copy.numberLocale),
            ),
          );
        },
      });

      if (!result) {
        setStatus(copy.bundleFailed);
        return;
      }

      setManifest(result.manifest);
      setCachedRoutes(result.cachedRoutes);
      setFailedRoutes(result.failedRoutes);
      setFailedDatasets(result.failedDatasets);

      const downloadedRecords = Object.values(result.manifest.datasets)
        .reduce((sum, dataset) => sum + dataset.count, 0);

      if (result.fullyComplete) {
        setStatus(
          copy.fullyComplete(
            result.cachedRoutes.toLocaleString(copy.numberLocale),
            downloadedRecords.toLocaleString(copy.numberLocale),
            Object.keys(result.manifest.datasets).length.toLocaleString(copy.numberLocale),
            persistentStorage,
          ),
        );
      } else {
        const datasetMessage = result.failedDatasets.length
          ? copy.datasetsFailed(result.failedDatasets.join(copy.listSeparator))
          : copy.datasetsComplete;
        const routeMessage = result.failedRoutes.length
          ? copy.routesFailed(result.failedRoutes.length.toLocaleString(copy.numberLocale))
          : result.routesComplete
            ? copy.routesSaved
            : copy.routesUnverified;
        setStatus(copy.incomplete(datasetMessage, routeMessage));
      }
    } catch (error) {
      console.warn('[OfflineLibrary] Full offline refresh failed', error);
      setStatus(copy.hydrateFailed);
    } finally {
      setActiveBatch(0);
      setIsHydrating(false);
      if ('storage' in navigator && 'estimate' in navigator.storage) {
        void navigator.storage.estimate().then(result => {
          setQuota({ usage: result.usage, quota: result.quota });
        }).catch(() => undefined);
      }
    }
  };

  return (
    <Container className={`space-y-8 py-10 ${isEnglish ? 'text-left' : 'text-right'}`}>
      <section className="space-y-5">
        <p className="text-sm font-medium tracking-wide text-brand-gold">{copy.kicker}</p>
        <h1 className="text-4xl font-bold text-foreground">{copy.title}</h1>
        <p className="max-w-4xl text-lg leading-9 text-muted-foreground">{copy.intro}</p>
      </section>

      {/* The whole Quran for one reciter, on the device. Alafasy is the baseline the owner
          chose; every other reciter stays per-surah and on demand from the reader. */}
      <QuranFullDownload
        reciterCode="alafasy"
        reciterNameAr="مشاري راشد العفاسي"
        reciterNameEn="Mishary Rashid Alafasy"
        baseUrl="https://server8.mp3quran.net/afs"
        isEnglish={isEnglish}
        totalSizeLabel={isEnglish ? '1.6 GB' : '١٫٦ جيجابايت'}
      />

      <Card className="space-y-5 border-brand-gold/20 bg-brand-gold/5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Until the manifest is read there is no version and no count: a zero there is
              not a measurement, it is an empty panel wearing one, and the Arabic-Indic zero
              reads as a bullet beside a label. The row says "loading" instead. */}
          <div><p className="text-xs text-muted-foreground">{copy.version}</p><p className="mt-1 font-semibold text-brand-gold">{manifest?.version ?? copy.loadingValue}</p></div>
          <div><p className="text-xs text-muted-foreground">{copy.datasets}</p><p className="mt-1 text-2xl font-bold text-foreground">{manifest ? number(datasets.length) : copy.loadingValue}</p></div>
          <div><p className="text-xs text-muted-foreground">{copy.totalRecords}</p><p className="mt-1 text-2xl font-bold text-foreground">{manifest ? number(totalRecords) : copy.loadingValue}</p></div>
          <div><p className="text-xs text-muted-foreground">{copy.discoveredPages}</p><p className="mt-1 text-2xl font-bold text-foreground">{discoveredRoutes.length === 0 ? copy.loadingValue : number(discoveredRoutes.length)}</p></div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">{copy.progressLabel}</span>
            <span className="font-bold text-brand-gold">{percentFigure(completionPercent, copy)}</span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-black/30" aria-label={copy.progressAria(completionPercent)}>
            <div className="h-full rounded-full bg-brand-gold transition-all" style={{ width: `${completionPercent}%` }} />
          </div>
          <p className="text-xs text-muted-foreground">
            {copy.routesLine(number(cachedRoutes), number(failedRoutes.length))}
          </p>
        </div>
        <p className="leading-8 text-foreground">{status}</p>
        {quotaText && <p className="text-xs text-muted-foreground">{copy.quotaLine(quotaText)}</p>}
        {activeBatch > 0 && <p className="text-xs text-brand-gold">{copy.activeBatch(activeBatch)}</p>}
      </Card>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {datasets.map(([name, item]) => (
          <Card key={name} className="space-y-2 border-brand-gold/10">
            <p className="text-xs text-muted-foreground">{copy.datasetWord}</p>
            <h2 className="font-semibold text-brand-gold">{datasetLabels[name] ?? name}</h2>
            <p className="text-2xl font-bold text-foreground">{number(item.count)}</p>
            <p className="text-xs leading-6 text-muted-foreground">{copy.recordsNote}</p>
          </Card>
        ))}
      </section>

      <Card className="space-y-4 border-brand-gold/10">
        <h2 className="text-2xl font-bold text-brand-gold">{copy.includesTitle}</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3 leading-8 text-muted-foreground">
            <p><strong className="text-foreground">{copy.includesTextStrong}</strong>{copy.includesText}</p>
            <p><strong className="text-foreground">{copy.includesPagesStrong}</strong>{copy.includesPages}</p>
          </div>
          <div className="space-y-3 leading-8 text-muted-foreground">
            <p><strong className="text-foreground">{copy.excludesStrong}</strong>{copy.excludes}</p>
            <p><strong className="text-foreground">{copy.updateStrong}</strong>{copy.update}</p>
          </div>
        </div>
      </Card>

      <Card className="space-y-5 border-brand-gold/10">
        <h2 className="text-2xl font-bold text-brand-gold">{copy.quickTitle}</h2>
        <div className="flex flex-wrap gap-3">
          {QUICK_LINKS[isEnglish ? 'en' : 'ar'].map(([href, label]) => (
            <Link key={href} href={href} className="rounded-full border border-brand-gold/20 px-4 py-2 text-sm text-brand-gold hover:bg-brand-gold/10">{label}</Link>
          ))}
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={hydrate} disabled={isHydrating || isClearing}>
          {isHydrating ? copy.hydrating : copy.hydrate}
        </Button>
        <Button
          type="button"
          onClick={clearLibrary}
          disabled={isHydrating || isClearing}
          className="border border-red-500/40 bg-transparent text-red-700 hover:bg-red-500/10"
        >
          {isClearing ? copy.clearing : copy.clear}
        </Button>
        <span className="text-sm text-muted-foreground">{copy.storageNote}</span>
      </div>

      {failedDatasets.length > 0 && (
        <Card className="border-red-400/20">
          <h2 className="text-lg font-semibold text-red-700">{copy.failedDatasetsTitle}</h2>
          <p className="mt-3 text-sm leading-7 text-muted-foreground">{failedDatasets.join(copy.listSeparator)}</p>
        </Card>
      )}

      {failedRoutes.length > 0 && (
        <Card className="border-brand-gold/10">
          <h2 className="text-lg font-semibold text-brand-gold">{copy.failedRoutesTitle}</h2>
          <p className="mt-3 break-words text-sm leading-7 text-muted-foreground">{failedRoutes.slice(0, 30).join(copy.listSeparator)}{failedRoutes.length > 30 ? ' …' : ''}</p>
        </Card>
      )}
    </Container>
  );
}
