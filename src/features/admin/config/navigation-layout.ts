import { ADMIN_NAVIGATION } from "@/features/admin/config/navigation";

export type AdminSidebarCaption = {
  /** يُعرض العنوان الفرعي فوق هذا المسار داخل القسم. */
  before: string;
  label: string;
};

export type AdminSidebarSection = {
  key: string;
  label: string;
  icon: string;
  hrefs: readonly string[];
  /**
   * عناوين فرعية داخل القسم عندما يجمع القسم أكثر من نوع عمل، مثل الفيديو والصوت
   * داخل «الإنتاج». لا تُكرَّر الصفحة ولا يتغيّر ترتيبها؛ العنوان يُلصق بأول صفحة
   * في مقطعه فقط.
   */
  captions?: readonly AdminSidebarCaption[];
};

/**
 * الصفحات المثبتة أعلى الشريط الجانبي، خارج الأقسام.
 *
 * لوحة التحكم هي صفحة الهبوط، فمكانها أعلى القائمة لا داخل قسم: القسم الأول في
 * اللوحة صار «المحتوى»، وقسم «اليوم» أُلغي بالكامل.
 */
export const ADMIN_SIDEBAR_PINNED: readonly string[] = ["/admin"];

/**
 * ترتيب العرض في الشريط الجانبي فقط. ADMIN_NAVIGATION يبقى سجل الملكية والصلاحيات،
 * وهذا الملف يحدد كيف تُجمّع الصفحات للمشرف.
 *
 * الترتيب يتبع العمل لا وقت الزيارة: المحتوى، ثم مراجعه وسيرته، ثم الإنتاج، ثم
 * النشر، ثم عالم الأطفال، ثم التشغيل والنظام وأدوات البناء. صفحات المتابعة
 * اليومية (الطوابير، التنبيهات، التذكيرات، الصحة) انتقلت إلى «التشغيل» في آخر
 * القائمة بدل أن تتصدّرها.
 *
 * أي صفحة غير مذكورة هنا تظهر تلقائيًا في قسم "أخرى" حتى لا تختفي صفحة من القائمة،
 * واختبار admin-navigation-coverage يمنع أن نحتاج هذا الاحتياط.
 */
