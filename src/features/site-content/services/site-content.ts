import "server-only";

import { cache } from 'react';
import { createClient, supabaseServerContentRequest } from '@/lib/supabase/server';
import type { Competition } from '@/features/competitions/types';
import { FALLBACK_COMPETITIONS } from '@/features/competitions/data/fallback';
import { CATALOG_ITEMS, SECTION_SHELF_HREFS, getCatalogItemKey } from '@/lib/navigation/catalog';

import { withTimeout } from "@/lib/with-timeout";
import { CONTENT_READ_CACHE_FRESH_SECONDS } from "@/lib/content-read-cache-d1";
export type SiteSettingValue = {
  title?: string | null;
  body?: string | null;
  description?: string | null;
  keywords?: string | string[] | null;
  ogTitle?: string | null;
  ogDescription?: string | null;
  ogImageUrl?: string | null;
  xUrl?: string | null;
  imageUrl?: string | null;
  logoUrl?: string | null;
  youtubeChannelUrl?: string | null;
  pinnedMessage?: string | null;
  showQuran?: boolean;
  showHadith?: boolean;
  showProphets?: boolean;
  showCompanions?: boolean;
  showKids?: boolean;
  showPoetry?: boolean;
  showPrayerTimes?: boolean;
  showMemorization?: boolean;
  showQuickStart?: boolean;
  showJourneys?: boolean;
  showGuidedPaths?: boolean;
  showEditorialLibrary?: boolean;
  showDailyTools?: boolean;
  showDailyVerse?: boolean;
  facebookPageUrl?: string | null;
  twitterUrl?: string | null;
  instagramUrl?: string | null;
  visibility?: Record<string, boolean>;
  order?: string[];
  audioSettings?: {
    prayer?: string | null;
    dhikr?: string | null;
    salawat?: string | null;
  } | null;
};

export type PinnedMessage = {
  id: string;
  title: string;
  body: string;
  cta_label: string | null;
  cta_href: string | null;
  published: boolean;
  created_at: string;
  updated_at: string;
};

export type MemorizationPlan = {
  id: string;
  title: string;
  cadence: string;
  target_ref: string | null;
  prompt: string | null;
  tajweed_focus: string | null;
};

const FALLBACK_MEMORIZATION_PLANS: MemorizationPlan[] = [
  { id: 'mem-01', title: 'البداية الهادئة: 5 آيات يوميًا', cadence: 'يومي', target_ref: 'سورة قصيرة أو أول 5 آيات من المقرر', prompt: 'استمع مرة، اقرأ من المصحف عدة مرات، ثم سمّع دون نظر. سجّل مواضع الخطأ للمراجعة.', tajweed_focus: 'مخارج الحروف، المدود الأصلية، وضبط الوقف على رؤوس الآيات.' },
  { id: 'mem-02', title: 'نصف صفحة مع مراجعة يومية', cadence: '6 أيام أسبوعيًا', target_ref: 'نصف صفحة جديدة + نصف صفحة سابقة', prompt: 'قسّم المقطع إلى وحدات صغيرة واربط نهاية كل وحدة ببداية التالية.', tajweed_focus: 'الغنة، القلقلة، أحكام النون الساكنة والتنوين بحسب الآيات المقررة.' },
  { id: 'mem-03', title: 'صفحة في الأسبوع مع تثبيت', cadence: '5 أيام حفظ + يومان مراجعة', target_ref: '5 صفحات أسبوعيًا', prompt: 'كل جلسة تبدأ بمراجعة المحفوظ السابق ثم إضافة الجزء الجديد.', tajweed_focus: 'التفخيم والترقيق، المدود، وضبط أواخر الكلمات.' },
  { id: 'mem-04', title: 'خطة سور قصار للناشئين', cadence: '4 أيام أسبوعيًا', target_ref: 'سورة قصيرة واحدة في كل مرحلة', prompt: 'قراءة جماعية، شرح الكلمات الأساسية، ثم تسميع قصير بطريقة مشجعة.', tajweed_focus: 'وضوح الحروف وعدم السرعة مع تصحيح الأخطاء الأساسية.' },
  { id: 'mem-05', title: 'تثبيت المحفوظ القديم', cadence: '3 مرات أسبوعيًا', target_ref: 'جزء محفوظ سابقًا', prompt: 'اقرأ من الذاكرة ثم افتح المصحف فقط عند موضع الشك، وسجل المواضع التي تحتاج تكرارًا.', tajweed_focus: 'الوقف والابتداء وربط الآيات دون إسقاط أو تقديم.' },
  { id: 'mem-06', title: 'مراجعة مكثفة قبل الاختبار', cadence: 'أسبوعان', target_ref: '10 إلى 20 صفحة بحسب القدرة', prompt: 'قسم المقرر إلى جلسات، مع اختبار عشوائي من بدايات المقاطع وأواسطها ونهاياتها.', tajweed_focus: 'سلامة الترتيل وتثبيت المواضع المتشابهة.' },
  { id: 'mem-07', title: 'حفظ مع فهم المعنى', cadence: 'يومي', target_ref: 'آيات قليلة + معنى إجمالي', prompt: 'اقرأ التفسير المختصر الموثوق قبل التسميع، ثم حاول ربط الآيات بموضوع السورة.', tajweed_focus: 'القراءة المتأنية ومراعاة أحكام التلاوة أثناء الفهم.' },
  { id: 'mem-08', title: 'خطة نهاية الأسبوع', cadence: 'جمعة وسبت', target_ref: 'مراجعة ما تم حفظه خلال الأسبوع', prompt: 'تسميع كامل للمقطع الأسبوعي ثم إعادة المواضع التي تكثر فيها الأخطاء.', tajweed_focus: 'تصحيح الأخطاء المتكررة وبناء قائمة شخصية للملاحظات.' },
];

