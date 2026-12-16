export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { Container } from "@/components/ui/container";
import { pageMetadata } from "@/lib/site";
import { getCurrentProfileData } from "@/features/profile/services/profile";
import { getCurrentSettings } from "@/features/settings/services/user-settings";
import { SettingsHub } from "@/features/settings/components/settings-hub";
import { ChangePasswordSection } from "@/features/auth/components/change-password-section";
import { getRecitersFromDb } from "@/features/quran/services/quran-server";
import { DEFAULT_SETTINGS } from "@/features/settings/services/settings-document";
import { LocaleLink as Link } from "@/components/layout/locale-link";

export const metadata: Metadata = pageMetadata({
  title: "الإعدادات",
  description: "كل إعدادات ذِكر في مكان واحد، محفوظة في حسابك وتتبعك على أي جهاز.",
  path: "/settings",
  noindex: true,
});

/**
 * /settings stays a real route: it renders the same hub the profile page hosts,
 * so no old link, bookmark or in-app deep link lands on a dead page. Signed-out
 * visitors get the explanation and the way in, not an empty form that cannot save.
 */
export default async function SettingsPage() {
  const [profileData, settings, reciters] = await Promise.all([
    getCurrentProfileData(),
    getCurrentSettings(),
    getRecitersFromDb(),
  ]);

  return (
    <Container className="max-w-3xl space-y-6 py-10 sm:py-14">
      {settings && profileData ? (
        <>
          <SettingsHub
            initial={settings ?? DEFAULT_SETTINGS}
            userId={profileData.user.id}
            reciters={(reciters ?? []).map((reciter) => ({ code: reciter.code, nameAr: reciter.nameAr }))}
          />
          <ChangePasswordSection />
        </>
      ) : (
        <div className="space-y-4 rounded-2xl border border-brand-gold/20 bg-white/60 p-6 text-center">
          <h1 className="text-2xl font-bold text-brand-gold">الإعدادات</h1>
          <p className="leading-8 text-brand-cream/70">
            الإعدادات بتتحفظ في حسابك عشان تلاقيها على أي جهاز. سجّل الدخول الأول، وبعدها
            هتلاقي كل حاجة هنا وفي صفحة الملف الشخصي.
          </p>
          <Link
            href="/auth/login?next=/settings"
            className="inline-flex min-h-11 items-center rounded-full bg-brand-gold px-5 font-semibold text-brand-emeraldDeep"
          >
            تسجيل الدخول
          </Link>
        </div>
      )}
    </Container>
  );
}