export const ADMIN_SIDEBAR_LAYOUT: readonly AdminSidebarSection[] = [
  {
    key: "content",
    label: "المحتوى",
    icon: "file-text",
    hrefs: [
      "/admin/content",
      "/admin/library",
      "/admin/editorial",
      "/admin/categories",
      "/admin/occasions",
      "/admin/relations",
      "/admin/sections",
      "/admin/search",
    ],
    captions: [
      { before: "/admin/content", label: "المحتوى" },
      { before: "/admin/categories", label: "التنظيم والترتيب" },
      { before: "/admin/search", label: "البحث" },
    ],
  },
  {
    key: "sources",
    label: "المصادر والسيرة",
    icon: "book-open",
    hrefs: ["/admin/sources", "/admin/knowledge", "/admin/seerah", "/admin/prophets", "/admin/battles"],
    captions: [
      { before: "/admin/sources", label: "المراجع" },
      { before: "/admin/seerah", label: "السيرة والأنبياء والغزوات" },
    ],
  },
  {
    key: "production",
    label: "الإنتاج",
    icon: "clapperboard",
    hrefs: [
      "/admin/video",
      "/admin/video/requests",
      "/admin/video/studio",
      "/admin/video/studio/curated",
      "/admin/video/clips",
      "/admin/video/library",
      "/admin/video/templates",
      "/admin/video/qa",
      "/admin/video/performance",
      "/admin/omnis/video-pipeline",
      "/admin/audio",
      "/admin/audio/quran",
      "/admin/audio/adhan",
      "/admin/audio/tts",
      "/admin/site-audio",
      "/admin/memory",
    ],
    captions: [
      { before: "/admin/video", label: "الفيديو" },
      { before: "/admin/audio", label: "الصوت" },
      { before: "/admin/memory", label: "الوسائط" },
    ],
  },
  {
    key: "publishing",
    label: "النشر",
    icon: "send",
    hrefs: [
      "/admin/social",
      "/admin/social/written-studio",
      "/admin/video/control-centre",
      "/admin/omnis/push",
      "/admin/analytics",
      "/admin/seo",
    ],
    captions: [
      { before: "/admin/social", label: "النشر" },
      { before: "/admin/video/control-centre", label: "المواعيد والحملات" },
      { before: "/admin/analytics", label: "القياس" },
    ],
  },
  {
    key: "kids",
    label: "عالم الأطفال",
    icon: "baby",
    hrefs: ["/admin/kids", "/admin/kids/games", "/admin/kids/levels", "/admin/kids/assets"],
  },
  {
    key: "operations",
    label: "التشغيل",
    icon: "activity",
    hrefs: [
      "/admin/queues",
      "/admin/health",
      "/admin/notifications",
      "/admin/reminders",
      "/admin/automation",
      "/admin/omnis/cloud",
      "/admin/free-tier",
    ],
    captions: [
      { before: "/admin/queues", label: "الطوابير والصحة" },
      { before: "/admin/notifications", label: "التنبيهات" },
      { before: "/admin/automation", label: "البنية والتكلفة" },
    ],
  },
  {
    key: "system",
    label: "النظام",
    icon: "shield",
    hrefs: [
      "/admin/audit",
      "/admin/release",
      "/admin/android",
      "/admin/users",
      "/admin/security",
      "/admin/settings",
      "/admin/secrets",
    ],
    captions: [
      { before: "/admin/audit", label: "السجل والوصول" },
      { before: "/admin/release", label: "الإصدارات" },
      { before: "/admin/settings", label: "الإعدادات" },
    ],
  },
  {
    key: "build",
    label: "أدوات البناء",
    icon: "code",
    hrefs: [
      "/admin/omnis",
      "/admin/omnis/project",
      "/admin/omnis/studio",
      "/admin/omnis/pages",
      "/admin/omnis/workflows",
      "/admin/omnis/database",
      "/admin/omnis/agents",
      "/admin/omnis/code",
      "/admin/omnis/experience",
    ],
    captions: [
      { before: "/admin/omnis", label: "أومنيس" },
      { before: "/admin/omnis/experience", label: "التجربة" },
    ],
  },
];

export type AdminSidebarGroup = {
  key: string;
  group: string;
  icon: string;
  items: { href: string; label: string; icon: string; permission: string; caption?: string }[];
};

/**
 * يبني مجموعات الشريط الجانبي من السجل، دون إسقاط أي مسار ودون تكراره.
 * أول مجموعة في النتيجة هي مجموعة مثبتة (key = "home") تُرسم بلا عنوان.
 */
export function buildSidebarGroups(): AdminSidebarGroup[] {
  const registry = new Map(ADMIN_NAVIGATION.flatMap((group) => group.items).map((item) => [item.href, item] as const));
  const placed = new Set<string>();
  const pinned = ADMIN_SIDEBAR_PINNED.flatMap((href) => {
    const item = registry.get(href);
    if (!item || placed.has(href)) return [];
    placed.add(href);
    return [{ href: item.href, label: item.label, icon: item.icon, permission: item.permission }];
  });
  const groups: AdminSidebarGroup[] = ADMIN_SIDEBAR_LAYOUT.map((section) => {
    const captions = new Map((section.captions ?? []).map((caption) => [caption.before, caption.label] as const));
    return {
      key: section.key,
      group: section.label,
      icon: section.icon,
      items: section.hrefs.flatMap((href) => {
        const item = registry.get(href);
        if (!item || placed.has(href)) return [];
        placed.add(href);
        const caption = captions.get(href);
        return [{ href: item.href, label: item.label, icon: item.icon, permission: item.permission, ...(caption ? { caption } : {}) }];
      }),
    };
  });
  const rest = [...registry.values()].filter((item) => !placed.has(item.href));
  if (rest.length) {
    groups.push({
      key: "other",
      group: "أخرى",
      icon: "folder-open",
      items: rest.map((item) => ({ href: item.href, label: item.label, icon: item.icon, permission: item.permission })),
    });
  }
  if (!pinned.length) return groups;
  return [{ key: "home", group: "الرئيسية", icon: "layout-dashboard", items: pinned }, ...groups];
}
