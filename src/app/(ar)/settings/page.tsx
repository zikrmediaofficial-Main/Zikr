export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { headers } from "next/headers";
import { Container } from "@/components/ui/container";
import { pageMetadata } from "@/lib/site";
import { carriesReaderIdentityCookie } from "@/lib/worker-cache-policy";
import { SettingsHub } from "@/features/settings/components/settings-hub";
import { ChangePasswordSection } from "@/features/auth/components/change-password-section";
import { DEFAULT_SETTINGS } from "@/features/settings/services/settings-document";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { getRequestLocale } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/messages";

export const metadata: Metadata = pageMetadata({
  title: "الإعدادات",
  description: "كل إعدادات ذِكر في مكان واحد، محفوظة في حسابك وتتبعك على أي جهاز.",
  path: "/settings",
  noindex: true,
});

/**
 * The account reads, and the modules that serve them, only when there is a reader to read for.
 *
 * This route is one of the few pages on the site that renders on the Worker for every request
 * rather than being answered by the asset layer, and the free plan allows 10 ms of CPU per
 * invocation. Two of its three reads were unconditional: getCurrentProfileData() and
 * getCurrentSettings() both call supabase.auth.getUser() (the same call twice), and
 * getRecitersFromDb() reads quran_reciters - 38 KB of public data, ~300 ms at the origin, the same
 * answer for every visitor - which the signed-out page does not render at all. Together with the
 * module graph those services pull in (quran-server and its 48 KB fallback tables among them) that
 * was work on the request path for a reader who is not signed in.
 *
 * So the page asks the one question it can answer without the database first. The rule is the same
 * one the Worker cache uses to decide a request carries an identity (worker-cache-policy), so a
 * request that carries no reader cookie is treated as signed out here exactly as it is refused a
 * cached page there. The heavy imports are dynamic so a signed-out render never evaluates them.
 */
async function readAccountSettings() {
  // The hub only needs the reader id; the full profile payload (favorites, progress and role)
  // was four extra authenticated reads on every settings render. Decode the cookie locally here.
  // getCurrentSettings still verifies the user with Supabase Auth before reading any private data.
  const [{ getNavSessionUser }, { getCurrentSettings }] = await Promise.all([
    import("@/lib/supabase/server"),
    import("@/features/settings/services/user-settings"),
  ]);

  const [user, settings] = await Promise.all([getNavSessionUser(), getCurrentSettings()]);
  return { user, settings };
}

/**
 * /settings stays a real route: it renders the same hub the profile page hosts,
 * so no old link, bookmark or in-app deep link lands on a dead page. Signed-out
 * visitors get the explanation and the way in, not an empty form that cannot save.
 */
export default async function SettingsPage() {
  // The signed-out branch is the page an English visitor actually sees, and it used to be Arabic in
  // both trees: this route is a generated /en mirror of this component, so hardcoded Arabic here is
  // an Arabic wall inside an English nav and footer. The copy comes from the catalogue so the two
  // languages cannot drift apart again.
  const locale = await getRequestLocale();
  const requestHeaders = await headers();
  const carriesReader = carriesReaderIdentityCookie(requestHeaders.get("cookie"));

  const account = carriesReader ? await readAccountSettings() : null;
  const user = account?.user ?? null;
  const settings = account?.settings ?? null;

  return (
    <Container className="max-w-3xl space-y-6 py-10 sm:py-14">
      {settings && user ? (
        <>
          <SettingsHub
            initial={settings ?? DEFAULT_SETTINGS}
            userId={user.id}
          />
          <ChangePasswordSection />
        </>
      ) : (
        <div className="space-y-4 rounded-2xl border border-brand-gold/20 bg-white/60 p-6 text-center">
          <h1 className="text-2xl font-bold text-brand-gold">{t(locale, "settings.signed-out.title")}</h1>
          <p className="leading-8 text-brand-cream/70">{t(locale, "settings.signed-out.body")}</p>
          <Link
            href="/auth/login?next=/settings"
            className="inline-flex min-h-11 items-center rounded-full bg-brand-gold px-5 font-semibold text-brand-emeraldDeep"
          >
            {t(locale, "settings.signed-out.sign-in")}
          </Link>
        </div>
      )}
    </Container>
  );
}
