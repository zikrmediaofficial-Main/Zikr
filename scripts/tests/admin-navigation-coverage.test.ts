import assert from "node:assert/strict";
import { ADMIN_NAVIGATION } from "../../src/features/admin/config/navigation";
import { ADMIN_SIDEBAR_LAYOUT, ADMIN_SIDEBAR_PINNED, buildSidebarGroups } from "../../src/features/admin/config/navigation-layout";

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

const unplaced = registryHrefs.filter((href) => !seen.has(href));
assert.deepEqual(
  unplaced,
  [],
  `these admin pages are registered but have no home in the sidebar layout, so they would land in "أخرى": ${unplaced.join(", ")}`,
);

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
