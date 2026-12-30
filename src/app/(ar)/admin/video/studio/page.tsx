import type { Metadata } from "next";
import type { ReactNode } from "react";

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import AdminVideoStudioClient from "@/features/admin/video-studio/components/admin-video-studio-client";
import StudioPanelTabs, {
  type StudioPanelGroup,
} from "@/features/admin/video-studio/components/studio-panel-tabs";
import AssetsPanel from "@/features/admin/video-studio/panels/assets-panel";
import ScriptsPanel from "@/features/admin/video-studio/panels/scripts-panel";
import SourcesPanel from "@/features/admin/video-studio/panels/sources-panel";
import FactoryPanel from "@/features/admin/video-studio/panels/factory-panel";
import VisualsPanel from "@/features/admin/video-studio/panels/visuals-panel";
import VoicesPanel from "@/features/admin/video-studio/panels/voices-panel";
import { PurgeGeneratedVideosControl } from "@/features/admin/components/purge-generated-videos-control";
import LaylProgramPanel from "@/features/admin/video-studio/components/layl-program-panel";
import SeriesLibraryPanel from "@/features/admin/video-studio/panels/series-library-panel";
import ProphetsPanel from "@/features/admin/video-studio/components/prophets-panel";
import {
  HadyGenerator,
  KidsGenerator,
  PromoGenerator,
  ProphetGenerator,
} from "@/features/admin/video-studio/components/advanced-video-generators";
import {
  STUDIO_GROUPS,
  STUDIO_LIBRARY_DOORS,
} from "@/features/admin/video-studio/config/studio-groups";
import { loadControlCentre } from "@/features/admin/video-control/control-centre";
import { getAdminSettings } from "@/features/admin/services/platform";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { hasAdminPermission } from "@/features/admin/services/permissions";
import { ReadOnlyNote } from "@/features/admin/video-control/read-only-note";
import { resolveVideoDailyCap } from "@/features/videos/services/video-daily-cap";

export const dynamic = "force-dynamic";

/**
 * The studio is one page in three groups.
 *
 * Sources, narration, voices, visuals and asset rights used to be five separate admin pages; they
 * became panels here so a half-filled form survives a lookup. Twelve panels then sat in one
 * scrolling row that needed 1,161px inside a 934px column: the last panels were reachable only by
 * dragging the row sideways, which on a phone is indistinguishable from scrolling the page.
 *
 * Three groups, because there are three intents: making something new, reusing what exists, and
 * changing how the factory behaves. The shape lives in config/studio-groups.ts so the dashboard
 * counts the same panels this page renders. `?panel=` still opens any panel directly, and the
 * group holding it opens with it.
 */
export const metadata: Metadata = { title: "استوديو الفيديو | الأدمن" };

