import assert from "node:assert/strict";
import { ADMIN_NAVIGATION } from "../../src/features/admin/config/navigation";
import { ADMIN_SIDEBAR_LAYOUT, ADMIN_SIDEBAR_PINNED, ADMIN_SIDEBAR_VIA_HUB, buildSidebarGroups } from "../../src/features/admin/config/navigation-layout";
import { existsSync, readdirSync as readDir, readFileSync as readFile, statSync } from "node:fs";
import { join } from "node:path";

// The sidebar is drawn from the layout file, not from the registry's own grouping.
// A page missing from the layout used to fall silently into "أخرى", which is how a
// screen can exist, be gated, and still be invisible. This test makes that impossible:
// every registered page must have exactly one home in the layout, pinned or in a section.

const registryHrefs = ADMIN_NAVIGATION.flatMap((group) => group.items.map((item) => item.href));
const layoutHrefs = ADMIN_SIDEBAR_LAYOUT.flatMap((section) => section.hrefs);

const seen = new Set<string>();
for (const href of ADMIN_SIDEBAR_PINNED) {
  assert.ok(!seen.has(href), `${href} is pinned twice`);
  seen.add(href);
  assert.ok(registryHrefs.includes(href), `${href} is pinned in the sidebar but is not a registered admin page`);
}
for (const href of layoutHrefs) {
  assert.ok(!seen.has(href), `${href} is placed twice in the sidebar layout`);
  seen.add(href);
  assert.ok(registryHrefs.includes(href), `${href} is placed in the sidebar layout but is not a registered admin page`);
}

const viaHub = Object.keys(ADMIN_SIDEBAR_VIA_HUB);
const unplaced = registryHrefs.filter((href) => !seen.has(href) && !viaHub.includes(href));
assert.deepEqual(
  unplaced,
  [],
  `these admin pages are registered but have no home in the sidebar layout, so they would land in "أخرى": ${unplaced.join(", ")}`,
);

// A page that is not a sidebar entry must be openable from the page that owns the job, and the
// proof is the hub's own source: a link to it. The map fails closed both ways - an entry that is
// also placed in the sidebar is a contradiction, and a hub that no longer links to it is a page
// nobody can reach.
// A hub may itself be reached from another hub - the OMNIS children open from the control plane,
// and the control plane opens from the dashboard - so reachability is a chain, resolved here with a
// cycle guard rather than assumed to be one hop.
const reachable = (href: string, chain: string[] = []): boolean => {
  if (seen.has(href)) return true;
  const entry = ADMIN_SIDEBAR_VIA_HUB[href];
  if (!entry || chain.includes(href)) return false;
  return reachable(entry.hub, [...chain, href]);
};

for (const [href, entry] of Object.entries(ADMIN_SIDEBAR_VIA_HUB)) {
  assert.ok(!seen.has(href), `${href} is listed as opened from ${entry.hub} but is also placed in the sidebar`);
  assert.ok(reachable(entry.hub), `${href} is opened from ${entry.hub}, which is neither in the sidebar nor reachable from a page that is`);
  assert.ok(entry.reason.trim().length > 0, `${href} is opened from a hub without a written reason`);
  const hubPage = `src/app/(ar)${entry.hub}/page.tsx`;
  assert.ok(existsSync(hubPage), `${href} names ${entry.hub} as its hub, but that page does not exist`);
  const hubSource = readFile(hubPage, "utf8");
  assert.ok(
    hubSource.includes(`"${href}"`) || hubSource.includes(`'${href}'`),
    `${href} is opened from ${entry.hub}, but that page does not link to it`,
  );
}

// Every route on disk is either registered or documented as not a navigation page. The registry is
// what the sidebar and the coverage above are built from, so a page missing from it is invisible to
// every check here - which is exactly how /admin/omnis went a month with no door.
{
  // A route that is not a navigation page says why, and where its door is. A build surface has no
  // place in the list of things he works in, but it still has to be reachable: /admin/omnis was in
  // no registry at all until 2027-01-01, so nothing linked to it and only a typed URL reached it.
  const NOT_NAV: Record<string, { reason: string; hub?: string }> = {
    "/admin/security/step-up": { reason: "the step-up gate itself, reached only when an action requires MFA" },
    "/admin/video/requests/[id]": { reason: "a detail route of the request queue" },
    "/admin/omnis": { reason: "a build surface, not a daily work screen", hub: "/admin" },
    "/admin/omnis/agents": { reason: "a page inside the control plane", hub: "/admin/omnis" },
    "/admin/omnis/code": { reason: "a page inside the control plane", hub: "/admin/omnis" },
    "/admin/omnis/database": { reason: "a page inside the control plane", hub: "/admin/omnis" },
  };
  const routes: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readDir(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
      } else if (entry === "page.tsx") {
        routes.push(path.replace(/^src\/app\/\(ar\)/, "").replace(/\/page\.tsx$/, ""));
      }
    }
  };
  walk("src/app/(ar)/admin");
  const missing = routes.filter((route) => !registryHrefs.includes(route) && !NOT_NAV[route]);
  // Every off-navigation page with a hub must be linked from that hub's own source, or it is a name
  // with no door again - the exact defect this check was added for.
  for (const [route, entry] of Object.entries(NOT_NAV)) {
    if (!entry.hub) continue;
    const hubPage = `src/app/(ar)${entry.hub}/page.tsx`;
    assert.ok(existsSync(hubPage), `${route} names ${entry.hub} as its door, but that page does not exist`);
    const hubSource = readFile(hubPage, "utf8");
    assert.ok(
      hubSource.includes(`"${route}"`) || hubSource.includes(`'${route}'`),
      `${route} is off the sidebar and ${entry.hub} does not link to it, so only a typed URL reaches it`,
    );
  }
  const stale = Object.keys(NOT_NAV).filter((route) => !routes.includes(route));
  assert.deepEqual(missing, [], `these admin routes exist but are in no sidebar registry, so nothing can reach them: ${missing.join(", ")}`);
  assert.deepEqual(stale, [], `these routes are documented as not-navigation but no longer exist: ${stale.join(", ")}`);
}

