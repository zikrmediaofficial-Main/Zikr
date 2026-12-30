/**
 * Canonical production origin. Single source of truth.
 *
 * This value is intentionally immutable at runtime: preview/deployment aliases
 * must never become the user-facing URL, metadata base, sitemap origin, or
 * OAuth origin.
 */
/**
 * Set NEXT_PUBLIC_SITE_URL per host. The default is the Cloudflare worker,
 * because a hardcoded dead origin turns every auth redirect into a 402.
 */
export const PRODUCTION_URL =
  (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "") ||
  "https://zikrmediaofficial.dpdns.org";

/**
 * Public SEO origin (canonical links, metadata base, OG urls, sitemap, robots,
 * llms.txt). Auth, OAuth callbacks, native apps and the host guard keep using
 * PRODUCTION_URL above and are NOT affected by this switch.
 *
 * To move SEO to the custom domain: confirm it resolves over HTTPS and serves
 * this app, then set CUSTOM_DOMAIN_ACTIVE to true in one small PR.
 */
export const CUSTOM_DOMAIN_URL = "https://zikrmediaofficial.dpdns.org";
export const CUSTOM_DOMAIN_ACTIVE = true;
export const PUBLIC_SEO_URL: string = CUSTOM_DOMAIN_ACTIVE ? CUSTOM_DOMAIN_URL : PRODUCTION_URL;

export function enforceCanonicalProductionUrl(_value?: string): string {
  return PRODUCTION_URL;
}

/**
 * Canonical public origin for anything a reader will see: captions, social
 * posts, overlays, sitemaps. Unlike PRODUCTION_URL it does not follow
 * NEXT_PUBLIC_SITE_URL, because a stale env value in CI silently published
 * links to a host that no longer serves the app (owner report 88081601).
 */
export function canonicalPublicOrigin(): string {
  return PUBLIC_SEO_URL.replace(/\/$/, "");
}

/**
 * True when the request comes from the v0 sandbox preview. Auth there must stay
 * on the preview origin and go through the v0 Supabase redirect proxy, because
 * the production origin has no access to the preview's PKCE verifier cookie.
 */
export function isV0PreviewHost(host?: string | null): boolean {
  const configuredRedirect = process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL?.trim();
  if (!configuredRedirect || !host) return false;
  if (
    process.env.VERCEL_ENV === "production" ||
    process.env.NEXT_PUBLIC_VERCEL_ENV === "production"
  ) {
    return false;
  }

  const hostname = host.toLowerCase().split(":")[0];
  if (hostname === "localhost" || hostname === "127.0.0.1") return false;
  if (hostname === new URL(PRODUCTION_URL).hostname.toLowerCase()) return false;
  if (hostname.endsWith(".vercel.app") || hostname.endsWith(".supabase.co")) return false;

  try {
    const configuredUrl = new URL(configuredRedirect);
    const configuredHost = configuredUrl.hostname.toLowerCase();
    if (
      configuredUrl.protocol !== "https:" ||
      !configuredHost ||
      configuredHost === new URL(PRODUCTION_URL).hostname.toLowerCase() ||
      configuredHost.endsWith(".vercel.app") ||
      configuredHost.endsWith(".supabase.co")
    ) {
      return false;
    }
    return hostname === configuredHost;
  } catch {
    return false;
  }
}

export const siteConfig = {
  name: "ZIKR | ذِكرٌ",
  shortName: "ZIKR",
  description:
    "ZIKR - منصة إسلامية شاملة للقرآن الكريم، الأحاديث النبوية، قصص الأنبياء، ومواقيت الصلاة بتجربة حديثة ومتكاملة.",
  url: PUBLIC_SEO_URL,
  locale: "ar_EG",
  dir: "rtl" as const,
};

export const defaultOgImage = "/branding/og-image.jpg";

import type { Metadata } from "next";

/**
 * Utility/account/search screens are not intended to be SEO landing pages.
 * Public editorial/content sections remain indexable so their substantive
 * content can be discovered by search engines.
 */
const NOINDEX_PATHS = new Set([
  "/admin",
  "/api",
  "/auth",
  "/search",
  "/qibla",
  "/prayer-times",
  "/tasbeeh",
  "/wird/memorization",
  "/wird",
  "/zakat",
  "/offline-library",
  "/settings",
  "/favorites",
  "/profile",
  "/spiritual-ai",
  "/radio",
  "/reciters",
  "/tawasheeh",
  "/kids/puzzle",
  "/kids/progress",
  "/kids/games",
  "/kids/audio",
  "/kids/achievements",
]);

/**
 * A child route that is indexable even though its parent is not.
 *
 * The noindex list matches by prefix, so a route move that puts a public page under a
 * blocked parent silently makes it unindexable and drops it from the sitemap. On
 * 2026-12-12 the taxonomy moved the poetry page to /tawasheeh/poetry, whose parent
 * /tawasheeh is on the list, and the page left the index without anything failing: it
 * still returned 200, and only the sitemap showed it was gone.
 *
 * Named explicitly rather than removing the parent from the list, because the parent's
 * rule may be doing legitimate work and a child needing indexing is not a reason to open
 * a whole section.
 */
