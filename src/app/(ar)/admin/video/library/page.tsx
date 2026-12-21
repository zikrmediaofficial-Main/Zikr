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
      <header className="space-y-2">
        <p className="text-xs tracking-[0.2em] text-ink-faint">VIDEO LIBRARIES</p>
        <h1 className="text-3xl font-bold text-brand-gold">مكتبات الفيديو</h1>
        <p className="max-w-3xl text-sm leading-7 text-brand-cream/55">
          كل مادة الفيديو في مكان واحد: الأفلام والحلقات، والمقاطع الجاهزة بحقوقها، والنصوص الموثقة بمصادرها.
        </p>
      </header>

      <nav aria-label="تبويبات مكتبات الفيديو" className="flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const isActive = tab.key === active.key;
          return (
            <Link
              key={tab.key}
              href={`/admin/video/library?tab=${tab.key}`}
              aria-current={isActive ? "page" : undefined}
              className={`rounded-xl border px-4 py-2 text-sm transition-colors ${isActive ? "border-brand-gold/40 bg-brand-gold/15 text-brand-gold" : "border-brand-gold/15 text-brand-cream/60 hover:border-brand-gold/30 hover:text-brand-gold"}`}
            >
              <span className="font-semibold">{tab.label}</span>
              <span className="mr-2 text-[11px] text-brand-cream/40">{tab.description}</span>
            </Link>
          );
        })}
      </nav>

      {active.key === "clips" ? <VideoClipsPanel /> : active.key === "curated" ? <VideoCuratedPanel /> : <VideoLibraryPanel />}
    </Container>
  );
}