export async function getSiteSetting(key: string): Promise<SiteSettingValue | null> {
  // Homepage/SEO/social settings are explicitly invalidated by the admin save action,
  // so a long cache lifetime removes repeated Supabase reads without delaying edits.
  // Android release metadata remains on a short TTL because CircleCI updates it too.
  // No time-based revalidate on purpose. A fetch-level revalidate sets the route's
  // revalidate, and in Next an ISR route is generated on demand rather than
  // pre-populated at build: that is why "/" carried a 5m revalidate and never
  // reached the asset layer, despite declaring force-static. These settings change
  // when an admin saves them or when a publish deploys, and both paths revalidate
  // the tag below, so a timer adds nothing except a route that cannot be prerendered.
  try {
    const request = supabaseServerContentRequest<Array<{ value?: unknown }>>(
        `/rest/v1/site_settings?select=value&key=eq.${encodeURIComponent(key)}&limit=1`,
        {
          cache: "force-cache",
          next: { tags: [`site-setting:${key}`] },
        },
      );
    const rows = await withTimeout(request, [], 4000);
    return (rows?.[0]?.value as SiteSettingValue) ?? null;
  } catch {
    return null;
  }
}

/**
 * The four settings every page's chrome reads: the document head (seo, social), the shell's
 * nav and footer (social, section_visibility) and the theme (site_experience). They are the
 * same rows on every route, so the four separate reads they used to cost are one request here.
 *
 * The memo matters as much as the batching. Next dedupes identical fetches inside one render
 * only when no signal is attached (dedupe-fetch.js returns early on options.signal), and every
 * read in lib/supabase/server.ts attaches an AbortSignal, so a second call for the same key
 * inside one render reached the database again. `cache` keys on the filter string, so every
 * caller that asks for the chrome set shares one statement.
 */
export const CHROME_SETTING_KEYS = ["seo", "social", "site_experience", "section_visibility"] as const;

const CHROME_SETTING_FILTER = CHROME_SETTING_KEYS.map((key) => `"${key}"`).join(",");

const readSettingBatch = cache(
  async (filter: string): Promise<Record<string, SiteSettingValue | null>> => {
    try {
      const rows = await supabaseServerContentRequest<Array<{ key?: unknown; value?: unknown }>>(
        `/rest/v1/site_settings?select=key,value&key=in.(${filter})`,
        {
          cache: "force-cache",
          // D1 has its own one-hour freshness window. Do not add next.revalidate here:
          // that would turn the root layout into an on-demand ISR route instead of a
          // prerendered asset. Section saves and content publishes advance the D1 version;
          // other direct setting changes become visible when this bounded window expires.
          contentCacheTtlSeconds: CONTENT_READ_CACHE_FRESH_SECONDS,
          // One tag per key, so Next's data cache still has the same invalidation contract.
          next: { tags: filter.split(",").map((quoted) => `site-setting:${quoted.replace(/"/g, "")}`) },
        },
      );
      const out: Record<string, SiteSettingValue | null> = {};
      for (const row of rows ?? []) {
        if (typeof row.key !== "string") continue;
        out[row.key] = (row.value as SiteSettingValue) ?? null;
      }
      return out;
    } catch {
      return {};
    }
  },
);

export function getChromeSettings(): Promise<Record<string, SiteSettingValue | null>> {
  return readSettingBatch(CHROME_SETTING_FILTER);
}

