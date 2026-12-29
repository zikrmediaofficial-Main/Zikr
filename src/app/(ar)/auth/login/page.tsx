import { Suspense } from "react";
import type { Metadata } from "next";

import { LoginLocaleGate } from "./login-locale-gate";

/**
 * The sign-in page, prerendered and answered from the asset layer.
 *
 * It used to read three request-scoped things on the server: `headers()` for a host check,
 * `searchParams` to pick the form's language, and `searchParams` again for the tab title. Any one
 * of those makes the route dynamic, and on the Workers Free plan a dynamic page is a page that can
 * be killed: measured 2026-12-29, this route answered in 450 ms with no cache header on every one
 * of 1,783 requests a day, and died as error 1102 on some of them. The 10 ms CPU ceiling is smaller
 * than the framework's own startup, so there is no cheaper render to be had here - the only two
 * states a public page can be in are static and "can be killed".
 *
 * So nothing request-scoped is read on the server any more:
 *
 * - The host check only ever fired under `process.env.VERCEL_ENV === "production"` with a
 *   `.vercel.app` host, which is dead code on Cloudflare Workers. It is gone rather than ported.
 * - `next` and `lang` are read in the browser, in LoginLocaleGate, which is where the form already
 *   read `next` for its hidden field and its Google button.
 * - The title is bilingual and neutral instead of being guessed from the query string. An English
 *   reader sees "Sign in" in the tab; the trade is that the tab is also Arabic, on a page whose
 *   form is English. That is a deliberate one-line trade, not an oversight: a per-language tab
 *   title is only worth a render per visit if the render is free, and it is not.
 *
 * The auth layout still carries `robots: { index: false }` and is merged with this metadata.
 */
export const metadata: Metadata = {
  title: "تسجيل الدخول | Sign in | ZIKR",
  description: "تسجيل الدخول وإنشاء حساب في منصة ZIKR. Sign in to or create an account on ZIKR.",
};

export default function Page() {
  // useSearchParams needs a Suspense boundary to keep the route prerenderable.
  return (
    <Suspense fallback={null}>
      <LoginLocaleGate />
    </Suspense>
  );
}
