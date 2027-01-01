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

/**
 * The one rule for a page that is not a sidebar entry: it must be reachable, and the proof is a
 * link in the page that claims to open it.
 *
 * Two readers need this - the navigation coverage test and the page audit - and they disagreed
 * once already: one said "every registered page must be in the sidebar", the other said "a page
 * nothing links to is a name with no door". Both are right about different things, so the rule
 * lives here and each test calls it with the map and its own reading of the sidebar.
 *
 * It refuses exactly three things, and nothing else:
 *   a page that no chain of hubs leads to;
 *   a hub that claims a page whose source does not link to it;
 *   a page that is in the sidebar and in the hub map at once.
 *
 * @returns {{ reachedThroughHubs: string[], chains: Record<string, string[]> }}
 */
export function assertHubReachability({ placed, viaHub, read }) {
  const errors = [];
  const chains = {};

  const resolve = (href, chain = []) => {
    if (placed.has(href)) return chain;
    const entry = viaHub[href];
    if (!entry || chain.includes(href)) return null;
    return resolve(entry.hub, [...chain, href]);
  };

  for (const [href, entry] of Object.entries(viaHub)) {
    if (placed.has(href)) {
      errors.push(`${href} is in the sidebar and in the hub map at once; one of the two is wrong`);
      continue;
    }
    if (!entry.reason || !entry.reason.trim()) {
      errors.push(`${href} is opened from ${entry.hub} with no written reason`);
      continue;
    }
    const chain = resolve(entry.hub, [href]);
    if (!chain) {
      errors.push(`${href} is opened from ${entry.hub}, which is neither in the sidebar nor reachable from a page that is`);
      continue;
    }
    chains[href] = [entry.hub, ...chain];
    const hubSource = read(`src/app/(ar)${entry.hub}/page.tsx`);
    if (hubSource === null) {
      errors.push(`${href} names ${entry.hub} as its hub, but that page does not exist`);
      continue;
    }
    if (!hubSource.includes(`"${href}"`) && !hubSource.includes(`'${href}'`)) {
      errors.push(`${href} is opened from ${entry.hub}, but that page does not link to it`);
    }
  }

  if (errors.length) throw new Error(`hub reachability:\n  ${errors.join("\n  ")}`);
  return { reachedThroughHubs: Object.keys(chains), chains };
}
