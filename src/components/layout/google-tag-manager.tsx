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

export function GoogleTagManager() {
  const pathname = usePathname();
  if (pathname?.startsWith("/admin")) return null;

  return (
    <>
      <Script
        id="gtm-container"
        strategy="afterInteractive"
        dangerouslySetInnerHTML={{
          __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_CONTAINER_ID}');`,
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
