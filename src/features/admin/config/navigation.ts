import type { AdminPermission } from "@/features/admin/services/permissions";

export type AdminNavigationItem = {
  href: string;
  label: string;
  permission: AdminPermission;
  /** Stable icon key resolved by the admin shell; keeps presentation out of route logic. */
  icon: string;
  /**
   * A door is drawn in the sidebar at all times. A page without it is a child of the door
   * above it in the same section, and is drawn only while that door's subtree is the one
   * being worked in.
   *
   * This is what let the sidebar go from 62 entries to 22 without deleting a page: the
   * route stays, the gate stays, the palette still finds it, and the sidebar stops paying
   * for it on every screen. The page-by-page inventory found 62 entries for six jobs; the
   * list was the machine's capability tree, not the operator's day.
   */
  door?: true;
};

export type AdminNavigationGroup = {
  key: string;
  label: string;
  icon: string;
  items: readonly AdminNavigationItem[];
};

/**
 * المصدر الوحيد لمسارات لوحة الإدارة الظاهرة.
 *
 * كل صفحة تشغيلية لها مالك واضح وصلاحية وأيقونة موحدة. لا توجد صفحات تحويل أو
 * روابط قديمة؛ هذه القائمة هي المصدر الوحيد للمسارات الإدارية النشطة.
 *
 * ستة أقسام بدل سبعة: «اليوم» صار «الآن»، و«النشر» انفصل عن «الإنتاج» لأن التحكم
 * بالنشر هو العمل اليومي وليس صفحة فرعية من التصنيع، و«القياس» صار قسمًا مستقلًا،
 * و«عالم الأطفال» صار بابًا داخل المحتوى.
 */
