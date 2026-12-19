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

export function buildAdminRouteTrail(
  pathname: string | null | undefined,
  groups: readonly AdminTrailNavGroup[],
  specialLabels: Readonly<Record<string, string>> = {},
): AdminRouteTrail | null {
  if (!pathname || pathname === "/admin") return null;

  const candidates = groups.flatMap((group) => group.items.map((item) => ({ group, item })));
  const match = candidates
    .filter(({ item }) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.item.href.length - a.item.href.length)[0];

  const back = { backHref: "/admin" as const, backLabel: ADMIN_BACK_LABEL };

  // No sidebar match is not "no way home". It is a deep page, and the control still goes up.
  if (!match) return { ...back, group: null, parent: null, current: null };

  const isExact = pathname === match.item.href;
  const current = isExact ? match.item.label : specialLabels[pathname] ?? ADMIN_DEEP_PAGE_LABEL;
  const parentHref = isExact ? null : match.item.href;
  const parent = parentHref && parentHref !== pathname && parentHref !== "/admin"
    ? { href: parentHref, label: match.item.label }
    : null;
  const group = match.group.group !== current ? match.group.group : null;

  return { ...back, group, parent, current };
}
