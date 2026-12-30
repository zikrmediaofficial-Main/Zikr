// resource-gate: cost requests=4 bytes=190000
//
// Tabs, not three pages: the library, the clips shelf and the curated texts were three separate
// screens that each answered "what video material do I have?" from a different angle. The shell
// costs one request for the guard plus the panel's own reads; the library tab still declares the
// three reads it has always made, and the clips and curated tabs are lighter than it.
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { VideoLibraryPanel } from "@/features/admin/components/video-library-panel";
import { VideoClipsPanel } from "@/features/admin/components/video-clips-panel";
import { VideoCuratedPanel } from "@/features/admin/components/video-curated-panel";

import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
import { AdminTabBar } from "@/features/admin/components/ui/admin-tab-bar";
export const metadata: Metadata = { title: "مكتبات الفيديو | الأدمن" };

type TabKey = "library" | "clips" | "curated";

const TABS: readonly { key: TabKey; label: string; description: string }[] = [
  { key: "library", label: "المكتبة", description: "أفلام الحملات والخلفيات وحلقات البرامج" },
  { key: "clips", label: "المقاطع الجاهزة", description: "مقاطع Cloudinary وحقوقها" },
  { key: "curated", label: "المحتوى الموثق", description: "نصوص دينية مقفلة على مصادرها وقصص أطفال" },
];

/**
 * مكتبات الفيديو: صفحة واحدة بثلاثة تبويبات.
 *
 * كانت ثلاث صفحات (/admin/video/library، /admin/video/clips، /admin/video/studio/curated)
 * تعرض المادة نفسها من ثلاث زوايا. صارت تبويبات، والعنوانان القديمان يحوّلان إلى التبويب
 * الصحيح، فلا رابط ينكسر. كل لوحة تحرس صلاحيتها بنفسها كما كانت.
 */
export default async function VideoLibraryPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  await requireAdminPermission("video.read");
  const params = searchParams ? await searchParams : {};
  const active = TABS.find((tab) => tab.key === params.tab) ?? TABS[0];

  return (
    <Container className="space-y-6 py-8 text-right" dir="rtl">
      <AdminPageHeader
      eyebrow={<>VIDEO LIBRARIES</>}
  title="مكتبات الفيديو"
  description={<>كل مادة الفيديو في مكان واحد: الأفلام والحلقات، والمقاطع الجاهزة بحقوقها، والنصوص الموثقة بمصادرها.</>}
/>

      <AdminTabBar
        label="تبويبات مكتبات الفيديو"
        items={TABS}
        active={active.key}
        hrefFor={(key) => `/admin/video/library?tab=${key}`}
      />

      {active.key === "clips" ? <VideoClipsPanel /> : active.key === "curated" ? <VideoCuratedPanel /> : <VideoLibraryPanel />}
    </Container>
  );
}
