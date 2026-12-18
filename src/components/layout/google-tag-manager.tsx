"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";

/**
 * The owner's Google Tag Manager container.
 *
 * One container, so a future tag does not need a deploy - which matters while a deploy takes half an
 * hour. It also gives him a second Search Console verification route: the Tag Manager method verifies
 * as soon as the container is live, so the meta tag and this are two ways to the same answer and
 * neither is wasted.
 *
 * It does NOT load on /admin. Analytics that counts the admin console as readers is analytics nobody
 * can trust, and the admin views are ours, not his audience's.
 *
 * The CSP already allows this host: googletagmanager.com is in script-src, img-src, connect-src and
 * frame-src in src/lib/csp.ts, so the container is not silently blocked - which is the failure mode
 * that costs a day when it happens. Region hosts for GA4 are allowed too (see the same file).
 */
export const GTM_CONTAINER_ID = "GTM-5KMW9PXL";

/**
 * The GA4 web stream's measurement ID, loaded directly as well as through the container.
 *
 * Through the container alone, analytics only works once a GA4 tag exists inside it AND has been
 * published - two steps in a web interface. Loaded directly, data flows the moment the deploy lands.
 * Both together is standard: GA4 de-duplicates by measurement ID.
 */
export const GA4_MEASUREMENT_ID = "G-9MCS2Z7PDKY";

/**
 * Where analytics_storage defaults to denied: the EEA member states, the UK and Switzerland - the
 * jurisdictions where consent is required before a measurement is stored. Google publishes the list;
 * this is it in ISO 3166-1 alpha-2 form.
 */
export const CONSENT_DENIED_REGIONS = [
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT",
  "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO",
  "GB", "CH",
];

export function GoogleTagManager() {
  const pathname = usePathname();
  if (pathname?.startsWith("/admin")) return null;

  return (
    <>
      {/* Consent Mode v2 defaults, set BEFORE either tag loads: the ordering is the whole mechanism.
          No ads run here and none will, so the three ad signals are denied everywhere. Analytics is
          granted by default and denied for the EEA, the UK and Switzerland, which is lawful without a
          banner - a visitor there is simply not measured until they opt in, and for a site with no
          ads that costs nothing we need. A banner would be a product decision nobody asked for and
          would change the reading experience on a religious site.

          The region list is the documented shape: one global default, then a region-scoped default.
          A second config call per region is not the same thing and does not compose.

          THE CONDITION TO REMEMBER: these defaults live in the one component that emits the tags, so
          they cannot be separated from them by accident. If a second path to GTM is ever added - a
          marketing page, an embed, anything that loads the container outside this component - the
          consent default has to move with it, or that path measures people without one. */}
      <Script
        id="consent-default"
        strategy="beforeInteractive"
        dangerouslySetInnerHTML={{
          __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'granted'});
gtag('consent','default',{region:${JSON.stringify(CONSENT_DENIED_REGIONS)},ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied'});`,
        }}
      />
      <Script
        id="gtm-container"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_CONTAINER_ID}');`,
        }}
      />
      <Script
        id="ga4-loader"
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA4_MEASUREMENT_ID}`}
      />
      <Script
        id="ga4-config"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA4_MEASUREMENT_ID}');`,
        }}
      />
      <noscript>
        <iframe
          src={`https://www.googletagmanager.com/ns.html?id=${GTM_CONTAINER_ID}`}
          height="0"
          width="0"
          style={{ display: "none", visibility: "hidden" }}
          title="Google Tag Manager"
        />
      </noscript>
    </>
  );
}
