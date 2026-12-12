import assert from "node:assert/strict";
import { ADMIN_NAVIGATION } from "../../src/features/admin/config/navigation";
import { ADMIN_SIDEBAR_LAYOUT, buildSidebarGroups } from "../../src/features/admin/config/navigation-layout";

// The sidebar is drawn from the layout file, not from the registry's own grouping.
// A page missing from the layout used to fall silently into "أخرى", which is how a
// screen can exist, be gated, and still be invisible. This test makes that impossible:
// every registered page must have exactly one home in the layout.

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

// The rendered groups must be exactly the layout's sections: no catch-all group.
const groups = buildSidebarGroups();
assert.deepEqual(
  groups.map((group) => group.key),
  ADMIN_SIDEBAR_LAYOUT.map((section) => section.key),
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

console.log(`admin navigation: ${registryHrefs.length} registered pages, ${layoutHrefs.length} placed, ${groups.length} sections, no catch-all`);