export async function getSectionVisibility(): Promise<Record<string, boolean>> {
  return sectionVisibilityFrom(await getSiteSetting("section_visibility"));
}

/**
 * The visibility map, from a setting that has already been read. The shell reads the chrome
 * settings in one request, so it must not ask for this one again (see getChromeSettings).
 */
export function sectionVisibilityFrom(setting: SiteSettingValue | null): Record<string, boolean> {
  const legacySetting = setting as (SiteSettingValue & Record<string, unknown>) | null;
  const stored = setting?.visibility && typeof setting.visibility === "object"
    ? setting.visibility
    : legacySetting ?? {};
  const visibility = Object.fromEntries(
    [...CATALOG_ITEMS.map((item) => item.href), ...SECTION_SHELF_HREFS].map((href) => {
      const key = getCatalogItemKey(href);
      return [key, typeof stored[key] === "boolean" ? stored[key] : true];
    }),
  );

  // Preserve the previous /youtube control as an alias of the canonical /videos route.
  if (stored.youtube === false) visibility.videos = false;
  return visibility;
}


export async function getSectionDisplayOrder(): Promise<string[]> {
  return sectionOrderFrom(await getSiteSetting("section_visibility"));
}

export function sectionOrderFrom(setting: SiteSettingValue | null): string[] {
  const defaultOrder = CATALOG_ITEMS.map((item) => getCatalogItemKey(item.href));
  const storedOrder = Array.isArray(setting?.order)
    ? setting.order.filter((key): key is string => typeof key === "string")
    : [];
  const validKeys = new Set([...defaultOrder, ...SECTION_SHELF_HREFS.map(getCatalogItemKey)]);
  const uniqueStored = [...new Set(storedOrder)].filter((key) => validKeys.has(key));
  return [...uniqueStored, ...defaultOrder.filter((key) => !uniqueStored.includes(key))];
}

export async function getPinnedMessages(limit = 3): Promise<PinnedMessage[]> {
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from('pinned_messages')
      .select('id, title, body, cta_label, cta_href, published, created_at, updated_at')
      .eq('published', true)
      .order('created_at', { ascending: false })
      .limit(limit);
    return data ?? [];
  } catch {
    return [];
  }
}

export async function getCompetitions(limit = 20): Promise<Competition[]> {
  if (process.env.CONTENT_SOURCE !== "database") {
    try {
      const { getVisibleCompetitionFiles } = await import("@/lib/content/competitions");
      const files = await getVisibleCompetitionFiles(new Date(), limit);
      if (files.length) {
        return files.map((file) => ({
          id: file.id,
          title: file.title,
          description: file.description ?? undefined,
          prize: file.prize ?? undefined,
          starts_at: file.starts_at,
          ends_at: file.ends_at,
          metadata: {
            ...(file.imageUrl ? { imageUrl: file.imageUrl } : {}),
            ...(file.rules ? { rules: file.rules } : {}),
          },
        })) as Competition[];
      }
    } catch (error) {
      console.error("[competitions] File catalogue unavailable:", error);
    }
  }

  try {
    // A public read of a public table must not build a cookie-reading client: createClient()
    // reads cookies, which is what opted this route into dynamic rendering, and it builds a
    // client object per request on a Worker for no benefit. Same rows, same filters, no cookies.
    // No init: the shared helper's default is force-cache with a 900-second revalidate, which is
    // exactly what this read wants. Passing it again made the file carry a fetch-level revalidate,
    // and a fetch-level revalidate sets the route's revalidate - an ISR route is generated on demand
    // instead of being pre-populated at build, which is why "/" never reached the asset layer before
    // 12 December. The contract that forbids it here is right; the option was redundant, not needed.
    const rows = await supabaseServerContentRequest<Competition[]>(
      `/rest/v1/competitions?select=id,title,description,prize,starts_at,ends_at,metadata&published=eq.true&order=created_at.desc&limit=${limit}`,
    );
    if (Array.isArray(rows) && rows.length) return rows;
  } catch {
    // Fall through to bundled editorial competitions.
  }
  return FALLBACK_COMPETITIONS.slice(0, limit);
}

export async function getMemorizationPlans(limit = 12): Promise<MemorizationPlan[]> {
  try {
    const supabase = await createClient();
    const { data } = await supabase
      .from('memorization_plans')
      .select('id, title, cadence, target_ref, prompt, tajweed_focus')
      .eq('published', true)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (data?.length) return data;
  } catch {
    // Fall through to bundled editorial plans.
  }
  return FALLBACK_MEMORIZATION_PLANS.slice(0, limit);
}