export const ADMIN_NAVIGATION: readonly AdminNavigationGroup[] = [
  {
    key: "now",
    label: "الآن",
    icon: "activity",
    items: [
      { href: "/admin", label: "لوحة اليوم", permission: "dashboard.view", icon: "layout-dashboard", door: true, },
      { href: "/admin/queues", label: "مركز الطوابير", permission: "dashboard.view", icon: "list-checks", door: true, },
      { href: "/admin/notifications", label: "التنبيهات", permission: "notifications.manage", icon: "bell", door: true, },
      { href: "/admin/reminders", label: "التذكيرات", permission: "notifications.manage", icon: "bell", },
      { href: "/admin/notes", label: "الملاحظات", permission: "dashboard.view", icon: "list-todo", door: true, },
    ],
  },
  {
    key: "publishing",
    label: "النشر",
    icon: "send",
    items: [
      { href: "/admin/video/control-centre", label: "مركز التحكم بالنشر", permission: "video.read", icon: "gauge", door: true, },
      { href: "/admin/social", label: "مركز النشر الاجتماعي", permission: "social.manage", icon: "send", door: true, },
      { href: "/admin/social/written-studio", label: "مصنع المنشورات المكتوبة", permission: "social.manage", icon: "file-text", },
      { href: "/admin/omnis/push", label: "حملات الإشعارات", permission: "system.manage", icon: "megaphone", door: true, },
    ],
  },
  {
    key: "content",
    label: "المحتوى",
    icon: "file-text",
    items: [
      { href: "/admin/content", label: "إدارة المحتوى", permission: "content.manage", icon: "file-text", door: true, },
      { href: "/admin/library", label: "مكتبة المحتوى", permission: "library.manage", icon: "library", },
      { href: "/admin/editorial", label: "التحرير والنشر", permission: "knowledge.manage", icon: "pen-line", },
      { href: "/admin/search", label: "البحث والفهرسة", permission: "content.manage", icon: "search", },
      { href: "/admin/knowledge", label: "المعرفة الإسلامية", permission: "knowledge.manage", icon: "book-open", door: true, },
      { href: "/admin/prophets", label: "الأنبياء", permission: "prophets.manage", icon: "users", },
      { href: "/admin/battles", label: "الغزوات", permission: "battles.manage", icon: "swords", },
      { href: "/admin/categories", label: "التصنيفات", permission: "content.manage", icon: "tags", door: true, },
      { href: "/admin/sections", label: "الأقسام وترتيبها", permission: "sections.manage", icon: "panels-top-left", },
      { href: "/admin/relations", label: "الربط بين المحتوى", permission: "content.manage", icon: "share-2", },
      { href: "/admin/occasions", label: "المناسبات", permission: "content.manage", icon: "calendar", },
      { href: "/admin/sources", label: "مصادر المحتوى", permission: "sources.manage", icon: "bookmark", door: true, },
      { href: "/admin/kids", label: "محتوى الأطفال", permission: "kids.manage", icon: "baby", door: true, },
      { href: "/admin/kids/games", label: "الألعاب", permission: "kids.manage", icon: "gamepad-2", },
      { href: "/admin/kids/levels", label: "المستويات", permission: "kids.manage", icon: "layers", },
      { href: "/admin/kids/assets", label: "الأصول", permission: "kids.manage", icon: "image", },
    ],
  },
  {
    key: "production",
    label: "الإنتاج",
    icon: "clapperboard",
    items: [
      { href: "/admin/video", label: "مركز الفيديو والإنتاج", permission: "video.read", icon: "clapperboard", door: true, },
      { href: "/admin/video/requests", label: "طلبات الفيديو والطابور", permission: "video.read", icon: "list-todo", },
      { href: "/admin/video/studio", label: "استوديو الفيديو", permission: "video.read", icon: "wand-sparkles", },
      { href: "/admin/video/studio/curated", label: "المحتوى الموثق للفيديو", permission: "video.read", icon: "badge-check", },
      { href: "/admin/video/clips", label: "مكتبة المقاطع الجاهزة", permission: "video.read", icon: "clapperboard", },
      { href: "/admin/video/library", label: "مكتبة الفيديو", permission: "video.read", icon: "library", },
      { href: "/admin/video/templates", label: "استوديو القوالب", permission: "video.read", icon: "layout-template", },
      { href: "/admin/video/qa", label: "ضبط الجودة", permission: "video.read", icon: "shield-check", },
      { href: "/admin/video/performance", label: "أداء الهوك", permission: "video.read", icon: "bar-chart-3", },
      { href: "/admin/omnis/video-pipeline", label: "خط إنتاج الفيديو", permission: "system.manage", icon: "clapperboard", },
      { href: "/admin/audio", label: "مركز الصوت", permission: "audio.manage", icon: "volume-2", door: true, },
      { href: "/admin/audio/quran", label: "تلاوات القرآن", permission: "audio.manage", icon: "headphones", },
      { href: "/admin/audio/adhan", label: "الأذان", permission: "audio.manage", icon: "radio", },
      { href: "/admin/audio/tts", label: "تحويل النص إلى صوت", permission: "audio.manage", icon: "mic-2", },
      { href: "/admin/site-audio", label: "صوت الموقع والتذكيرات", permission: "audio.manage", icon: "bell", },
      { href: "/admin/memory", label: "مكتبة الوسائط والذاكرة", permission: "media.manage", icon: "database", door: true, },
    ],
  },
  {
    key: "measurement",
    label: "القياس",
    icon: "bar-chart-3",
    items: [
      { href: "/admin/analytics", label: "تحليلات المنصة", permission: "analytics.read", icon: "bar-chart-3", door: true, },
      { href: "/admin/seo", label: "تحسين الظهور", permission: "site.metadata.manage", icon: "search-check", door: true, },
    ],
  },
  {
    key: "system",
    label: "النظام",
    icon: "shield",
    items: [
      { href: "/admin/health", label: "صحة النظام", permission: "system.manage", icon: "heart-pulse", door: true, },
      { href: "/admin/users", label: "المستخدمون والأدوار", permission: "users.read", icon: "users-round", door: true, },
      { href: "/admin/security", label: "أمن لوحة الإدارة", permission: "security.manage", icon: "shield-check", door: true, },
      { href: "/admin/audit", label: "سجل التدقيق", permission: "audit.read", icon: "scroll-text", },
      { href: "/admin/release", label: "مركز الإصدار", permission: "release.manage", icon: "rocket", door: true, },
      { href: "/admin/android", label: "إصدار أندرويد", permission: "android.manage", icon: "smartphone", },
      { href: "/admin/settings", label: "إعدادات الإدارة", permission: "settings.manage", icon: "settings-2", door: true, },
      { href: "/admin/secrets", label: "متغيرات التشغيل والأسرار", permission: "settings.manage", icon: "key-round", },
      { href: "/admin/omnis", label: "مركز القيادة والتحكم", permission: "system.manage", icon: "gauge", door: true, },
      { href: "/admin/omnis/project", label: "مستكشف المشروع", permission: "system.manage", icon: "folder-open", },
      { href: "/admin/omnis/studio", label: "استوديو الموقع والتطبيق", permission: "system.manage", icon: "wand-sparkles", },
      { href: "/admin/omnis/pages", label: "منشئ الصفحات", permission: "system.manage", icon: "layout-template", },
      { href: "/admin/omnis/workflows", label: "مصمم سير العمل", permission: "system.manage", icon: "workflow", },
      { href: "/admin/omnis/database", label: "استوديو قاعدة البيانات", permission: "system.manage", icon: "database", },
      { href: "/admin/omnis/agents", label: "وكلاء أومنيس", permission: "system.manage", icon: "bot", },
      { href: "/admin/omnis/code", label: "مركز تطوير الكود", permission: "system.manage", icon: "code", },
      { href: "/admin/omnis/cloud", label: "مركز الخدمات السحابية", permission: "system.manage", icon: "cloud", },
      { href: "/admin/omnis/experience", label: "تجربة الموقع", permission: "system.manage", icon: "globe", },
      { href: "/admin/automation", label: "التشغيل الآلي", permission: "system.manage", icon: "refresh-cw", },
      { href: "/admin/free-tier", label: "حدود الخطط المجانية", permission: "system.manage", icon: "heart-pulse", },
    ],
  },
] as const;
