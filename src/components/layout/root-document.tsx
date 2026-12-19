import { GoogleTagManager } from "@/components/layout/google-tag-manager";
import { ROUTE_FALLBACK_GUARD_SHA256 } from "@/lib/route-fallback-guard-hash";
import type { Metadata, Viewport } from "next";
import { adsenseAccountMetaForDeployment } from "@/lib/ads/adsense-meta";
import { serializeJsonLd } from "@/lib/json-ld";
import { SiteShell } from "@/components/layout/site-shell";

import { defaultOgImage, siteConfig } from "@/lib/site";
import { DeferredRuntime } from "@/components/layout/deferred-runtime";
import { BehaviorAnalytics } from "@/components/layout/behavior-analytics";
import { OfflineNavigationGuard } from "@/components/layout/offline-navigation-guard";
import { NativeCapacitorBridgeLoader } from "@/components/layout/native-capacitor-bridge-loader";
import { SettingsSync } from "@/features/settings/components/settings-sync";
import { WebAdvertisingRuntime } from "@/components/layout/web-advertising-runtime";
import { localeMeta, type Locale } from "@/lib/i18n";
import { getChromeSettings } from "@/features/site-content/services/site-content";
import { buildThemeCss, parseSiteExperience } from "@/lib/omnis/site-experience";
import { Amiri, Noto_Naskh_Arabic, Noto_Sans_Arabic } from "next/font/google";

export const notoNaskhArabic = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  display: "swap",
  variable: "--font-noto-arabic-loaded",
  fallback: ["Noto Sans Arabic", "Arial", "Tahoma", "sans-serif"],
});

// Amiri is the scripture face in «نور»: Quran text, hadith and the mushaf.
export const amiri = Amiri({
  subsets: ["arabic"],
  weight: ["400", "700"],
  display: "swap",
  variable: "--font-amiri-loaded",
  preload: false,
  fallback: ["Noto Naskh Arabic", "serif"],
});

// Self-hosted (no render-blocking @import from fonts.googleapis.com) and with
// size-adjusted fallbacks, which prevents the large layout shift on font swap.
export const notoSansArabic = Noto_Sans_Arabic({
  subsets: ["arabic"],
  display: "swap",
  variable: "--font-noto-sans-arabic-loaded",
  preload: false, // only a glyph fallback; Naskh is the primary face, so do not spend early bandwidth on it
  fallback: ["Arial", "Tahoma", "sans-serif"],
});


export const rootViewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export async function buildRootMetadata(locale: Locale): Promise<Metadata> {
  // Locale is fixed per route tree, so nothing here reads the request: that is what
  // lets public content routes render statically and cache at the edge.
  const htmlLocale = localeMeta[locale].htmlLocale;
  const adsenseOther = adsenseAccountMetaForDeployment({
    vercelEnv: process.env.VERCEL_ENV,
    client: process.env.NEXT_PUBLIC_ADSENSE_CLIENT,
  });
  const isEnglish = locale === "en";
  // One read for the whole chrome: seo, social, site_experience and section_visibility arrive
  // together, so the head, the shell and the theme cost one statement per render rather than
  // one each. See getChromeSettings.
  const chrome = await getChromeSettings();
  const seo = chrome.seo ?? null;
  const social = chrome.social ?? null;

  const defaultTitle = isEnglish ? "ZIKR | Islamic Platform" : siteConfig.name;
  const defaultDescription = isEnglish
    ? "ZIKR is a comprehensive Islamic platform for Quran, Hadith, Prophets, prayer times, remembrance, learning, and family-friendly content."
    : siteConfig.description;
  const configuredTitle = typeof seo?.title === "string" ? seo.title.trim() : "";
  const configuredDescription = typeof seo?.description === "string" ? seo.description.trim() : "";
  const name = !isEnglish && configuredTitle ? configuredTitle : defaultTitle;
  const description = !isEnglish && configuredDescription ? configuredDescription : defaultDescription;
  const ogTitle = typeof social?.ogTitle === "string" && social.ogTitle.trim()
    ? social.ogTitle.trim()
    : name;
  const ogDescription = typeof social?.ogDescription === "string" && social.ogDescription.trim()
    ? social.ogDescription.trim()
    : description;
  const configuredImage = typeof social?.ogImageUrl === "string" ? social.ogImageUrl.trim() : "";
  // Older site settings can still point to the removed, oversized default preview.
  const isLegacyDefaultOgImage = /(?:^|\/)branding\/og-image\.png(?:[?#].*)?$/i.test(configuredImage);
  const normalizedConfiguredImage = isLegacyDefaultOgImage ? defaultOgImage : configuredImage;
  const ogImage = (normalizedConfiguredImage.startsWith("/") && !normalizedConfiguredImage.startsWith("//")) || /^https:\/\//i.test(normalizedConfiguredImage)
    ? normalizedConfiguredImage
    : defaultOgImage;
  const rawKeywords = seo?.keywords;
  const keywords = Array.isArray(rawKeywords)
    ? rawKeywords.filter((item): item is string => typeof item === "string" && Boolean(item.trim()))
    : typeof rawKeywords === "string"
      ? rawKeywords.split(",").map(item => item.trim()).filter(Boolean)
      : undefined;

  return {
    metadataBase: new URL(siteConfig.url),
    // Server-rendered publisher meta for the Google crawler (canonical host, not the app WebView).
    other: adsenseOther,
    verification: {
      google: [
        // The owner's Search Console property. Added as a THIRD tag rather than replacing the two
        // below: they may still be verifying something, and removing someone else's verification to
        // add this one is a trade nobody asked for. Google accepts several tags on one page and
        // picks the one that matches the property being verified.
        "y_beuagoJs-7DdOETm2J_4dz0I0WYhG5UBjgELzynTY",
        "wq9nowZwnBPIzL-Er-1I1Va4CMv-RQ4QqtEsIbdO8fs",
        "Of0DQJPyryp-UqLB2Xdr5bDSkQbm_rU7bjbL6l8uGCs",
      ],
    },
    title: {
      default: name,
      template: `%s | ${siteConfig.shortName}`,
    },
    description,
    ...(keywords?.length ? { keywords } : {}),
    // Canonicals and og:url are route-specific; setting either here would be
    // inherited by child pages and incorrectly point them at the homepage.
    openGraph: {
      title: ogTitle,
      description: ogDescription,
      type: "website",
      locale: htmlLocale.replace("-", "_"),
      siteName: siteConfig.shortName,
      images: [{ url: ogImage, width: 1200, height: 630, alt: ogTitle }],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: ogDescription,
      images: [ogImage],
    },
  };
}

function buildJsonLd(locale: "ar" | "en") {
  const isEnglish = locale === "en";
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": siteConfig.url + "/#website",
        name: isEnglish ? "ZIKR | Islamic Platform" : siteConfig.name,
        url: siteConfig.url,
        description: isEnglish ? "ZIKR Islamic platform" : siteConfig.description,
        inLanguage: isEnglish ? "en" : "ar",
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: siteConfig.url + "/search?q={search_term_string}",
          },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "Organization",
        "@id": siteConfig.url + "/#organization",
        name: siteConfig.shortName,
        url: siteConfig.url,
        logo: siteConfig.url + "/branding/logo-gold.webp",
      },
    ],
  };
}

