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
 * والتحليلات)، يكون المالك هو المدير الأعلى، وتبقى صلاحية كل صفحة هي ما يحكم
 * الوصول إليها فعليًا.
 */
export const ADMIN_MODULES: readonly AdminModuleDefinition[] = [
  {
    key: "today",
    label: "اليوم",
    description: "لوحة التحكم ومركز القيادة والطوابير والتنبيهات والتذكيرات وصحة النظام.",
    basePath: "/admin",
    routes: routesFor("today"),
    permission: "dashboard.view",
    permissions: ["dashboard.view", "system.manage", "notifications.manage"],
    sourceTables: ["admin_audit_events", "admin_queue_alert_deliveries", "admin_queue_alert_rules"],
    ownerRole: "super_admin",
    status: "active",
  },
  {
    key: "content",
    label: "المحتوى",
    description: "المكتبة والتحرير والتصنيفات والأقسام والبحث، ومصادر المحتوى والمعرفة والأنبياء والغزوات.",
    basePath: "/admin/content",
    routes: routesFor("content"),
    permission: "content.manage",
    permissions: ["content.manage", "library.manage", "knowledge.manage", "sections.manage", "sources.manage", "prophets.manage", "battles.manage"],
    sourceTables: ["content_library", "articles", "stories", "content_publish_queue", "content_translation_queue", "content_sources", "hadiths", "duas", "prophets"],
    ownerRole: "content_manager",
    status: "active",
  },
  {
    key: "production",
    label: "الإنتاج",
    description: "الفيديو من الطلب إلى النشر، والصوت والتلاوات، ومكتبة الوسائط والذاكرة الداخلية.",
    basePath: "/admin/video",
    routes: routesFor("production"),
    permission: "video.manage",
    permissions: ["video.read", "video.manage", "audio.manage", "media.manage", "system.manage"],
    sourceTables: ["video_generation_requests", "videos", "video_templates", "video_template_versions", "media_assets", "quran_audio", "site_audio_assets", "tawasheeh"],
    ownerRole: "super_admin",
    status: "active",
  },
  {
    key: "publishing",
    label: "النشر والتحليلات",
    description: "النشر الاجتماعي والمكتوب، وحملات الإشعارات، وتحليلات المنصة والظهور والنمو والإيرادات.",
    basePath: "/admin/social",
    routes: routesFor("publishing"),
    permission: "social.manage",
    permissions: ["social.manage", "social.publish", "analytics.read", "site.metadata.manage", "system.manage"],
    sourceTables: ["social_publish_queue", "social_sync_jobs", "social_platform_credentials", "articles", "videos"],
    ownerRole: "super_admin",
    status: "active",
  },
  {
    key: "kids",
    label: "عالم الأطفال",
    description: "محتوى الأطفال والألعاب والمستويات والأصول والتحليلات.",
    basePath: "/admin/kids",
    routes: routesFor("kids"),
    permission: "kids.manage",
    permissions: ["kids.manage"],
    sourceTables: ["kids_content", "kids_games", "kids_game_levels", "kids_game_questions", "kids_game_results"],
    ownerRole: "moderator",
    status: "active",
  },
  {
    key: "techops",
    label: "التشغيل التقني",
    description: "أدوات أومنيس للمشروع والصفحات وسير العمل وقاعدة البيانات والوكلاء والكود والسحابة، وتجربة الموقع والتشغيل الآلي وحدود الخطط.",
    basePath: "/admin/omnis/project",
    routes: routesFor("techops"),
    permission: "system.manage",
    permissions: ["system.manage"],
    sourceTables: ["admin_settings", "omnis_plan_entries", "admin_audit_events"],
    ownerRole: "super_admin",
    status: "active",
  },
  {
    key: "system",
    label: "النظام",
    description: "التدقيق والإصدار والمستخدمون والأمن وإعدادات النظام وأندرويد ومتغيرات التشغيل.",
    basePath: "/admin/audit",
    routes: routesFor("system"),
    permission: "audit.read",
    permissions: ["audit.read", "release.manage", "users.read", "users.roles", "security.manage", "android.manage", "settings.manage"],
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