const INDEXABLE_CHILD_ROUTES = new Set(["/tawasheeh/poetry"]);

export function isNoindexPath(path: string): boolean {
  const normalized = path.split("?")[0].replace(/\/$/, "") || "/";
  if (INDEXABLE_CHILD_ROUTES.has(normalized)) return false;
  return Array.from(NOINDEX_PATHS).some(
    blockedPath =>
      normalized === blockedPath || normalized.startsWith(`${blockedPath}/`),
  );
}

/**
 * Build consistent page metadata with canonical URL, Open Graph, and Twitter cards.
 * Use for every public page to avoid inheriting the root canonical.
 */
export function pageMetadata(opts: {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
  canonicalPath?: string;
  images?: string[];
}): Metadata {
  const { title, description, path } = opts;
  const shouldNoindex = opts.noindex ?? isNoindexPath(path);

  return {
    title,
    description,
    alternates: { canonical: opts.canonicalPath ?? path },
    robots: shouldNoindex
      ? { index: false, follow: false }
      : {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-image-preview": "large",
            "max-snippet": -1,
            "max-video-preview": -1,
          },
        },
    openGraph: {
      title,
      description,
      url: path,
      type: "website",
      locale: siteConfig.locale,
      siteName: siteConfig.shortName,
      images: (opts.images?.length ? opts.images.map(url => ({ url })) : [{ url: defaultOgImage, width: 1200, height: 630, alt: siteConfig.name }]),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: opts.images?.length ? opts.images : [defaultOgImage],
    },
  };
}

export type AppRoute = {
  path: string;
  label: string;
  sitemap: {
    changeFrequency:
      | "always"
      | "hourly"
      | "daily"
      | "weekly"
      | "monthly"
      | "yearly"
      | "never";
    priority: number;
  };
  nav?: "primary" | "more";
  footer?: "platform" | "tools" | "legal";
};

