import type { Metadata } from "next";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { SiteAudioManager } from "@/features/admin/components/site-audio-manager";

import { Container } from "@/components/ui/container";
import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
export const metadata: Metadata = { title: "إدارة الصوت والأذان | الأدمن" };

export default async function SiteAudioAdminPage() {
  await requireAdminPermission("audio.read");
  return (
    <Container className="max-w-5xl py-8 sm:py-10" dir="rtl">
      <AdminPageHeader
        eyebrow="إدارة الصوت"
        title="مقاطع الأذان والتذكير"
        description="إدارة الصوت الذي يسمعه مستخدمو منصة ذِكر."
      />
      <SiteAudioManager />
    </Container>
  );
}