export async function RootDocument({
  locale,
  children,
  chrome = "site",
}: {
  locale: Locale;
  children: React.ReactNode;
  /**
   * Which document this is.
   *
   * "site" is the public site: the shell with the navbar, the footer, the install prompt and the
   * analytics runtimes. "panel" is the admin panel, which must not wear any of that: a signed-in
   * operator reading «تسجيل الدخول» in the header of the page whose own bar says super admin is
   * being told two opposite things about their session. The panel draws its own chrome in
   * src/app/(admin)/admin/layout.tsx, so here it gets a document and nothing else.
   */
  chrome?: "site" | "panel";
}) {
  const { dir, lang } = localeMeta[locale];
  const panel = chrome === "panel";
  const jsonLd = buildJsonLd(locale);
  const themeCss = buildThemeCss(parseSiteExperience((await getChromeSettings()).site_experience).colors);

  return (
    <html
      lang={lang}
      dir={dir}
      data-scroll-behavior="smooth"
      className={`bg-[var(--paper,#fbf7ef)] ${notoNaskhArabic.variable} ${notoSansArabic.variable} ${amiri.variable}`}
      suppressHydrationWarning={true}
    >
      <head>
        <meta name="theme-color" content="#0E4B45" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta
          name="apple-mobile-web-app-status-bar-style"
          content="black-translucent"
        />
        <meta
          name="apple-mobile-web-app-title"
          content={siteConfig.shortName}
        />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png" />
        <link rel="icon" type="image/png" sizes="16x16" href="/icons/favicon-16.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        {/* The panel has its own manifest (set by the admin layout's metadata), so the public
            site's manifest link is not printed here: two manifest links make the browser pick
            one at random and the admin can end up installing the public site. */}
        {panel ? null : <link rel="manifest" href="/manifest.webmanifest" />}
        {/* Same-origin, so it survives a blocked inline script or a failed hydration: if the
            route fallback is still on screen after a full load, it reloads once, then offers
            a real retry instead of an endless spinner. */}
        <script
          src="/loading-guard.js"
          integrity={ROUTE_FALLBACK_GUARD_SHA256}
          crossOrigin="anonymous"
          defer
        />
        {themeCss ? <style dangerouslySetInnerHTML={{ __html: themeCss }} /> : null}
      </head>
      <body
        className={[
          locale === "ar" ? "font-arabic antialiased" : "font-sans antialiased",
          notoNaskhArabic.variable,
          notoSansArabic.variable,
          amiri.variable,
        ].join(" ")}
      >
        {panel ? children : (
          <>
            <WebAdvertisingRuntime />
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
            />
            <OfflineNavigationGuard />
            <GoogleTagManager />
            <SiteShell locale={locale}>{children}</SiteShell>
            <NativeCapacitorBridgeLoader />
            <SettingsSync />
            <DeferredRuntime />
            <BehaviorAnalytics />
          </>
        )}
      </body>
    </html>
  );
}
