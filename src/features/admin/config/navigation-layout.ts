import { ADMIN_NAVIGATION } from "@/features/admin/config/navigation";

export type AdminSidebarSection = {
  key: string;
  label: string;
  icon: string;
  /** Every page in this section, in display order: doors and the children that follow them. */
  hrefs: readonly string[];
};

/**
 * ترتيب العرض في الشريط الجانبي فقط. ADMIN_NAVIGATION يبقى سجل الملكية والصلاحيات،
 * وهذا الملف يحدد كيف تُرتّب الصفحات للمشرف: ستة أقسام، تبدأ من ما يجري الآن وتنتهي
 * بما يُلمس مرة في الشهر.
 *
 * كل صفحة مسجّلة تظهر هنا مرة واحدة بالضبط، لكن الشريط لا يرسمها كلها: يرسم الأبواب
 * (door) دائمًا، وأبناء الباب المفتوح فقط. الصفحة لا تفقد مكانها، تفقد فقط ثمنها على
 * كل شاشة.
 */
export const ADMIN_SIDEBAR_LAYOUT: readonly AdminSidebarSection[] = [
  {
    key: "now",
    label: "الآن",
    icon: "activity",
    hrefs: ["/admin", "/admin/queues", "/admin/notifications", "/admin/reminders", "/admin/notes"],
  },
  {
    key: "publishing",
    label: "النشر",
    icon: "send",
    hrefs: [
      "/admin/video/control-centre",
      "/admin/social",
      "/admin/social/written-studio",
      "/admin/omnis/push",
    ],
  },
  {
    key: "content",
    label: "المحتوى",
    icon: "file-text",
    hrefs: [
      "/admin/content",
      "/admin/library",
      "/admin/editorial",
      "/admin/search",
      "/admin/knowledge",
      "/admin/prophets",
      "/admin/battles",
      "/admin/categories",
      "/admin/sections",
      "/admin/relations",
      "/admin/occasions",
      "/admin/sources",
      "/admin/kids",
      "/admin/kids/games",
      "/admin/kids/levels",
      "/admin/kids/assets",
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
  },
  {
    key: "measurement",
    label: "القياس",
    icon: "bar-chart-3",
    hrefs: ["/admin/analytics", "/admin/seo"],
  },
  {
    key: "system",
    label: "النظام",
    icon: "shield",
    hrefs: [
      "/admin/health",
      "/admin/users",
      "/admin/security",
      "/admin/audit",
      "/admin/release",
      "/admin/android",
      "/admin/settings",
      "/admin/secrets",
      "/admin/omnis",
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
  },
];

export type AdminSidebarGroup = {
  key: string;
  group: string;
  icon: string;
  items: {
    href: string;
    label: string;
    icon: string;
    permission: string;
    /** The door this page hangs under, when it is not itself a door. */
    parent?: string;
    door?: true;
  }[];
};

/**
 * يبني مجموعات الشريط الجانبي من السجل، دون إسقاط أي مسار ودون تكراره.
 *
 * الأبواب والأبناء يُشتقّان من السجل: الباب هو ما يحمل `door`، وما يليه في نفس القسم
 * بلا `door` هو ابنه. لا قائمة أبواب ثانية تُصان يدويًا، فلا يمكن أن ينفصل ما يُرسم
 * عما هو مسجَّل.
 */
export function buildSidebarGroups(): AdminSidebarGroup[] {
  const registry = new Map(ADMIN_NAVIGATION.flatMap((group) => group.items).map((item) => [item.href, item] as const));
  const placed = new Set<string>();
  const groups: AdminSidebarGroup[] = ADMIN_SIDEBAR_LAYOUT.map((section) => {
    const items: AdminSidebarGroup["items"] = [];
    let door: string | undefined;
    for (const href of section.hrefs) {
      const item = registry.get(href);
      if (!item || placed.has(href)) continue;
      placed.add(href);
      if (item.door) {
        door = href;
        items.push({ href: item.href, label: item.label, icon: item.icon, permission: item.permission, door: true });
      } else {
        items.push({ href: item.href, label: item.label, icon: item.icon, permission: item.permission, ...(door ? { parent: door } : {}) });
      }
    }
    return { key: section.key, group: section.label, icon: section.icon, items };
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

/** الأبواب وحدها: ما يُرسم في الشريط دائمًا. */
export function sidebarDoors(groups: AdminSidebarGroup[]) {
  return groups.flatMap((group) => group.items.filter((item) => item.door).map((item) => ({ ...item, group: group.group })));
}

/**
 * الباب الذي تنتمي إليه صفحة ما: الباب نفسه إن كانت بابًا، أو أبوها إن كانت ابنًا.
 * تُستخدم لإبراز الباب في الشريط ولإظهار أبنائه، فصفحة داخل باب مفتوح لا تختفي.
 */
export function doorForPath(groups: readonly { items: readonly { href: string; door?: true; parent?: string }[] }[], pathname: string): string | undefined {
  const items = groups.flatMap((group) => group.items);
  const match = (href: string) => href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  const exact = items.filter((item) => match(item.href)).sort((a, b) => b.href.length - a.href.length)[0];
  if (!exact) return undefined;
  if (exact.door) return exact.href;
  return exact.parent ?? exact.href;
}
