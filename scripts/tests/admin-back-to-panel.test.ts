import assert from "node:assert/strict";
import { buildAdminRouteTrail, ADMIN_BACK_LABEL, ADMIN_ROUTE_LABELS } from "../../src/features/admin/config/route-trail";

const GROUPS = [
  {
    group: "المحتوى",
    items: [
      { href: "/admin/content", label: "المحتوى" },
      { href: "/admin/video", label: "الفيديو" },
    ],
  },
  { group: "التشغيل", items: [{ href: "/admin/security", label: "الأمان" }] },
];

const SPECIAL = { "/admin/security/step-up": "التحقق الإضافي" };

// The home itself carries no back control: there is nowhere to go back to.
assert.equal(buildAdminRouteTrail("/admin", GROUPS), null);
assert.equal(buildAdminRouteTrail(null, GROUPS), null);

// The defect the owner named: a deep page that matches no sidebar item had no route home.
const deep = buildAdminRouteTrail("/admin/content/articles/abc-123", GROUPS);
assert.ok(deep, "a deep page must still carry the back control");
assert.equal(deep.backHref, "/admin");
assert.equal(deep.backLabel, ADMIN_BACK_LABEL);
assert.equal(deep.current, "تفاصيل", "a deep page under a section says it is a detail page");

// A path in no section at all: still home-ward, with no trail.
const orphan = buildAdminRouteTrail("/admin/somewhere-new", GROUPS);
assert.ok(orphan, "an unmapped admin path must still carry the back control");
assert.equal(orphan.backHref, "/admin");
assert.equal(orphan.current, null);
assert.equal(orphan.parent, null);
assert.equal(orphan.group, null);

// An exact match names itself and does not repeat the section it belongs to.
const exact = buildAdminRouteTrail("/admin/video", GROUPS);
assert.ok(exact);
assert.equal(exact.current, "الفيديو");
assert.equal(exact.parent, null);
assert.equal(exact.group, "المحتوى", "a section page still shows its group");

// A section page whose label equals its group does not print the group twice.
const content = buildAdminRouteTrail("/admin/content", GROUPS);
assert.ok(content);
assert.equal(content.group, null);

// A deep page keeps its parent section link.
const nested = buildAdminRouteTrail("/admin/video/requests/42", GROUPS);
assert.ok(nested);
assert.deepEqual(nested.parent, { href: "/admin/video", label: "الفيديو" });
assert.equal(nested.current, "تفاصيل");

// A named special page says its own name instead of "تفاصيل".
const stepUp = buildAdminRouteTrail("/admin/security/step-up", GROUPS, SPECIAL);
assert.ok(stepUp);
assert.equal(stepUp.current, "التحقق الإضافي");

// The longest matching section wins, so /admin/content does not swallow /admin/content-actions.
const longer = buildAdminRouteTrail("/admin/video/queue", [
  { group: "أ", items: [{ href: "/admin/video", label: "الفيديو" }] },
  { group: "ب", items: [{ href: "/admin/video/queue", label: "الطابور" }] },
]);
assert.ok(longer);
assert.equal(longer.current, "الطابور");

// The panel home is the way back, not a section. Its "/admin" prefix matches every admin path, and
// counting that match printed «الرئيسية / تفاصيل» on each route taken off the sidebar - the four
// OMNIS screens - instead of naming them.
const WITH_HOME = [{ group: "الرئيسية", items: [{ href: "/admin", label: "لوحة التحكم" }] }, ...GROUPS];
// A named route says its own name whether or not a section also contains it. The four OMNIS screens
// sit under no section, so their trail is the name and the way home; /admin/security/step-up is
// reached from /admin/security, so it keeps that parent link and still says «التحقق الإضافي» rather
// than the «تفاصيل» fallback. Before 0099 that one label lived in a second map inside the breadcrumb
// component, and this loop asserted every named route had no parent - true only while the map held
// the OMNIS four alone.
for (const [href, label] of Object.entries(ADMIN_ROUTE_LABELS)) {
  const trail = buildAdminRouteTrail(href, WITH_HOME);
  assert.ok(trail, `${href} must carry the back control`);
  assert.equal(trail.current, label, `${href} must say its own name, not «تفاصيل»`);
  assert.equal(trail.backHref, "/admin");
  if (trail.parent) {
    assert.ok(
      href.startsWith(`${trail.parent.href}/`),
      `${href} is named but hangs under ${trail.parent.href}, which is not its section`,
    );
  } else {
    assert.equal(trail.group, null, `${href} does not sit under «الرئيسية»: the home is the back target`);
  }
}

const namedUnderSection = buildAdminRouteTrail("/admin/security/step-up", WITH_HOME);
assert.ok(namedUnderSection, "the step-up screen must carry the back control");
assert.equal(namedUnderSection.current, "التحقق الإضافي", "the step-up screen says its own name, not «تفاصيل»");
assert.deepEqual(namedUnderSection.parent, { href: "/admin/security", label: "الأمان" });

// The named fallback did not swallow the real one: a record page under a section still says it is
// a detail page, and still links up to its section.
const record = buildAdminRouteTrail("/admin/content/articles/abc-123", WITH_HOME);
assert.ok(record);
assert.equal(record.current, "تفاصيل");
assert.deepEqual(record.parent, { href: "/admin/content", label: "المحتوى" });

// A path with no name and no section is still home-ward, and says nothing it does not know.
const unnamed = buildAdminRouteTrail("/admin/somewhere-new", WITH_HOME);
assert.ok(unnamed);
assert.equal(unnamed.current, null);
assert.equal(unnamed.group, null);

console.log("Admin back-to-panel contract passed: the control survives every admin path.");
