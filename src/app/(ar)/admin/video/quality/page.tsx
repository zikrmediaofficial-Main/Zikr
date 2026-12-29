// resource-gate: cost requests=4 bytes=60000
//
// Tabs, not two pages: /admin/video/qa answered "is the output good" and /admin/video/performance
// answered "which hook performs", and each page already linked to the other, which is what a single
// question asked twice looks like. The shell costs one request for the guard; the checks tab adds
// the admin snapshot, the performance tab adds its three reads, and the heavier of the two is what
// the declaration has to cover.
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { VideoQualityPanel } from "@/features/admin/components/video-quality-panel";
import { VideoPerformancePanel } from "@/features/admin/components/video-performance-panel";

import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
export const metadata: Metadata = { title: "الجودة والأداء | الأدمن" };

type TabKey = "checks" | "performance";

const TABS: readonly { key: TabKey; label: string; description: string }[] = [
  { key: "checks", label: "الجودة", description: "الفحوص التي يمر بها كل طلب قبل اعتباره مكتملًا" },
  { key: "performance", label: "الأداء", description: "مشاهدات كل نوع افتتاحية على المقاس" },
];

/**
 * الجودة والأداء: صفحة واحدة بتبويبين.
 *
 * كانت صفحتين (/admin/video/qa و/admin/video/performance) تتبادلان الروابط. صارتا تبويبين،
 * والعنوانان القديمان يحوّلان إلى التبويب الصحيح، فلا رابط ينكسر.
 */
export default async function VideoQualityPage({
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
      back={{ href: "/admin/video", label: "العودة إلى مصنع الفيديو" }}
      eyebrow={<>VIDEO QUALITY AND PERFORMANCE</>}
  title="الجودة والأداء"
  description={<>ما يمر به كل فيديو قبل اعتباره مكتملًا، وما تقيسه المشاهدات بعد النشر: الفحوص ونوع الافتتاحية في مكان واحد.</>}
/>

      <nav aria-label="تبويبات الجودة والأداء" className="flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const isActive = tab.key === active.key;
          return (
            <Link
              key={tab.key}
              href={`/admin/video/quality?tab=${tab.key}`}
              aria-current={isActive ? "page" : undefined}
              className={`rounded-xl border px-4 py-2 text-sm transition-colors ${isActive ? "border-brand-gold/40 bg-brand-gold/15 text-brand-gold" : "border-brand-gold/15 text-brand-cream/60 hover:border-brand-gold/30 hover:text-brand-gold"}`}
            >
              <span className="font-semibold">{tab.label}</span>
              <span className="mr-2 text-[11px] text-brand-cream/40">{tab.description}</span>
            </Link>
          );
        })}
      </nav>

      {active.key === "performance" ? <VideoPerformancePanel /> : <VideoQualityPanel />}
    </Container>
  );
}
