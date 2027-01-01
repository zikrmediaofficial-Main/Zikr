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
 * صفحات لا تُدرج في الشريط لأنها جزء من عمل صفحة تُدرج، وتُفتح من تلك الصفحة.
 *
 * كانت ثلاث صفحات لبنية الموقع تُدرج ثلاث مرات: الأقسام، واستوديو الموقع، ومنشئ
 * الصفحات — ثلاثة أبواب لعمل واحد. صار للعمل باب واحد هو الاستوديو، وهو يربط
 * الاثنين الآخرين، والاختبار يقرأ مصدر الاستوديو ويتأكد أن الرابطين موجودان فعلًا
 * قبل أن يقبل غيابهما عن الشريط. وكذلك التذكيرات: تُفتح من التنبيهات.
 *
 * الخريطة تفشل في الاتجاهين: مسار مذكور هنا ثم يُدرج في الشريط يفشل، ومسار يبقى
 * بلا مدخل ولا ذكر يفشل.
 */
export const ADMIN_SIDEBAR_VIA_HUB: Readonly<Record<string, { hub: string; reason: string }>> = {
  // مركز القيادة OMNIS وصفحاته الثلاث: سطح بناء، لا شيء يعمل فيه المشرف يوميًا. بابه لوحة
  // التحكم في قسم حالة النظام، وصفحاته تُفتح من مركز القيادة نفسه. كانت غائبة عن الشريط
  // وعن السجل معًا حتى 2027-01-01، فلم يعرف بوجودها إلا من كتب عنوانها.
  "/admin/omnis": { hub: "/admin", reason: "سطح بناء: يُفتح من لوحة التحكم في قسم حالة النظام" },
  "/admin/omnis/agents": { hub: "/admin/omnis", reason: "صفحة داخل مركز القيادة" },
  "/admin/omnis/code": { hub: "/admin/omnis", reason: "صفحة داخل مركز القيادة" },
  "/admin/omnis/database": { hub: "/admin/omnis", reason: "صفحة داخل مركز القيادة" },
  "/admin/sections": { hub: "/admin/omnis/studio", reason: "محرر أقسام الموقع يُفتح من استوديو الموقع" },
  "/admin/omnis/pages": { hub: "/admin/omnis/studio", reason: "منشئ الصفحات يُفتح من استوديو الموقع" },
  "/admin/reminders": { hub: "/admin/notifications", reason: "التذكيرات تُفتح من التنبيهات" },
  "/admin/video/plates": { hub: "/admin/video", reason: "استوديو الصور والخلفيات يُفتح من مركز الفيديو" },
};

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
      "/admin/categories",
      "/admin/occasions",
      "/admin/relations",
      "/admin/omnis/studio",
      "/admin/search",
    ],
    captions: [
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
      "/admin/video/types",
      "/admin/video/library",
      "/admin/video/templates",
      "/admin/video/quality",
      "/admin/audio",
      "/admin/audio/quran",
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
      "/admin/seo",
    ],
    captions: [
      { before: "/admin/social", label: "النشر" },
      { before: "/admin/video/control-centre", label: "المواعيد والحملات" },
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
      "/admin/automation",
      "/admin/omnis/workflows",
      "/admin/omnis/cloud",
      "/admin/analytics",
    ],
    captions: [
      { before: "/admin/queues", label: "الطوابير والصحة" },
      { before: "/admin/notifications", label: "التنبيهات" },
      { before: "/admin/automation", label: "البنية والتكلفة" },
      { before: "/admin/analytics", label: "القياس" },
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
      "/admin/omnis/project",
      "/admin/users",
      "/admin/security",
      "/admin/settings",
      "/admin/free-tier",
      "/admin/secrets",
      "/admin/omnis/experience",
    ],
    captions: [
      { before: "/admin/audit", label: "السجل والوصول" },
      { before: "/admin/release", label: "الإصدارات" },
      { before: "/admin/settings", label: "الإعدادات" },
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
  // الصفحات المفتوحة من صفحة أخرى ليست مفقودة، فلا تدخل «أخرى».
  const rest = [...registry.values()].filter((item) => !placed.has(item.href) && !(item.href in ADMIN_SIDEBAR_VIA_HUB));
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
