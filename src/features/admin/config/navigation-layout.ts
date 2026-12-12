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
 * ترتيب العرض في الشريط الجانبي فقط. ADMIN_NAVIGATION يبقى سجل الملكية والصلاحيات،
 * وهذا الملف يحدد كيف تُجمّع الصفحات للمشرف: سبعة أقسام بدل عشرة، بترتيب يبدأ من
 * ما يحتاجه كل يوم وينتهي بما يُلمس مرة في الشهر.
 *
 * أي صفحة غير مذكورة هنا تظهر تلقائيًا في قسم "أخرى" حتى لا تختفي صفحة من القائمة،
 * واختبار admin-navigation-coverage يمنع أن نحتاج هذا الاحتياط.
 */
export const ADMIN_SIDEBAR_LAYOUT: readonly AdminSidebarSection[] = [
  {
    key: "today",
    label: "اليوم",
    icon: "activity",
    hrefs: ["/admin", "/admin/omnis", "/admin/queues", "/admin/notifications", "/admin/reminders", "/admin/health"],
  },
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
      "/admin/sources",
      "/admin/knowledge",
      "/admin/prophets",
      "/admin/battles",
    ],
    captions: [{ before: "/admin/sources", label: "المادة المرجعية" }],
  },
  {
    key: "production",
    label: "الإنتاج",
    icon: "clapperboard",
    hrefs: [
      "/admin/video",
      "/admin/video/requests",
      "/admin/video/review",
      "/admin/video/studio",
      "/admin/video/studio/curated",
      "/admin/video/clips",
      "/admin/video/sources",
      "/admin/video/scripts",
      "/admin/video/voices",
      "/admin/video/visuals",
      "/admin/video/assets",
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
      { before: "/admin/audio", label: "الصوت والوسائط" },
    ],
  },
  {
    key: "publishing",
    label: "النشر والتحليلات",
    icon: "send",
    hrefs: [
      "/admin/social",
      "/admin/social/written-studio",
      "/admin/omnis/push",
      "/admin/analytics",
      "/admin/seo",
      "/admin/omnis/growth",
    ],
    captions: [
      { before: "/admin/social", label: "النشر" },
      { before: "/admin/analytics", label: "التحليلات والقياس" },
    ],
  },
  {
    key: "kids",
    label: "عالم الأطفال",
    icon: "baby",
    hrefs: ["/admin/kids", "/admin/kids/games", "/admin/kids/levels", "/admin/kids/assets", "/admin/kids/analytics"],
  },
  {
    key: "techops",
    label: "التشغيل التقني",
    icon: "workflow",
    hrefs: [
      "/admin/omnis/project",
      "/admin/omnis/studio",
      "/admin/omnis/pages",
      "/admin/omnis/workflows",
      "/admin/omnis/database",
      "/admin/omnis/agents",
      "/admin/omnis/code",
      "/admin/omnis/cloud",
      "/admin/omnis/experience",
      "/admin/automation",
      "/admin/free-tier",
    ],
    captions: [
      { before: "/admin/omnis/project", label: "أومنيس" },
      { before: "/admin/omnis/experience", label: "التشغيل والصيانة" },
    ],
  },
  {
    key: "system",
    label: "النظام",
    icon: "shield",
    hrefs: [
      "/admin/audit",
      "/admin/release",
      "/admin/users",
      "/admin/security",
      "/admin/android",
      "/admin/settings",
      "/admin/secrets",
    ],
  },
];

export type AdminSidebarGroup = {
  key: string;
  group: string;
  icon: string;
  items: { href: string; label: string; icon: string; permission: string; caption?: string }[];
};

/** يبني مجموعات الشريط الجانبي من السجل، دون إسقاط أي مسار ودون تكراره. */
export function buildSidebarGroups(): AdminSidebarGroup[] {
  const registry = new Map(ADMIN_NAVIGATION.flatMap((group) => group.items).map((item) => [item.href, item] as const));
  const placed = new Set<string>();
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
  return groups;
}
