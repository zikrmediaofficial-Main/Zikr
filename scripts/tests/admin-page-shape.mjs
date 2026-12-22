// A video page is a room: it renders, it guards video.read, and it has a door in the navigation.
//
// A tab is not a room. When /admin/video/clips, /admin/video/studio/curated, /admin/video/qa and
// /admin/video/performance became tabs of one page each, the old addresses stopped rendering and
// started redirecting. The rule they still have to keep is the one the door existed for: whoever
// follows the old address must land on a page that guards video.read. An alias that redirects
// somewhere unguarded, or that renders nothing, is a door with no lock behind it.
//
// This lives in one place because every conversion has to teach the same shape, and two branches
// teaching it independently leaves two versions of one rule and no way to tell which one the gate
// runs. Call it from the area's test; do not copy it into it.

/** The path an alias page redirects to, or null when the page renders its own content. */
export function redirectTarget(source) {
  const match = source.match(/\bredirect\(\s*["'`]([^"'`]+)["'`]\s*\)/);
  if (!match) return null;
  return match[1].split("?")[0];
}

/**
 * Assert one video page keeps the door rule, and report which shape it has.
 *
 * @returns {"page" | "alias"} - "page" renders and guards; "alias" redirects into a guarded page.
 */
export function assertVideoReadDoor({ route, source, read, permission = "video.read" }) {
  const guard = new RegExp(`requireAdminPermission\\(["']${permission.replace(/\./g, "\\.")}["']\\)`);
  const manageGuard = /requireAdminPermission\(["']video\.manage["']\)/;

  const target = redirectTarget(source);
  if (target) {
    const targetSource = read(`src/app/(ar)${target}/page.tsx`);
    if (!guard.test(targetSource)) {
      throw new Error(`${route} redirects to ${target}, which must render on ${permission}`);
    }
    if (manageGuard.test(source)) {
      throw new Error(`${route} must not require video.manage to render`);
    }
    return "alias";
  }

  if (!guard.test(source)) throw new Error(`${route} must render on ${permission}`);
  if (manageGuard.test(source)) throw new Error(`${route} must not require video.manage to render`);
  return "page";
}

/** The routes that are aliases, so a caller can exempt them from a door or a capture list. */
export function aliasRoutes(routes, read) {
  return new Set(
    routes.filter((route) => redirectTarget(read(`src/app/(ar)/admin${route.slice("/admin".length)}/page.tsx`))),
  );
}
