import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import AdminVideoStudioClient from "@/features/admin/video-studio/components/admin-video-studio-client";
import StudioPanelTabs from "@/features/admin/video-studio/components/studio-panel-tabs";
import AssetsPanel from "@/features/admin/video-studio/panels/assets-panel";
import ScriptsPanel from "@/features/admin/video-studio/panels/scripts-panel";
import SourcesPanel from "@/features/admin/video-studio/panels/sources-panel";
import VisualsPanel from "@/features/admin/video-studio/panels/visuals-panel";
import VoicesPanel from "@/features/admin/video-studio/panels/voices-panel";
import { PurgeGeneratedVideosControl } from "@/features/admin/components/purge-generated-videos-control";
import LaylProgramPanel from "@/features/admin/video-studio/components/layl-program-panel";
import ProphetsPanel from "@/features/admin/video-studio/components/prophets-panel";
import {
  HadyGenerator,
  KidsGenerator,
  PromoGenerator,
  ProphetGenerator,
} from "@/features/admin/video-studio/components/advanced-video-generators";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";

export const dynamic = "force-dynamic";

/**
 * The video studio is one page with panels.
 *
 * Sources, narration, voices, visuals and asset rights used to be five separate
 * admin pages. An operator checking which source a verse came from had to leave
 * the studio and come back to a form he had already half filled. They are panels
 * here now: the creation panel keeps its state while another panel is open.
 * `?panel=` opens a panel directly, so the old door URLs and the links from the
 * audio and automation screens still land on the right thing.
 */
export default async function AdminVideoStudioPage({
  searchParams,
}: {
  searchParams?: Promise<{ panel?: string; spaceError?: string }>;
}) {
  const admin = await requireAdminPermission("video.read");
  // Viewing the studio is a read. Destroying generated media is not: the purge control is the one
  // affordance on this page that deletes things, so a reader does not get to see a button whose
  // only outcome is a refusal.
  const canManage = hasAdminPermission(admin.role, "video.manage");
  const params = (await searchParams) ?? {};

  return (
    <Container className="py-8">
      <StudioPanelTabs
        initial={typeof params.panel === "string" ? params.panel : undefined}
        tabs={[
          {
            id: "create",
            label: "إنشاء فيديو",
            content: (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Link
                    href="/admin/video/studio/curated"
                    className="rounded-xl border border-brand-gold/20 px-4 py-2 text-sm text-brand-gold hover:bg-brand-gold/10"
                  >
                    مكتبة المحتوى الموثق
                  </Link>
                  {canManage ? <PurgeGeneratedVideosControl /> : null}
                </div>
                <AdminVideoStudioClient />
              </div>
            ),
          },
          { id: "sources", label: "المصادر", content: <SourcesPanel /> },
          { id: "scripts", label: "النصوص", content: <ScriptsPanel /> },
          { id: "voices", label: "الأصوات", content: <VoicesPanel /> },
          {
            id: "visuals",
            label: "المرئيات",
            content: (
              <VisualsPanel
                spaceError={typeof params.spaceError === "string" ? params.spaceError : undefined}
              />
            ),
          },
          { id: "assets", label: "الأصول والحقوق", content: <AssetsPanel /> },
          // The five families used to sit in a collapsed disclosure at the bottom
          // of the create panel, labelled as not part of the six steps. They are
          // peers now: each one is a generator that makes a real film, so it gets
          // a place beside the panels rather than a footnote under the form.
          { id: "layl", label: "ليل", content: <LaylProgramPanel /> },
          { id: "hady", label: "هادي", content: <HadyGenerator /> },
          { id: "prophets", label: "قصص الأنبياء", content: <ProphetsPanel /> },
          { id: "prophets-clay", label: "قصص الأنبياء بالصلصال", content: <ProphetGenerator /> },
          { id: "kids", label: "قصص الأطفال", content: <KidsGenerator /> },
          { id: "promos", label: "الحملات", content: <PromoGenerator /> },
        ]}
      />
    </Container>
  );
}
