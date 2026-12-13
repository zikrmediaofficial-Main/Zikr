import {
  hasAdminPermission,
  type AdminPermission,
  type AdminRole,
} from "@/features/admin/services/permissions";

export const ADMIN_DASHBOARD_COUNT_PERMISSIONS = {
  articles: "content.manage",
  stories: "content.manage",
  content_library: "library.manage",
  hadiths: "knowledge.manage",
  duas: "knowledge.manage",
  prophets: "prophets.manage",
  companions: "knowledge.manage",
  scholars: "knowledge.manage",
  quran_surahs: "audio.manage",
  quran_reciters: "audio.manage",
  quran_audio: "audio.manage",
  tawasheeh: "audio.manage",
  site_audio_assets: "audio.manage",
  kids_content: "kids.manage",
  kids_games: "kids.manage",
  kids_game_levels: "kids.manage",
  videos: "video.manage",
  media_assets: "media.manage",
  profiles: "users.read",
  video_generation_requests: "video.manage",
  admin_audit_events: "audit.read",
} as const satisfies Readonly<Record<string, AdminPermission>>;

export type AdminDashboardCountSection = {
  key: string;
  title: string;
  description: string;
  tables: readonly string[];
};

/**
 * جدول بلا صلاحية مرتبطة كان يُسقَط بصمت من اللوحة: يختفي العدّاد ولا يقول أحد لماذا.
 * الصمت هنا أسوأ من الرقم الناقص، لأن القارئ يستنتج أن الجدول لا وجود له. صار
 * يُعاد في `unmapped` مع سببه، ويُعرض «غير متاح» بدل أن يختفي.
 */
export type AdminDashboardUnmappedCount<TCount> = TCount & {
  unavailableReason: "no_permission_mapping";
};

export function getVisibleAdminDashboardCountSections<
  TCount extends { table: string },
  TSection extends AdminDashboardCountSection,
>(
  role: AdminRole,
  sections: readonly TSection[],
  counts: readonly TCount[],
): Array<TSection & { values: TCount[]; unmapped: AdminDashboardUnmappedCount<TCount>[] }> {
  return sections
    .map((section) => {
      const inSection = counts.filter((count) => section.tables.includes(count.table));
      const values = inSection.filter((count) => {
        const permission = ADMIN_DASHBOARD_COUNT_PERMISSIONS[
          count.table as keyof typeof ADMIN_DASHBOARD_COUNT_PERMISSIONS
        ];
        return permission ? hasAdminPermission(role, permission) : false;
      });
      const unmapped = inSection
        .filter(
          (count) =>
            !ADMIN_DASHBOARD_COUNT_PERMISSIONS[
              count.table as keyof typeof ADMIN_DASHBOARD_COUNT_PERMISSIONS
            ],
        )
        .map((count) => ({ ...count, unavailableReason: "no_permission_mapping" as const }));
      return { ...section, values, unmapped };
    })
    .filter((section) => section.values.length > 0 || section.unmapped.length > 0);
}

export type AdminVideoQueueStatusSnapshot = {
  counts: Record<string, number>;
  available: boolean;
} | null;

export type AdminVideoQueueOverview = {
  unavailable: string[];
  videoGeneration: Record<string, number>;
  generatedAt: string;
};

/**
 * The live admin overview exposes only the internal video queue. Delegated
 * roles without video.manage receive no counts; the retired external social
 * publishing queue is intentionally not part of this dashboard API.
 */
export function buildAdminVideoQueueOverview(
  role: AdminRole,
  video: AdminVideoQueueStatusSnapshot,
  generatedAt: string,
): AdminVideoQueueOverview {
  const canReadVideo = hasAdminPermission(role, "video.manage");
  const videoAvailable = canReadVideo && video?.available === true;

  return {
    unavailable: videoAvailable ? [] : ["video_generation_requests"],
    videoGeneration: videoAvailable && video ? video.counts : {},
    generatedAt,
  };
}
