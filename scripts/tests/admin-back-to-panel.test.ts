import assert from "node:assert/strict";
import { buildAdminRouteTrail, ADMIN_BACK_LABEL } from "../../src/features/admin/config/route-trail";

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

console.log("Admin back-to-panel contract passed: the control survives every admin path.");
