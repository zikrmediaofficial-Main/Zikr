import { ADMIN_NAVIGATION } from "@/features/admin/config/navigation";
import type { AdminPermission } from "@/features/admin/services/permissions";

export type AdminModuleStatus = "active" | "transition" | "retired";
export type AdminModuleDefinition = {
  key: string;
  label: string;
  description: string;
  basePath: string;
  routes: readonly string[];
  permission: AdminPermission;
  permissions: readonly AdminPermission[];
  sourceTables: readonly string[];
  ownerRole: string;
  status: AdminModuleStatus;
};

const routesFor = (key: string) =>
  ADMIN_NAVIGATION.find((group) => group.key === key)?.items.map((item) => item.href) ?? [];

/**
 * بيانات ملكية الوحدات ومصادرها. المسارات نفسها لا تُنسخ هنا؛ تُقرأ من
 * ADMIN_NAVIGATION حتى لا ينفصل سجل الوحدات عن القائمة أو تتكرر المسارات.
 *
 * مالك الوحدة هو أقل دور يغطي كل صلاحياتها. وحيث لا يغطي أي دور مُفوَّض كل
 * الصلاحيات في وحدة واحدة (الإنتاج يجمع الفيديو والصوت، والنشر يجمع الاجتماعي
 * والمواعيد والتحليلات)، يكون المالك هو المدير الأعلى، وتبقى صلاحية كل صفحة هي
 * ما يحكم الوصول إليها فعليًا.
 *
 * الوحدات هنا هي نفس أقسام ADMIN_NAVIGATION بنفس الترتيب. قسم «اليوم» لم يبقَ
 * وحدة مستقلة: لوحة التحكم ملكها «التشغيل» وهي مسجلة فيه.
 */
/**
 * The rule this catalog is built on, recorded here because it stops being cosmetic the day anyone
 * renders it as navigation: a module is a group of pages one role can enter end to end.
 *
 * Today nothing renders it. Its only readers are the breadcrumb label lookup and
 * scripts/verify-admin-module-registry.ts, so a permission listed in a module describes that module
 * rather than granting anything - access is decided per page by requireAdminPermission.
 *
 * On the day it becomes navigation, the two OMNIS pages (/admin/omnis/studio and /admin/omnis/pages,
 * both guarded with system.read) move to the system module rather than the content module carrying on
 * listing system.read: they are platform-wide views, which is what system is for.
 */
