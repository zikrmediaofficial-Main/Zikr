// resource-gate: cost requests=2 bytes=30000
// the step reads the profile and the saved settings once, so one render is two Supabase reads and about 30 KB of HTML
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Container } from "@/components/ui/container";
import { pageMetadata } from "@/lib/site";
import { getCurrentProfileData } from "@/features/profile/services/profile";
import { getCurrentSettings } from "@/features/settings/services/user-settings";
import { SettingsOnboarding } from "@/features/settings/components/settings-onboarding";
import { DEFAULT_SETTINGS } from "@/features/settings/services/settings-document";

export const metadata: Metadata = pageMetadata({
  title: "خطوات البداية",
  description: "أربع خطوات قصيرة تظبط بيها ذِكر على مقاسك: اسمك، مكانك، تنبيهاتك، وخطوتك الأولى.",
  path: "/onboarding",
  noindex: true,
});

export default async function OnboardingPage() {
  const [profileData, settings] = await Promise.all([getCurrentProfileData(), getCurrentSettings()]);
  if (!profileData) redirect("/auth/login?next=/onboarding");

  return (
    <Container className="max-w-2xl space-y-6 py-10 sm:py-14">
      <SettingsOnboarding
        initial={settings ?? DEFAULT_SETTINGS}
        userId={profileData.user.id}
      />
    </Container>
  );
}