export default async function AdminVideoStudioPage({
  searchParams,
}: {
  searchParams?: Promise<{
    panel?: string;
    spaceError?: string;
    studioError?: string;
    studioQueued?: string;
    studioPublished?: string;
  }>;
}) {
  const admin = await requireAdminPermission("video.read");
  // Viewing the studio is a read. Destroying generated media is not: the purge control is the one
  // affordance on this page that deletes, so a reader does not get a button whose only outcome is
  // a refusal.
  const canManage = hasAdminPermission(admin.role, "video.manage");
  // The four times the summary prints come from the schedule the control centre edits and the
  // scheduler reads - not from the seed constant, which says of itself that nothing deciding a
  // publish time may read it. A failed read is null, and the summary says so rather than printing
  // four numbers that are not the schedule.
  // The number the factory reads, so the summary shows one value a person can change instead of the
  // ceiling twice. A failed read is null and the box says «غير مضبوط» rather than printing a guess.
  const dailyTarget = await getAdminSettings()
    .then((settings) => {
      const raw = settings["video_automation_daily_target"];
      const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw.trim()) : Number.NaN;
      return Number.isSafeInteger(value) ? value : null;
    })
    .catch(() => null);
  const publishSlots = await loadControlCentre()
    .then((snapshot) =>
      snapshot.slots.state === "ok"
        ? snapshot.slots.value.filter((slot) => slot.enabled).map((slot) => slot.timeLabel)
        : null,
    )
    .catch(() => null);
  // The cap, not the target, is what a day can hold: the worker seeds one request per publish
  // moment it can name, so the ceiling is the smaller of the programme times and the publisher's
  // own. Read from the same schedule the summary prints, so changing a time changes this line.
  const dailyCap = resolveVideoDailyCap({
    publisherMoments: publishSlots === null ? null : publishSlots.length,
    target: dailyTarget,
  });
  const params = (await searchParams) ?? {};

  const libraries = (
    <div className="grid gap-3 sm:grid-cols-2">
      {STUDIO_LIBRARY_DOORS.map((door) => (
        <Link
          key={door.href}
          href={door.href}
          className="rounded-2xl border border-brand-gold/15 bg-black/15 p-4 transition hover:border-brand-gold/30 hover:bg-brand-gold/5"
        >
          <span className="block text-base font-bold text-brand-cream">{door.title}</span>
          <span className="mt-2 block text-sm leading-6 text-brand-cream/55">{door.body}</span>
        </Link>
      ))}
    </div>
  );

  // Every generator and every editor in this studio is a write surface. A reader gets the reason in
  // place of the panel, because a form whose submit refuses is worse than no form: it reads as a
  // broken panel rather than as a permission the person does not have.
  const writable = (node: ReactNode) => (canManage ? node : <ReadOnlyNote />);

  const panels: Record<string, ReactNode> = {
    create: (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-end gap-2">
          {/* The types screen is the row-per-type surface: the plan, the look and the times of every type
              in one place. It sits beside the generator rather than inside a settings panel because it is
              where a type is configured before anything is generated from it. */}
          <Link
            href="/admin/video/types"
            className="rounded-xl border border-brand-gold/20 px-4 py-2 text-sm text-brand-gold hover:bg-brand-gold/10"
          >
            أنواع الفيديو
          </Link>
          <Link
            href="/admin/video/library?tab=curated"
            className="rounded-xl border border-brand-gold/20 px-4 py-2 text-sm text-brand-gold hover:bg-brand-gold/10"
          >
            مكتبة المحتوى الموثق
          </Link>
          {canManage ? <PurgeGeneratedVideosControl /> : null}
        </div>
        {/* The generator is a write surface from top to bottom: there is no read-only version of it
            worth showing, so a reader gets the reason instead of a form whose submit would refuse. */}
        {canManage ? <AdminVideoStudioClient publishSlots={publishSlots} dailyTarget={dailyTarget}
            dailyCap={dailyCap} /> : <ReadOnlyNote />}
      </div>
    ),
    layl: writable(<LaylProgramPanel />),
    hady: writable(<HadyGenerator />),
    prophets: writable(<ProphetsPanel />),
    "prophets-clay": writable(<ProphetGenerator />),
    kids: writable(<KidsGenerator />),
    promos: writable(<PromoGenerator />),
    series: writable(
      <SeriesLibraryPanel
        error={typeof params.studioError === "string" ? params.studioError : undefined}
        queued={typeof params.studioQueued === "string" ? params.studioQueued : undefined}
        published={typeof params.studioPublished === "string" ? params.studioPublished : undefined}
        // Publishing to a channel is a second permission: managing the studio is not the same as
        // spending a channel's quota, so the button is offered only to an account that holds both.
        canPublish={hasAdminPermission(admin.role, "social.publish")}
      />,
    ),
    libraries,
    factory: writable(<FactoryPanel />),
    sources: writable(<SourcesPanel />),
    scripts: writable(<ScriptsPanel />),
    voices: writable(<VoicesPanel />),
    visuals: writable(
      <VisualsPanel
        spaceError={typeof params.spaceError === "string" ? params.spaceError : undefined}
      />,
    ),
    assets: writable(<AssetsPanel />),
  };

  const groups: StudioPanelGroup[] = STUDIO_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    hint: group.hint,
    tabs: group.tabs.map((tab) => ({ id: tab.id, label: tab.label, content: panels[tab.id] })),
  }));

  return (
    <Container className="space-y-6 py-8 text-right" dir="rtl">
      <header className="space-y-2">
        <p className="text-xs tracking-[0.22em] text-ink-faint">ZIKR VIDEO STUDIO</p>
        <h1 className="text-3xl font-bold text-brand-gold">استوديو الفيديو</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          ثلاث مجموعات: التوليد، المكتبة، الضبط. اختر المجموعة أولاً، ثم اللوحة التي تريدها.
        </p>
      </header>
      <StudioPanelTabs
        initial={typeof params.panel === "string" ? params.panel : undefined}
        groups={groups}
      />
    </Container>
  );
}