export const ADMIN_MODULES: readonly AdminModuleDefinition[] = [
  {
    key: "content",
    label: "المحتوى",
    description: "المحتوى والمكتبة والتحرير والتصنيفات والمناسبات والربط والأقسام وبنية الموقع ومنشئ الصفحات والبحث.",
    basePath: "/admin/content",
    routes: routesFor("content"),
    permission: "content.read",
    // system.read is carried in with /admin/omnis/studio and /admin/omnis/pages: those two pages guard
    // themselves with it, and a module list that omitted it would describe a catalog nobody can open.
    permissions: ["content.read", "content.manage", "library.manage", "knowledge.read", "knowledge.manage", "sections.read", "sections.manage", "system.read"],
    sourceTables: ["content_library", "articles", "stories", "content_publish_queue", "content_translation_queue", "content_relations", "categories"],
    // No delegated role holds both the content permissions and system.read, so the owner is the super
    // admin, exactly as production and publishing already are. Access itself is still decided per page.
    ownerRole: "super_admin",
    status: "active",
  },
  {
    key: "sources",
    label: "المصادر والسيرة",
    description: "مصادر المحتوى وحقوقها، والمعرفة الإسلامية، والسيرة النبوية، والأنبياء والغزوات.",
    basePath: "/admin/sources",
    routes: routesFor("sources"),
    permission: "sources.read",
    permissions: ["sources.read", "sources.manage", "knowledge.read", "knowledge.manage", "prophets.read", "prophets.manage", "battles.read", "battles.manage"],
    sourceTables: ["content_sources", "hadiths", "duas", "prophets", "battles"],
    ownerRole: "content_manager",
    status: "active",
  },
  {
    key: "production",
    label: "الإنتاج",
    description: "الفيديو من الطلب إلى النشر، والصوت والتلاوات، ومكتبة الوسائط والذاكرة الداخلية.",
    basePath: "/admin/video",
    routes: routesFor("production"),
    permission: "video.read",
    permissions: ["video.read", "video.manage", "audio.read", "audio.manage", "media.read", "media.manage", "system.read", "system.manage"],
    sourceTables: ["video_generation_requests", "videos", "video_templates", "video_template_versions", "media_assets", "quran_audio", "site_audio_assets", "tawasheeh"],
    ownerRole: "super_admin",
    status: "active",
  },
  {
    key: "publishing",
    label: "النشر",
    description: "النشر الاجتماعي والمكتوب، ومواعيد النشر، وحملات الإشعارات، والتحليلات والظهور.",
    basePath: "/admin/social",
    routes: routesFor("publishing"),
    permission: "social.read",
    permissions: ["social.read", "social.manage", "social.publish", "video.read", "analytics.read", "site.metadata.read", "site.metadata.manage", "system.read", "system.manage"],
    sourceTables: ["social_publish_queue", "social_sync_jobs", "social_platform_credentials", "video_publish_schedule", "articles", "videos"],
    ownerRole: "super_admin",
    status: "active",
  },
  {
    key: "kids",
    label: "عالم الأطفال",
    description: "محتوى الأطفال والألعاب والمستويات والأصول.",
    basePath: "/admin/kids",
    routes: routesFor("kids"),
    permission: "kids.read",
    permissions: ["kids.read", "kids.manage"],
    sourceTables: ["kids_content", "kids_games", "kids_game_levels", "kids_game_questions", "kids_game_results"],
    ownerRole: "moderator",
    status: "active",
  },
  {
    key: "operations",
    label: "التشغيل",
    description: "لوحة التحكم والطوابير وصحة النظام والتنبيهات والتذكيرات والتشغيل الآلي وسير العمل والسحابة والتحليلات.",
    basePath: "/admin",
    routes: routesFor("operations"),
    permission: "dashboard.view",
    permissions: ["dashboard.view", "system.read", "system.manage", "notifications.read", "notifications.manage", "analytics.read"],
    sourceTables: ["admin_audit_events", "admin_queue_alert_deliveries", "admin_queue_alert_rules", "admin_settings"],
    ownerRole: "super_admin",
    status: "active",
  },
  {
    key: "system",
    label: "النظام",
    description: "التدقيق والإصدار وأندرويد وحالة المشروع والمستخدمون والأمن وإعدادات النظام وحدود الخطط ومتغيرات التشغيل وتجربة الموقع.",
    basePath: "/admin/audit",
    routes: routesFor("system"),
    permission: "audit.read",
    permissions: ["audit.read", "release.read", "release.manage", "android.read", "android.manage", "users.read", "users.roles", "security.read", "security.manage", "settings.read", "settings.manage", "system.read"],
    sourceTables: ["profiles", "admin_role_assignments", "admin_settings", "admin_audit_events"],
    ownerRole: "super_admin",
    status: "active",
  },
] as const;

// Legacy admin route files are retired; ADMIN_NAVIGATION is the only route registry.

export function getAdminModule(pathname: string) {
  const matches = ADMIN_MODULES.map((module) => ({
    module,
    route: module.routes
      .filter((route) => pathname === route || pathname.startsWith(`${route}/`))
      .sort((a, b) => b.length - a.length)[0],
  })).filter((entry): entry is { module: AdminModuleDefinition; route: string } => Boolean(entry));
  return matches.sort((a, b) => b.route.length - a.route.length)[0]?.module ?? null;
}
