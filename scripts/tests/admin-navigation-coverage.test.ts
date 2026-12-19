import assert from "node:assert/strict";
import { ADMIN_NAVIGATION } from "../../src/features/admin/config/navigation";
import { ADMIN_SIDEBAR_LAYOUT, buildSidebarGroups, doorForPath, sidebarDoors } from "../../src/features/admin/config/navigation-layout";

// The sidebar is drawn from the layout file, not from the registry's own grouping.
// A page missing from the layout used to fall silently into "أخرى", which is how a
// screen can exist, be gated, and still be invisible. This test makes that impossible:
// every registered page must have exactly one home in the layout.
//
// Since the panel went from 62 entries to 22 doors, the test also holds the other half
// of that bargain: a page that is not a door must sit under one, in its own section, and
// the door that owns it must be drawn. A page can be quiet; it cannot be orphaned.

const registryHrefs = ADMIN_NAVIGATION.flatMap((group) => group.items.map((item) => item.href));
const layoutHrefs = ADMIN_SIDEBAR_LAYOUT.flatMap((section) => section.hrefs);

const seen = new Set<string>();
for (const href of layoutHrefs) {
  assert.ok(!seen.has(href), `${href} is placed twice in the sidebar layout`);
  seen.add(href);
  assert.ok(registryHrefs.includes(href), `${href} is placed in the sidebar layout but is not a registered admin page`);
}

const unplaced = registryHrefs.filter((href) => !seen.has(href));
assert.deepEqual(
  unplaced,
  [],
  `these admin pages are registered but have no home in the sidebar layout, so they would land in "أخرى": ${unplaced.join(", ")}`,
);

// Six sections, and the registry groups the same six. Two groupings of the same
// pages is how the order an admin sees drifts away from the order the catalog claims.
const sectionKeys = ADMIN_SIDEBAR_LAYOUT.map((section) => section.key);
assert.equal(sectionKeys.length, 6, `the sidebar must have six sections, found ${sectionKeys.length}: ${sectionKeys.join(", ")}`);
assert.deepEqual(
  ADMIN_NAVIGATION.map((group) => group.key),
  sectionKeys,
  "the registry groups and the sidebar sections must be the same six, in the same order",
);
assert.deepEqual(
  ADMIN_NAVIGATION.map((group) => group.label),
  ADMIN_SIDEBAR_LAYOUT.map((section) => section.label),
  "a section label must not differ between the registry and the layout",
);

// The rendered groups must be exactly the layout's sections: no catch-all group.
const groups = buildSidebarGroups();
assert.deepEqual(
  groups.map((group) => group.key),
  sectionKeys,
  "the rendered sidebar must be the layout's sections, with no extra group",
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

// Doors and children. A door is drawn always; a child is drawn only under its door, so
// every child must name a door in its own section, and that door must be registered too.
const allItems = groups.flatMap((group) => group.items.map((item) => ({ ...item, section: group.key })));
const doors = allItems.filter((item) => item.door);
const children = allItems.filter((item) => !item.door);
assert.equal(doors.length, 22, `expected 22 doors, found ${doors.length}: ${doors.map((door) => door.href).join(", ")}`);
assert.equal(children.length, 40, `expected 40 children, found ${children.length}`);
for (const child of children) {
  assert.ok(child.parent, `${child.href} is neither a door nor a child of one, so the sidebar would never draw it`);
  const parent = allItems.find((item) => item.href === child.parent);
  assert.ok(parent, `${child.href} names ${child.parent} as its door, and that door is not in the sidebar`);
  assert.ok(parent?.door, `${child.href} names ${child.parent} as its door, but that page is not a door`);
  assert.equal(parent?.section, child.section, `${child.href} sits in ${child.section} under a door in ${parent?.section}`);
}
for (const section of groups) {
  assert.ok(section.items.some((item) => item.door), `section ${section.key} has no door, so it renders nothing`);
}

// The two derived views the shell relies on: the doors to draw, and the door that owns
// the current page. A child page must resolve to its door, or the sidebar would collapse
// around the page being worked in.
assert.deepEqual(sidebarDoors(groups).map((item) => item.href), doors.map((item) => item.href));
assert.equal(doorForPath(groups, "/admin"), "/admin");
assert.equal(doorForPath(groups, "/admin/queues"), "/admin/queues");
assert.equal(doorForPath(groups, "/admin/library"), "/admin/content");
assert.equal(doorForPath(groups, "/admin/audio/quran"), "/admin/audio");
assert.equal(doorForPath(groups, "/admin/omnis/pages"), "/admin/omnis");
assert.equal(doorForPath(groups, "/admin/security/step-up"), "/admin/security");
assert.equal(doorForPath(groups, "/admin/not-a-page"), undefined);

// No captions survive: the children replaced them, and a caption that pointed at a page
// which then moved was the failure mode the coverage test was written for.
for (const section of ADMIN_SIDEBAR_LAYOUT) {
  assert.ok(!("captions" in section), `${section.key} still carries captions; children carry that job now`);
}

console.log(
  `admin navigation: ${registryHrefs.length} registered pages, ${doors.length} doors, ${children.length} children, ${groups.length} sections, no catch-all`,
);
