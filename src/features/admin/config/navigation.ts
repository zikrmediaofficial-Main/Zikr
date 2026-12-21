import type { AdminPermission } from "@/features/admin/services/permissions";

export type AdminNavigationItem = {
  href: string;
  label: string;
  permission: AdminPermission;
  /** Stable icon key resolved by the admin shell; keeps presentation out of route logic. */
  icon: string;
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
 * ثمانية أقسام، وهي نفس أقسام الشريط الجانبي في navigation-layout.ts وبنفس الترتيب.
 * قسم «اليوم» أُلغي: لم يبقَ قسم يبدأ من لوحات المتابعة، وصارت لوحة التحكم رابطًا
 * مثبتًا أعلى الشريط، وصفحات المتابعة (الطوابير، التنبيهات، التذكيرات، الصحة)
 * في قسم «التشغيل» في آخر القائمة. الترتيب الآن يتبع العمل لا وقت الزيارة:
 * المحتوى، ثم مراجعه وسيرته، ثم الإنتاج، ثم النشر، ثم الأطفال، ثم التشغيل والنظام
 * وأدوات البناء.
 *
 * الأنبياء والغزوات يبقيان صفحتين مستقلتين، والصفحة التي تجمعهما هي «السيرة
 * النبوية»: هي الخيط الذي يربط المرحلة بغزوتها وبالنبي الذي تخصه، لا صفحة واحدة
 * بتبويبين.
 */
export const ADMIN_NAVIGATION: readonly AdminNavigationGroup[] = [
  {
    key: "content",
    label: "المحتوى",
    icon: "file-text",
    items: [
      { href: "/admin/content", label: "إدارة المحتوى", permission: "content.manage", icon: "file-text" },
      { href: "/admin/library", label: "مكتبة المحتوى", permission: "library.manage", icon: "library" },
      { href: "/admin/editorial", label: "التحرير والنشر", permission: "knowledge.manage", icon: "pen-line" },
      { href: "/admin/categories", label: "التصنيفات", permission: "content.manage", icon: "tags" },
      { href: "/admin/occasions", label: "المناسبات", permission: "content.manage", icon: "calendar" },
      { href: "/admin/relations", label: "الربط بين المحتوى", permission: "content.manage", icon: "share-2" },
      { href: "/admin/sections", label: "الأقسام وترتيبها", permission: "sections.manage", icon: "panels-top-left" },
      { href: "/admin/search", label: "البحث والفهرسة", permission: "content.manage", icon: "search" },
    ],
  },
  {
    key: "sources",
    label: "المصادر والسيرة",
    icon: "book-open",
    items: [
      { href: "/admin/sources", label: "مصادر المحتوى", permission: "sources.manage", icon: "bookmark" },
      { href: "/admin/knowledge", label: "المعرفة الإسلامية", permission: "knowledge.manage", icon: "book-open" },
      { href: "/admin/seerah", label: "السيرة النبوية", permission: "knowledge.manage", icon: "route" },
      { href: "/admin/prophets", label: "الأنبياء", permission: "prophets.manage", icon: "users" },
      { href: "/admin/battles", label: "الغزوات", permission: "battles.manage", icon: "swords" },
    ],
  },
  {
    key: "production",
    label: "الإنتاج",
    icon: "clapperboard",
    items: [
      { href: "/admin/video", label: "مركز الفيديو والإنتاج", permission: "video.read", icon: "clapperboard" },
      { href: "/admin/video/requests", label: "طلبات الفيديو والطابور", permission: "video.read", icon: "list-todo" },
      { href: "/admin/video/studio", label: "استوديو الفيديو", permission: "video.read", icon: "wand-sparkles" },
      { href: "/admin/video/studio/curated", label: "المحتوى الموثق للفيديو", permission: "video.read", icon: "badge-check" },
      { href: "/admin/video/clips", label: "مكتبة المقاطع الجاهزة", permission: "video.read", icon: "clapperboard" },
      { href: "/admin/video/library", label: "مكتبة الفيديو", permission: "video.read", icon: "library" },
      // The five doors #276 folded into the studio (sources, scripts, voices, visuals, assets)
      // are panels there now, so they are not separate entries here.
      { href: "/admin/video/templates", label: "استوديو القوالب", permission: "video.read", icon: "layout-template" },
      { href: "/admin/video/qa", label: "ضبط الجودة", permission: "video.read", icon: "shield-check" },
      { href: "/admin/video/performance", label: "أداء الهوك", permission: "video.read", icon: "bar-chart-3" },
      { href: "/admin/omnis/video-pipeline", label: "خط إنتاج الفيديو", permission: "system.manage", icon: "clapperboard" },
      { href: "/admin/audio", label: "مركز الصوت", permission: "audio.manage", icon: "volume-2" },
      { href: "/admin/audio/quran", label: "تلاوات القرآن", permission: "audio.manage", icon: "headphones" },
      { href: "/admin/audio/adhan", label: "الأذان", permission: "audio.manage", icon: "radio" },
      { href: "/admin/audio/tts", label: "تحويل النص إلى صوت", permission: "audio.manage", icon: "mic-2" },
      { href: "/admin/site-audio", label: "صوت الموقع والتذكيرات", permission: "audio.manage", icon: "bell" },
      { href: "/admin/memory", label: "مكتبة الوسائط والذاكرة", permission: "media.manage", icon: "database" },
    ],
  },
  {
    key: "publishing",
    label: "النشر",
    icon: "send",
    items: [
      { href: "/admin/social", label: "مركز النشر الاجتماعي", permission: "social.manage", icon: "send" },
      { href: "/admin/social/written-studio", label: "مصنع المنشورات المكتوبة", permission: "social.manage", icon: "file-text" },
      { href: "/admin/video/control-centre", label: "مواعيد النشر", permission: "video.read", icon: "gauge" },
      { href: "/admin/omnis/push", label: "حملات الإشعارات", permission: "system.manage", icon: "megaphone" },
      { href: "/admin/analytics", label: "تحليلات المنصة", permission: "analytics.read", icon: "bar-chart-3" },
      { href: "/admin/seo", label: "تحسين الظهور", permission: "site.metadata.manage", icon: "search-check" },
    ],
  },
  {
    key: "kids",
    label: "عالم الأطفال",
    icon: "baby",
    items: [
      { href: "/admin/kids", label: "محتوى الأطفال", permission: "kids.manage", icon: "baby" },
      { href: "/admin/kids/games", label: "الألعاب", permission: "kids.manage", icon: "gamepad-2" },
      { href: "/admin/kids/levels", label: "المستويات", permission: "kids.manage", icon: "layers" },
      { href: "/admin/kids/assets", label: "الأصول", permission: "kids.manage", icon: "image" },
    ],
  },
  {
    key: "operations",
    label: "التشغيل",
    icon: "activity",
    items: [
      // لوحة التحكم مسجلة هنا لأن مالكها التشغيل، لكنها لا تُرسم داخل القسم:
      // الشريط يعرضها مثبتة أعلى القائمة (ADMIN_SIDEBAR_PINNED).
      { href: "/admin", label: "لوحة التحكم", permission: "dashboard.view", icon: "layout-dashboard" },
      { href: "/admin/queues", label: "مركز الطوابير", permission: "dashboard.view", icon: "list-checks" },
      { href: "/admin/health", label: "صحة النظام", permission: "system.manage", icon: "heart-pulse" },
      { href: "/admin/notifications", label: "التنبيهات", permission: "notifications.manage", icon: "bell" },
      { href: "/admin/reminders", label: "التذكيرات", permission: "notifications.manage", icon: "bell" },
      { href: "/admin/automation", label: "التشغيل الآلي", permission: "system.manage", icon: "refresh-cw" },
      { href: "/admin/omnis/cloud", label: "مركز الخدمات السحابية", permission: "system.manage", icon: "cloud" },
      { href: "/admin/free-tier", label: "حدود الخطط المجانية", permission: "system.manage", icon: "heart-pulse" },
    ],
  },
  {
    key: "system",
    label: "النظام",
    icon: "shield",
    items: [
      { href: "/admin/audit", label: "سجل التدقيق", permission: "audit.read", icon: "scroll-text" },
      { href: "/admin/release", label: "مركز الإصدار", permission: "release.manage", icon: "rocket" },
      { href: "/admin/android", label: "إصدار أندرويد", permission: "android.manage", icon: "smartphone" },
      { href: "/admin/users", label: "المستخدمون والأدوار", permission: "users.read", icon: "users-round" },
      { href: "/admin/security", label: "أمن لوحة الإدارة", permission: "security.manage", icon: "shield-check" },
      { href: "/admin/settings", label: "إعدادات الإدارة", permission: "settings.manage", icon: "settings-2" },
      { href: "/admin/secrets", label: "متغيرات التشغيل والأسرار", permission: "settings.manage", icon: "key-round" },
    ],
  },
  {
    key: "build",
    label: "أدوات البناء",
    icon: "code",
    items: [
      { href: "/admin/omnis", label: "مركز القيادة والتحكم", permission: "system.manage", icon: "gauge" },
      { href: "/admin/omnis/project", label: "مستكشف المشروع", permission: "system.manage", icon: "folder-open" },
      { href: "/admin/omnis/studio", label: "استوديو الموقع والتطبيق", permission: "system.manage", icon: "wand-sparkles" },
      { href: "/admin/omnis/pages", label: "منشئ الصفحات", permission: "system.manage", icon: "layout-template" },
      { href: "/admin/omnis/workflows", label: "مصمم سير العمل", permission: "system.manage", icon: "workflow" },
      { href: "/admin/omnis/database", label: "استوديو قاعدة البيانات", permission: "system.manage", icon: "database" },
      { href: "/admin/omnis/agents", label: "وكلاء أومنيس", permission: "system.manage", icon: "bot" },
      { href: "/admin/omnis/code", label: "مركز تطوير الكود", permission: "system.manage", icon: "code" },
      { href: "/admin/omnis/experience", label: "تجربة الموقع", permission: "system.manage", icon: "globe" },
    ],
  },
] as const;
