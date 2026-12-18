import { AuthStateProvider } from "./auth-state-provider";
import { LaylShelf } from "@/features/spiritual-ai/private-items/shelf";
import dynamic from 'next/dynamic';
import { Footer } from './footer';
import { Navbar } from './navbar';
import { LanguageProvider } from './language-provider';
import { DEFAULT_LOCALE, type Locale } from '@/lib/i18n';
import { EditorialBlocks } from '@/components/content/editorial-blocks';
import { InAppHidden } from './in-app-hidden';
import { ShellFrame } from './shell-frame';
import { parseSiteExperience } from '@/lib/omnis/site-experience';
import { getChromeSettings, sectionOrderFrom, sectionVisibilityFrom } from '@/features/site-content/services/site-content';
import { SITE_CATALOG, getCatalogItemKey } from '@/lib/navigation/catalog';

const InstallPrompt = dynamic(
  () => import('./install-prompt').then((module) => module.InstallPrompt),
);
const OfflineIndicator = dynamic(
  () => import('@/features/offline/components/offline-indicator').then((module) => module.OfflineIndicator),
);
const NotificationPermissionBanner = dynamic(
  () =>
    import('./notification-permission-banner').then(
      (module) => module.NotificationPermissionBanner,
    ),
);

export async function SiteShell({
  children,
  locale,
}: {
  children: React.ReactNode;
  /** Locale of the route tree this shell renders in. The URL owns the locale, so
   * the shell no longer needs the cookie for it; the cookie stays a preference. */
  locale?: Locale;
}) {
  const initialLocale: Locale = locale ?? DEFAULT_LOCALE;
  // Nothing here reads cookies or headers: the shell must stay static so every
  // page under it can be prerendered and served from the asset cache. The
  // account state is resolved in the browser by AuthNavActions instead.
  // The shell reads the chrome settings in one request and derives nav visibility and order
  // from the same row, so a render asks the database once for settings instead of four times.
  const chrome = await getChromeSettings();
  const socialSettings = chrome.social ?? null;
  const experienceSetting = chrome.site_experience ?? null;
  const sectionVisibility = sectionVisibilityFrom(chrome.section_visibility ?? null);
  const sectionOrder = sectionOrderFrom(chrome.section_visibility ?? null);
  const labelOverrides = parseSiteExperience(experienceSetting).labels;
  const hiddenHrefs = SITE_CATALOG.flatMap((group) => group.items)
    .filter((item) => sectionVisibility[getCatalogItemKey(item.href)] === false)
    .map((item) => item.href);

  return (
    <LanguageProvider initialLocale={initialLocale}>
      <AuthStateProvider>
        <ShellFrame>
          <a
            href="#main-content"
            className="sr-only z-[100] rounded-md bg-background px-4 py-3 text-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:outline-none focus:ring-2 focus:ring-primary"
          >
            {initialLocale === 'ar' ? 'تخطي إلى المحتوى' : 'Skip to content'}
          </a>
          <Navbar locale={initialLocale} hiddenHrefs={hiddenHrefs} sectionOrder={sectionOrder} labelOverrides={labelOverrides} />
          <main id="main-content" tabIndex={-1}>
            {children}
            <EditorialBlocks locale={initialLocale} />
          </main>
          <Footer socialLinks={{
            facebookPageUrl: socialSettings?.facebookPageUrl,
            youtubeChannelUrl: socialSettings?.youtubeChannelUrl,
            instagramUrl: socialSettings?.instagramUrl,
            twitterUrl: socialSettings?.twitterUrl,
            xUrl: socialSettings?.xUrl,
          }} hiddenHrefs={hiddenHrefs} sectionOrder={sectionOrder} />
          {/* Non-critical client integrations stay code-split from the shell. */}
          <NotificationPermissionBanner />
          <InAppHidden>
            <InstallPrompt />
          </InAppHidden>
          <OfflineIndicator />
          <LaylShelf locale={initialLocale} />
        </ShellFrame>
      </AuthStateProvider>
    </LanguageProvider>
  );
}
