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

const permissionsFor = (key: string) =>
  [...new Set((ADMIN_NAVIGATION.find((group) => group.key === key)?.items ?? []).map((item) => item.permission))];

/**
 * بيانات ملكية الوحدات ومصادرها. المسارات نفسها لا تُنسخ هنا؛ تُقرأ من
 * ADMIN_NAVIGATION حتى لا ينفصل سجل الوحدات عن القائمة أو تتكرر المسارات.
 *
 * مالك الوحدة هو أقل دور يغطي كل صلاحياتها. وستّ وحدات فقط: نفس الستة التي
 * يراها المشرف في الشريط، لأن سجلًا يفصل ما يراه عن ما يملكه هو سجل يُخالف الواقع
 * بعد أول تعديل.
 */
export const ADMIN_MODULES: readonly AdminModuleDefinition[] = [
  {
    key: "now",
    label: "الآن",
    description: "ما يجري الآن: حالة النشر، والطوابير، والتنبيهات، والتذكيرات، وصحة النظام، ومركز القيادة.",
    basePath: "/admin",
    routes: routesFor("now"),
    permission: "dashboard.view",
    permissions: permissionsFor("now"),
    sourceTables: ["admin_audit_events", "admin_queue_alert_deliveries", "admin_queue_alert_rules", "video_publish_slots"],
    ownerRole: "super_admin",
    status: "active",
  },
  {
    key: "publishing",
    label: "النشر",
    description: "النشر: التحكم بأوقات النشر ومفاتيحه، والنشر الاجتماعي والمكتوب، وحملات الإشعارات.",
    basePath: "/admin/video/control-centre",
    routes: routesFor("publishing"),
    permission: "social.manage",
    permissions: permissionsFor("publishing"),
    sourceTables: ["video_publish_slots", "video_publish_slot_versions", "social_publish_queue", "social_sync_jobs", "admin_settings"],
    ownerRole: "super_admin",
    status: "active",
  },
  {
    key: "content",
    label: "المحتوى",
    description: "المحتوى: المكتبة والتحرير والبحث، والمعرفة الإسلامية، والتصنيفات والأقسام والمناسبات، والمصادر، وعالم الأطفال.",
    basePath: "/admin/content",
    routes: routesFor("content"),
    permission: "battles.manage",
    permissions: permissionsFor("content"),
    sourceTables: ["content_library", "articles", "stories", "content_publish_queue", "content_translation_queue", "content_sources", "hadiths", "duas", "prophets", "kids_content", "kids_games", "kids_game_levels", "kids_game_questions", "kids_game_results"],
    ownerRole: "content_manager",
    status: "active",
  },
  {
    key: "production",
    label: "الإنتاج",
    description: "الإنتاج: الفيديو من الطلب إلى النشر، والصوت والتلاوات، ومكتبة الوسائط والذاكرة الداخلية.",
    basePath: "/admin/video",
    routes: routesFor("production"),
    permission: "audio.manage",
    permissions: permissionsFor("production"),
    sourceTables: ["video_generation_requests", "videos", "video_templates", "video_template_versions", "media_assets", "quran_audio", "site_audio_assets", "tawasheeh"],
    ownerRole: "super_admin",
    status: "active",
  },
  {
    key: "measurement",
    label: "القياس",
    description: "القياس: تحليلات المنصة والأطفال والجمهور، وتحسين الظهور والبيانات الوصفية.",
    basePath: "/admin/analytics",
    routes: routesFor("measurement"),
    permission: "analytics.read",
    permissions: permissionsFor("measurement"),
    sourceTables: ["admin_page_views", "site_settings", "articles", "videos"],
    ownerRole: "seo_manager",
    status: "active",
  },
  {
    key: "system",
    label: "النظام",
    description: "النظام: الصحة، والمستخدمون والأدوار، والأمن وسجل التدقيق، والإصدار وأندرويد، والإعدادات والأسرار، وأدوات أومنيس.",
    basePath: "/admin/health",
    routes: routesFor("system"),
    permission: "android.manage",
    permissions: permissionsFor("system"),
    sourceTables: ["profiles", "admin_role_assignments", "admin_settings", "admin_audit_events", "omnis_plan_entries"],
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
