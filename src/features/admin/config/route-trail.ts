/**
 * Where an admin page sits, and the one control that is always there.
 *
 * The breadcrumb used to be the only way home, and it rendered nothing at all when the path
 * matched no sidebar item - so every deep page (a single request, a single article, a step-up
 * screen) had no route back to the panel's home. The owner named it on 19 December:
 * «اضافة زرار للرجوع للوحة الرئيسية عشان مش موجود».
 *
 * The trail is computed here, away from the component, so the rule can be tested without a
 * browser: a path with no sidebar match still carries the back control, and the segments around
 * it are simply absent.
 */
export type AdminTrailNavItem = { href: string; label: string };
export type AdminTrailNavGroup = { group: string; items: readonly AdminTrailNavItem[] };

export type AdminRouteTrail = {
  /** The panel's home. Present on every page except the home itself. */
  backHref: "/admin";
  backLabel: string;
  group: string | null;
  parent: { href: string; label: string } | null;
  /** The page's own name, or null when the path is not in the navigation registry. */
  current: string | null;
};

export const ADMIN_BACK_LABEL = "الرجوع للوحة الرئيسية";
export const ADMIN_DEEP_PAGE_LABEL = "تفاصيل";

/**
 * Pages that are real screens but deliberately not in the sidebar.
 *
 * The trail used to name a page from the sidebar and nothing else, so a route that had been taken
 * off the navigation - the OMNIS console and its three studios, kept as routes on purpose - had no
 * name to print and fell back to «تفاصيل», under the heading «الرئيسية», on a page that is neither
 * a detail page nor part of the home.
 *
 * Naming a route here is not putting it back in the navigation: this map says what the page is
 * called when you are on it, and nothing about who may reach it or where it appears.
 */
export const ADMIN_ROUTE_LABELS: Readonly<Record<string, string>> = {
  "/admin/omnis": "ZIKR OMNIS",
  "/admin/omnis/database": "استوديو قاعدة البيانات والـ API",
  "/admin/omnis/agents": "الوكلاء ومراجعة الاقتراحات",
  "/admin/omnis/code": "مركز تطوير الكود",
  // شاشة التحقق الإضافي كانت في خريطة ثانية داخل مكوّن المسار، فالخريطتان تصفان الشيء نفسه
  // ولا شيء يضمن اتفاقهما. هي صفحة حقيقية خارج الشريط الجانبي، فمكانها هنا.
  "/admin/security/step-up": "التحقق الإضافي",
  // صفحة استوديو الصور وصلت من مسار الفيديو بلا اسم في أي خريطة، فكان مسار التنقّل يطبع
  // «تفاصيل» فوقها. اسمها هو عنوانها في صفحتها وفي مدخلها في مركز الفيديو.
  "/admin/video/plates": "الصور والخلفيات والقوالب",
};

export function buildAdminRouteTrail(
  pathname: string | null | undefined,
  groups: readonly AdminTrailNavGroup[],
  specialLabels: Readonly<Record<string, string>> = {},
): AdminRouteTrail | null {
  if (!pathname || pathname === "/admin") return null;

  const candidates = groups.flatMap((group) => group.items.map((item) => ({ group, item })));
  const matched = candidates
    .filter(({ item }) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.item.href.length - a.item.href.length)[0];

  const back = { backHref: "/admin" as const, backLabel: ADMIN_BACK_LABEL };
  const named = specialLabels[pathname] ?? ADMIN_ROUTE_LABELS[pathname] ?? null;

  // The panel home is where the back control goes, not a section a page sits in. Its "/admin"
  // prefix matches every admin path, so counting it as a match printed «الرئيسية / تفاصيل» on each
  // route that had been taken off the sidebar: the home matched, and the page under it fell back to
  // "detail page".
  const match = matched && matched.item.href !== "/admin" ? matched : null;

  // No section match is not "no way home". It is a page the sidebar does not list, and the control
  // still goes up; it says its own name when one is known.
  if (!match) return { ...back, group: null, parent: null, current: named };

  const isExact = pathname === match.item.href;
  const current = isExact ? match.item.label : named ?? ADMIN_DEEP_PAGE_LABEL;
  const parentHref = isExact ? null : match.item.href;
  const parent = parentHref && parentHref !== pathname && parentHref !== "/admin"
    ? { href: parentHref, label: match.item.label }
    : null;
  const group = match.group.group !== current ? match.group.group : null;

  return { ...back, group, parent, current };
}
