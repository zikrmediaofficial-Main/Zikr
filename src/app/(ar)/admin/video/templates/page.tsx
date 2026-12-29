import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { videoAreaAccess } from "@/features/admin/video-control/video-area-access";
import { ReadOnlyNote } from "@/features/admin/video-control/read-only-note";
import { getRequestLocale } from "@/lib/i18n/server";
import TemplateStudioClient from "@/features/admin/video-templates/components/template-studio-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "استوديو القوالب | الأدمن" };

export default async function VideoFactoryTemplatesPage() {
  const admin = await requireAdminPermission("video.read");
  const access = videoAreaAccess(admin.role);
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  return (
    <Container className={`space-y-8 py-10 ${isEnglish ? "text-left" : "text-right"}`} dir={isEnglish ? "ltr" : "rtl"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/video" className="text-xs text-brand-gold/60 hover:text-brand-gold">{isEnglish ? "← Back to Video Factory" : "← العودة إلى مصنع الفيديو"}</Link>
        <Link href="/admin/video/quality?tab=checks" className="text-xs text-brand-cream/50 hover:text-brand-gold">{isEnglish ? "Quality Center" : "مركز الجودة"}</Link>
      </div>
      {!access.canManage ? <ReadOnlyNote /> : null}
      <TemplateStudioClient locale={locale} canManage={access.canManage} />
    </Container>
  );
}