// The panel's home is pinned above the sections, not buried inside one. "اليوم" was
// removed as a section on 21 December; nothing may reintroduce a daily block at the top.
assert.deepEqual(ADMIN_SIDEBAR_PINNED, ["/admin"], "the only pinned page is the panel home");
assert.ok(!layoutHrefs.includes("/admin"), "/admin is pinned; placing it in a section too would draw it twice");

// The registry groups and the sidebar sections are one structure: same keys, same
// order, same labels. Two groupings of the same pages is how the order an admin sees
// drifts away from the order the catalog claims.
const sectionKeys = ADMIN_SIDEBAR_LAYOUT.map((section) => section.key);
assert.deepEqual(
  ADMIN_NAVIGATION.map((group) => group.key),
  sectionKeys,
  "the registry groups and the sidebar sections must be the same sections, in the same order",
);
assert.deepEqual(
  ADMIN_NAVIGATION.map((group) => group.label),
  ADMIN_SIDEBAR_LAYOUT.map((section) => section.label),
  "a section label must not differ between the registry and the layout",
);
assert.ok(!sectionKeys.includes("today"), "the daily section was removed on 21 December and must not come back");

// The rendered groups must be the pinned home plus exactly the layout's sections: no catch-all group.
const groups = buildSidebarGroups();
assert.deepEqual(
  groups.map((group) => group.key),
  ["home", ...sectionKeys],
  "the rendered sidebar must be the pinned home plus the layout's sections, with no extra group",
);
for (const group of groups) {
  assert.notEqual(group.key, "other", "a catch-all group means a page lost its home");
  assert.ok(group.items.length > 0, `sidebar section ${group.key} renders empty`);
}

// Every rendered item keeps the registry's label, permission and icon.
const registry = new Map(ADMIN_NAVIGATION.flatMap((group) => group.items).map((item) => [item.href, item] as const));
for (const group of groups) {
  for (const item of group.items) {
    const source = registry.get(item.href);
    assert.ok(source, `${item.href} is rendered without a registry entry`);
    assert.equal(item.label, source.label, `${item.href} renders a label the registry does not own`);
    assert.equal(item.permission, source.permission, `${item.href} renders a permission the registry does not own`);
  }
}

// Captions group runs inside a section. They are display-only, so the risk is that one
// points at a page that moved, or that a caption is repeated and splits a run in two.
for (const section of ADMIN_SIDEBAR_LAYOUT) {
  const captions = section.captions ?? [];
  const labels = new Set<string>();
  for (const caption of captions) {
    assert.ok(section.hrefs.includes(caption.before), `caption "${caption.label}" in ${section.key} points at ${caption.before}, which is not placed in that section`);
    assert.ok(caption.label.trim().length > 0, `caption in ${section.key} has an empty label`);
    assert.ok(!labels.has(caption.label), `caption "${caption.label}" appears twice in ${section.key}`);
    labels.add(caption.label);
  }
  const rendered = groups.find((group) => group.key === section.key)?.items.filter((item) => item.caption) ?? [];
  assert.deepEqual(
    rendered.map((item) => ({ href: item.href, caption: item.caption })),
    captions.map((caption) => ({ href: caption.before, caption: caption.label })),
    `${section.key} renders captions that differ from the layout`,
  );
}

// A caption is navigation context, not a page: it must never carry a route or a permission.
for (const group of groups) {
  for (const item of group.items) {
    if (!item.caption) continue;
    assert.ok(!item.caption.includes("/"), `caption "${item.caption}" looks like a route`);
    assert.ok(!/[A-Za-z]{3,}/.test(item.caption), `caption "${item.caption}" is not Arabic`);
  }
}

console.log(
  `admin navigation: ${registryHrefs.length} registered pages, ${ADMIN_SIDEBAR_PINNED.length} pinned, ${layoutHrefs.length} placed in ${ADMIN_SIDEBAR_LAYOUT.length} sections, ${ADMIN_SIDEBAR_LAYOUT.reduce((total, section) => total + (section.captions?.length ?? 0), 0)} captions, no catch-all`,
);
