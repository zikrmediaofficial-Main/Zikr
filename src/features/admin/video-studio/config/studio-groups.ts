/**
 * The studio's shape, in one place.
 *
 * The page, the tab component and the dashboard all describe the same studio, and they used to do
 * it with their own copies of the numbers: the dashboard said how many panels the studio had, and
 * the studio decided how many it actually rendered. A screen showing a count nobody recomputes is
 * a screen that can show a number with nothing behind it, so the counts are derived here from the
 * same list the studio renders.
 *
 * A tab's `kind` is what it is for, not where it sits: `create` is the six-step form, `generator`
 * is a programme that makes a film from its own content, `library` is a shelf of things that already
 * exist, and `settings` is what repeats in every film.
 */

export type StudioPanelKind = "create" | "generator" | "library" | "settings";

export type StudioTabDef = {
  /** The `?panel=` id. Changing one breaks saved links, so they are stable. */
  id: string;
  label: string;
  kind: StudioPanelKind;
};

export type StudioGroupDef = {
  id: "generate" | "library" | "settings";
  label: string;
  hint: string;
  tabs: readonly StudioTabDef[];
};

export type StudioDoor = {
  href: string;
  title: string;
  body: string;
};

export const STUDIO_GROUPS: readonly StudioGroupDef[] = [
  {
    id: "generate",
    label: "التوليد",
    hint: "أنشئ فيلماً جديداً: من الصفر، أو من برنامج، أو حملة.",
    tabs: [
      { id: "create", label: "إنشاء فيديو", kind: "create" },
      { id: "layl", label: "ليل", kind: "generator" },
      { id: "hady", label: "هادي", kind: "generator" },
      { id: "prophets", label: "قصص الأنبياء", kind: "generator" },
      { id: "prophets-clay", label: "قصص الأنبياء بالصلصال", kind: "generator" },
      { id: "kids", label: "قصص الأطفال", kind: "generator" },
      { id: "promos", label: "الحملات", kind: "generator" },
    ],
  },
  {
    id: "library",
    label: "المكتبة",
    hint: "استخدم ما هو موجود: أفلام ومقاطع ومصادر وقوالب.",
    tabs: [
      // First, because it is the shelf that produces: a series with an approved script and a complete
      // cast is one press away from an episode, and the door list below is only reading.
      { id: "series", label: "المسلسلات", kind: "library" },
      { id: "libraries", label: "المكتبات", kind: "library" },
    ],
  },
  {
    id: "settings",
    label: "الضبط",
    hint: "ما يتكرر في كل فيلم: المصادر، الصوت، الصورة، الحقوق.",
    tabs: [
      // First in the group, because it is the one that decides whether anything is produced at all.
      { id: "factory", label: "المصنع", kind: "settings" },
      { id: "sources", label: "المصادر", kind: "settings" },
      { id: "scripts", label: "النصوص", kind: "settings" },
      { id: "voices", label: "الأصوات", kind: "settings" },
      { id: "visuals", label: "المرئيات", kind: "settings" },
      { id: "assets", label: "الأصول والحقوق", kind: "settings" },
    ],
  },
];

/** The shelves the library tab opens, in the order a person looks for them. */
export const STUDIO_LIBRARY_DOORS: readonly StudioDoor[] = [
  {
    href: "/admin/video/library",
    title: "مكتبة الفيديو",
    body: "الأفلام المنتجة، مجموعة بحسب البرنامج، وما جاهز للنشر وما لم يُرفع بعد.",
  },
  {
    href: "/admin/video/library?tab=clips",
    title: "مكتبة المقاطع",
    body: "مقاطع قصيرة معتمدة تُستخدم في توليد جديد بدل توليدها من الصفر.",
  },
  {
    href: "/admin/video/library?tab=curated",
    title: "المحتوى الموثق",
    body: "المصادر الموثقة التي يُبنى عليها النص: الآيات والأحاديث والمراجع.",
  },
  {
    href: "/admin/video/templates",
    title: "القوالب",
    body: "بنية الحلقة: الترتيب والمدة والانتقالات التي يتكرر عليها التوليد.",
  },
];

export function studioPanelCounts(): {
  generation: number;
  settings: number;
  libraryDoors: number;
  total: number;
} {
  const tabs = STUDIO_GROUPS.flatMap((group) => group.tabs);
  return {
    generation: tabs.filter((tab) => tab.kind === "create" || tab.kind === "generator").length,
    settings: tabs.filter((tab) => tab.kind === "settings").length,
    libraryDoors: STUDIO_LIBRARY_DOORS.length,
    total: tabs.length,
  };
}