export const appRoutes = [
  // تيار was published at the owner's instruction on 2026-12-14. It carries the same
  // build-time switch as the route and the catalogue: with NEXT_PUBLIC_TIYAR_FEED unset the
  // page answers 404, and a sitemap entry pointing at a 404 is worse than no entry.
  ...(process.env.NEXT_PUBLIC_TIYAR_FEED === "1"
    ? [{ path: "/tiyar", label: "تيار الذكر", sitemap: { changeFrequency: "daily" as const, priority: 0.8 } }]
    : []),
  { path: "/", label: "الرئيسية", sitemap: { changeFrequency: "weekly", priority: 1 } },
  { path: "/mushaf", label: "المصحف", sitemap: { changeFrequency: "monthly", priority: 0.95 }, nav: "primary", footer: "platform" },
  { path: "/quran", label: "القرآن", sitemap: { changeFrequency: "monthly", priority: 0.9 }, nav: "more", footer: "platform" },
  { path: "/hadith", label: "الأحاديث", sitemap: { changeFrequency: "monthly", priority: 0.9 }, nav: "primary", footer: "platform" },
  { path: "/stories", label: "القصص", sitemap: { changeFrequency: "weekly", priority: 0.8 }, nav: "primary" },
  { path: "/scholars", label: "العلماء", sitemap: { changeFrequency: "monthly", priority: 0.8 }, nav: "primary", footer: "platform" },
  { path: "/prayer-times", label: "مواقيت الصلاة", sitemap: { changeFrequency: "daily", priority: 0.7 }, nav: "primary", footer: "tools" },
  { path: "/qibla", label: "القبلة", sitemap: { changeFrequency: "monthly", priority: 0.6 }, nav: "more" },
  { path: "/adhkar", label: "الأذكار", sitemap: { changeFrequency: "weekly", priority: 0.8 }, nav: "more", footer: "platform" },
  { path: "/dua", label: "الدعاء", sitemap: { changeFrequency: "weekly", priority: 0.8 }, footer: "platform" },
  { path: "/tasbeeh", label: "التسبيح", sitemap: { changeFrequency: "weekly", priority: 0.6 }, nav: "more" },
  { path: "/prophets", label: "قصص الأنبياء", sitemap: { changeFrequency: "monthly", priority: 0.8 }, footer: "platform" },
  { path: "/library", label: "المكتبة", sitemap: { changeFrequency: "daily", priority: 0.8 }, footer: "platform" },
  { path: "/library/knowledge", label: "المواد المعرفية", sitemap: { changeFrequency: "weekly", priority: 0.7 } },
  { path: "/audio", label: "الصوتيات", sitemap: { changeFrequency: "weekly", priority: 0.7 }, footer: "platform" },
  { path: "/knowledge", label: "المنهجية", sitemap: { changeFrequency: "monthly", priority: 0.7 }, footer: "platform" },
  { path: "/videos", label: "الفيديوهات", sitemap: { changeFrequency: "daily", priority: 0.8 } },
  { path: "/layl", label: "دقيقتين مع ليل", sitemap: { changeFrequency: "weekly", priority: 0.7 } },
  { path: "/kids", label: "الأطفال", sitemap: { changeFrequency: "weekly", priority: 0.7 } },
  { path: "/kids/adventures", label: "مغامرات الأطفال", sitemap: { changeFrequency: "weekly", priority: 0.7 } },
  { path: "/kids/games", label: "ألعاب الأطفال", sitemap: { changeFrequency: "weekly", priority: 0.7 } },
  { path: "/kids/characters", label: "شخصيات المسلسلات", sitemap: { changeFrequency: "monthly", priority: 0.6 } },
  { path: "/wird/memorization", label: "خطة الحفظ", sitemap: { changeFrequency: "weekly", priority: 0.6 }, nav: "more", footer: "tools" },
  { path: "/wird", label: "وردي", sitemap: { changeFrequency: "weekly", priority: 0.6 }, footer: "tools" },
  { path: "/occasions", label: "المواسم", sitemap: { changeFrequency: "weekly", priority: 0.7 }, footer: "platform" },
  { path: "/ramadan", label: "رمضان", sitemap: { changeFrequency: "weekly", priority: 0.7 }, footer: "platform" },
  { path: "/zakat", label: "الزكاة", sitemap: { changeFrequency: "monthly", priority: 0.6 }, footer: "tools" },
  { path: "/spiritual-ai", label: "الرفيق الروحاني", sitemap: { changeFrequency: "weekly", priority: 0.6 }, nav: "more", footer: "tools" },
  { path: "/tawasheeh/poetry", label: "الشعر", sitemap: { changeFrequency: "weekly", priority: 0.6 }, nav: "more", footer: "tools" },
  { path: "/competitions", label: "مسابقات", sitemap: { changeFrequency: "weekly", priority: 0.6 }, nav: "more" },
  { path: "/radio", label: "الإذاعة", sitemap: { changeFrequency: "weekly", priority: 0.6 }, nav: "more" },
  { path: "/reciters", label: "القراء", sitemap: { changeFrequency: "monthly", priority: 0.7 } },
  { path: "/tafsir", label: "التفسير", sitemap: { changeFrequency: "monthly", priority: 0.7 } },
  { path: "/companions", label: "الصحابة", sitemap: { changeFrequency: "monthly", priority: 0.7 } },
  { path: "/battles", label: "الغزوات والفتوحات", sitemap: { changeFrequency: "monthly", priority: 0.6 } },
  { path: "/battles/conquests", label: "الفتوحات", sitemap: { changeFrequency: "monthly", priority: 0.6 } },
  { path: "/tawasheeh", label: "التواشيح والشعر", sitemap: { changeFrequency: "weekly", priority: 0.6 } },
  { path: "/search", label: "بحث", sitemap: { changeFrequency: "daily", priority: 0.7 }, nav: "more", footer: "tools" },
  { path: "/offline-library", label: "المحفوظ بلا إنترنت", sitemap: { changeFrequency: "weekly", priority: 0.5 }, footer: "tools" },
  { path: "/settings", label: "الإعدادات", sitemap: { changeFrequency: "monthly", priority: 0.4 }, footer: "tools" },
  { path: "/favorites", label: "المفضلة", sitemap: { changeFrequency: "weekly", priority: 0.4 }, nav: "more" },
  { path: "/profile", label: "الملف الشخصي", sitemap: { changeFrequency: "weekly", priority: 0.4 } },
  { path: "/about", label: "عن المنصة", sitemap: { changeFrequency: "yearly", priority: 0.5 }, footer: "legal" },
  { path: "/about/founder", label: "عن المؤسس", sitemap: { changeFrequency: "monthly", priority: 0.5 }, footer: "legal" },
  { path: "/contact", label: "تواصل معنا", sitemap: { changeFrequency: "yearly", priority: 0.5 }, footer: "legal" },
  { path: "/platform", label: "دليل المنصة", sitemap: { changeFrequency: "yearly", priority: 0.4 }, footer: "legal" },
  { path: "/faq", label: "الأسئلة الشائعة", sitemap: { changeFrequency: "yearly", priority: 0.4 }, footer: "legal" },
  { path: "/privacy", label: "سياسة الخصوصية", sitemap: { changeFrequency: "yearly", priority: 0.3 }, footer: "legal" },
  { path: "/editorial-policy", label: "معايير التحرير والمصادر", sitemap: { changeFrequency: "yearly", priority: 0.5 }, footer: "legal" },
  { path: "/terms", label: "الشروط والأحكام", sitemap: { changeFrequency: "yearly", priority: 0.3 }, footer: "legal" },
] as const satisfies readonly AppRoute[];

export const staticRoutes = appRoutes.map(route => route.path);
export const navigationRoutes = appRoutes.filter(route => "nav" in route);
export const footerRoutes = appRoutes.filter(route => "footer" in route);
