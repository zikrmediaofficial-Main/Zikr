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
      // المكتبة والسير التحريري تبويبان داخل هذه الصفحة، لا صفحتان منفصلتان:
      // العنوانان القديمان /admin/library و/admin/editorial يحوّلان إلى التبويب الصحيح.
      { href: "/admin/content", label: "المحتوى والمكتبة والتحرير", permission: "content.read", icon: "file-text" },
      { href: "/admin/categories", label: "التصنيفات", permission: "content.read", icon: "tags" },
      { href: "/admin/occasions", label: "المناسبات", permission: "content.read", icon: "calendar" },
      { href: "/admin/relations", label: "الربط بين المحتوى", permission: "content.read", icon: "share-2" },
      { href: "/admin/sections", label: "الأقسام وترتيبها", permission: "sections.read", icon: "panels-top-left" },
      // بنية الموقع وصفحاته شغل محتوى: هنا يعيش ما يُنشر، لا أين يُبنى.
      { href: "/admin/omnis/studio", label: "استوديو الموقع والتطبيق", permission: "system.read", icon: "wand-sparkles" },
      { href: "/admin/omnis/pages", label: "منشئ الصفحات", permission: "system.read", icon: "layout-template" },
      { href: "/admin/search", label: "البحث والفهرسة", permission: "content.read", icon: "search" },
    ],
  },
  {
    key: "sources",
    label: "المصادر والسيرة",
    icon: "book-open",
    items: [
      { href: "/admin/sources", label: "مصادر المحتوى", permission: "sources.read", icon: "bookmark" },
      { href: "/admin/knowledge", label: "المعرفة الإسلامية", permission: "knowledge.read", icon: "book-open" },
      { href: "/admin/seerah", label: "السيرة النبوية", permission: "knowledge.read", icon: "route" },
      { href: "/admin/prophets", label: "الأنبياء", permission: "prophets.read", icon: "users" },
      { href: "/admin/battles", label: "الغزوات", permission: "battles.read", icon: "swords" },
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
      { href: "/admin/video/types", label: "أنواع الفيديو", permission: "video.read", icon: "layers" },
      // مكتبة الفيديو والمقاطع والمحتوى الموثق صارت صفحة واحدة بثلاثة تبويبات:
      // العنوانان القديمان /admin/video/clips و/admin/video/studio/curated يحوّلان إليها.
      { href: "/admin/video/library", label: "مكتبات الفيديو", permission: "video.read", icon: "library" },
      // The five doors #276 folded into the studio (sources, scripts, voices, visuals, assets)
      // are panels there now, so they are not separate entries here.
      { href: "/admin/video/templates", label: "استوديو القوالب", permission: "video.read", icon: "layout-template" },
      { href: "/admin/video/quality", label: "الجودة والأداء", permission: "video.read", icon: "shield-check" },
      { href: "/admin/audio", label: "مركز الصوت", permission: "audio.read", icon: "volume-2" },
      { href: "/admin/audio/quran", label: "تلاوات القرآن", permission: "audio.read", icon: "headphones" },
      { href: "/admin/audio/tts", label: "تحويل النص إلى صوت", permission: "audio.read", icon: "mic-2" },
      { href: "/admin/site-audio", label: "صوت الموقع والتذكيرات", permission: "audio.read", icon: "bell" },
      { href: "/admin/memory", label: "مكتبة الوسائط والذاكرة", permission: "media.read", icon: "database" },
    ],
  },
  {
    key: "publishing",
    label: "النشر",
    icon: "send",
    items: [
      { href: "/admin/social", label: "مركز النشر الاجتماعي", permission: "social.read", icon: "send" },
      { href: "/admin/social/written-studio", label: "مصنع المنشورات المكتوبة", permission: "social.read", icon: "file-text" },
      { href: "/admin/video/control-centre", label: "مواعيد النشر", permission: "video.read", icon: "gauge" },
      { href: "/admin/omnis/push", label: "حملات الإشعارات", permission: "system.read", icon: "megaphone" },
      { href: "/admin/seo", label: "تحسين الظهور", permission: "site.metadata.read", icon: "search-check" },
    ],
  },
  {
    key: "kids",
    label: "عالم الأطفال",
    icon: "baby",
    items: [
      { href: "/admin/kids", label: "محتوى الأطفال", permission: "kids.read", icon: "baby" },
      { href: "/admin/kids/games", label: "الألعاب", permission: "kids.read", icon: "gamepad-2" },
      { href: "/admin/kids/levels", label: "المستويات", permission: "kids.read", icon: "layers" },
      { href: "/admin/kids/assets", label: "الأصول", permission: "kids.read", icon: "image" },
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
      { href: "/admin/health", label: "صحة النظام", permission: "system.read", icon: "heart-pulse" },
      { href: "/admin/notifications", label: "التنبيهات", permission: "notifications.read", icon: "bell" },
      { href: "/admin/reminders", label: "التذكيرات", permission: "notifications.read", icon: "bell" },
      { href: "/admin/automation", label: "التشغيل الآلي", permission: "system.read", icon: "refresh-cw" },
      // سير العمل وأخبار تشغيله شغل تشغيل: الرسائل الفاشلة تُقرأ هنا ويُعاد تشغيلها من هنا.
      { href: "/admin/omnis/workflows", label: "مصمم سير العمل", permission: "system.read", icon: "workflow" },
      { href: "/admin/omnis/cloud", label: "مركز الخدمات السحابية", permission: "system.read", icon: "cloud" },
      // التحليلات قراءة حالة لا فعل نشر: مكانها مع ما يُراقب، لا مع ما يُنشر.
      { href: "/admin/analytics", label: "تحليلات المنصة", permission: "analytics.read", icon: "bar-chart-3" },
    ],
  },
  {
    key: "system",
    label: "النظام",
    icon: "shield",
    items: [
      // مركز القيادة كان يفتح من رابط مباشر فقط: صفحة كاملة بلا مدخل في السجل، فلا
      // يرسمها الشريط ولا يراها اختبار التغطية لأنه لا يقرأ إلا السجل. صار مسجلًا.
      { href: "/admin/omnis", label: "مركز القيادة OMNIS", permission: "system.read", icon: "command" },
      // ثلاث صفحات كانت موجودة ولا يصل إليها شيء: لا في السجل ولا رابط من أي شاشة.
      { href: "/admin/omnis/agents", label: "وكلاء OMNIS", permission: "system.read", icon: "bot" },
      { href: "/admin/omnis/code", label: "مركز تطوير الكود", permission: "system.read", icon: "git-pull-request" },
      { href: "/admin/omnis/database", label: "قاعدة البيانات والـ API", permission: "system.read", icon: "database" },
      { href: "/admin/audit", label: "سجل التدقيق", permission: "audit.read", icon: "scroll-text" },
      { href: "/admin/release", label: "مركز الإصدار", permission: "release.read", icon: "rocket" },
      { href: "/admin/android", label: "إصدار أندرويد", permission: "android.read", icon: "smartphone" },
      // حالة المشروع حالة نظام: الفرع والالتزام وما بُني منه.
      { href: "/admin/omnis/project", label: "مستكشف المشروع", permission: "system.read", icon: "folder-open" },
      { href: "/admin/users", label: "المستخدمون والأدوار", permission: "users.read", icon: "users-round" },
      { href: "/admin/security", label: "أمن لوحة الإدارة", permission: "security.read", icon: "shield-check" },
      { href: "/admin/settings", label: "إعدادات الإدارة", permission: "settings.read", icon: "settings-2" },
      // سياسة الخطط ليست عملية تشغيل يومية، ومكانها مع الإعدادات التي تحكمها.
      { href: "/admin/free-tier", label: "حدود الخطط المجانية", permission: "system.read", icon: "heart-pulse" },
      { href: "/admin/secrets", label: "متغيرات التشغيل والأسرار", permission: "settings.read", icon: "key-round" },
      // الثيمات والتسميات إعداد هوية، لا أداة بناء.
      { href: "/admin/omnis/experience", label: "تجربة الموقع", permission: "system.read", icon: "globe" },
    ],
  },
] as const;
