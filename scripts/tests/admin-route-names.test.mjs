// Every admin page has a name in the trail, or a home in the navigation.
//
// 0095 fixed the symptom the owner saw: four OMNIS screens the sidebar does not list printed
// «الرئيسية / تفاصيل», because the panel home matched every /admin path and the page under it fell
// through to the detail-page word. That patch named the four routes. It did not make the next
// unnamed route fail, so the same defect could come back the day a page is taken off the sidebar -
// and nothing in the panel would say so until someone walked it.
//
// So this walks the page files and holds every one to the rule:
//
//   a page the sidebar lists is named by the sidebar;
//   a page it does not list is named in ADMIN_ROUTE_LABELS, or hangs under a route that is.
//
// The second half of that rule is a record page: /admin/video/requests/[id] is not in the sidebar
// and is not named, and that is correct - it says «تفاصيل» under a real parent, which is what a
// record page should say. What is not correct is a static route that is neither listed nor named,
// because that is the page the trail has no word for.
//
// It also refuses a name with no page behind it. A label for a route that no longer exists is an
// allowance for work that is gone, and an allowance is exactly what lets a gate pass something it
// should fail - the frame gate spent tonight with nine of those in its baseline.
//
// The hole, stated rather than hidden: this reads the config files and the page tree, it does not
// render. A label produced at request time, or a page whose route comes from a route group this
// walk does not know, is invisible here. The floors below are the alarm for the walk itself: if a
// parse stops matching because a file was reformatted, the counts collapse and this fails loudly
// instead of passing on an empty list.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const ADMIN = join(ROOT, "src/app/(ar)/admin");
const NAVIGATION = join(ROOT, "src/features/admin/config/navigation.ts");
const TRAIL = join(ROOT, "src/features/admin/config/route-trail.ts");
const BREADCRUMBS = join(ROOT, "src/features/admin/components/admin-route-breadcrumbs.tsx");

/** The detail-page word. A route named this has been named by nothing. */
const FALLBACK_LABEL = "تفاصيل";

function pageFiles(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) pageFiles(path, found);
    else if (entry.name === "page.tsx") found.push(path);
  }
  return found;
}

/** The route a page file answers on, with the (ar) group removed and dynamic segments kept. */
function routeOf(file) {
  const rest = relative(ADMIN, file).split("\\").join("/").replace(/\/?page\.tsx$/, "");
  return rest === "" ? "/admin" : `/admin/${rest}`;
}

function block(source, start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `the walk could not find "${start}" - the config moved, so this gate is checking nothing`);
  const to = source.indexOf(end, from);
  assert.notEqual(to, -1, `the walk found "${start}" but no "${end}" after it`);
  return source.slice(from, to);
}

// The sidebar's own list: the pages a reader can find without typing an address.
const navigation = readFileSync(NAVIGATION, "utf8");
const navigationBlock = block(navigation, "export const ADMIN_NAVIGATION", "] as const;");
const listed = [...navigationBlock.matchAll(/\{\s*href:\s*"([^"]+)"/g)].map((match) => match[1]);

// The one map of names for the pages the sidebar does not list.
const trailSource = readFileSync(TRAIL, "utf8");
const labelsBlock = block(trailSource, "export const ADMIN_ROUTE_LABELS", "};");
const labels = new Map(
  [...labelsBlock.matchAll(/"([^"]+)":\s*"([^"]*)"/g)].map((match) => [match[1], match[2]]),
);

// A second map of the same thing is how the two drift apart, and a label in the wrong one is a label
// the trail only honours on the code path that passes it. This was true of the breadcrumb component
// until 0099: it carried its own SPECIAL_LABELS for the step-up screen.
const breadcrumbs = readFileSync(BREADCRUMBS, "utf8");
assert.ok(
  !/SPECIAL_LABELS/.test(breadcrumbs),
  "the breadcrumb component carries its own label map again: a page name belongs in ADMIN_ROUTE_LABELS, which this gate reads",
);

const pages = pageFiles(ADMIN).sort();
const routes = pages.map(routeOf);
const staticRoutes = routes.filter((route) => !route.includes("["));
const recordRoutes = routes.filter((route) => route.includes("["));

// Floors, not censuses. They exist to catch a walk that found nothing, not to pin a number that a
// section move has to come back and edit.
assert.ok(pages.length >= 50, `the admin page walk found ${pages.length} pages: that is the walker failing, not the tree shrinking`);
assert.ok(listed.length >= 45, `the navigation walk found ${listed.length} routes: that is the parser failing, not the sidebar shrinking`);
assert.ok(labels.size >= 5, `the label walk found ${labels.size} names: that is the parser failing, not the map shrinking`);

const unnamed = [];
for (const route of staticRoutes) {
  if (listed.includes(route)) continue;
  if (labels.has(route)) continue;
  unnamed.push(`${route}  (${relative(ROOT, pages[routes.indexOf(route)])})`);
}

const homeless = [];
for (const route of recordRoutes) {
  const parent = route.slice(0, route.indexOf("/["));
  if (listed.includes(parent) || labels.has(parent)) continue;
  homeless.push(`${route}  (parent ${parent} is neither listed nor named)`);
}

assert.deepEqual(
  unnamed,
  [],
  "these admin pages are neither in the sidebar nor named in ADMIN_ROUTE_LABELS, so the trail prints «تفاصيل» under no section for them:\n  " +
    unnamed.join("\n  "),
);
assert.deepEqual(
  homeless,
  [],
  "these record pages hang under a route that is neither listed nor named, so the trail cannot say where they are:\n  " +
    homeless.join("\n  "),
);

// A name with no page behind it: the route was retired and the name stayed. Nothing reads it, nothing
// fails, and the map slowly becomes a list of pages that do not exist.
const dead = [...labels.keys()].filter((route) => !staticRoutes.includes(route));
assert.deepEqual(
  dead,
  [],
  `these routes are named in ADMIN_ROUTE_LABELS but no page answers on them: ${dead.join(", ")}`,
);

// A name that is the fallback word has not named anything, and would make the unnamed check pass
// while the reader still sees «تفاصيل».
const empty = [...labels].filter(([, label]) => label.trim() === "" || label.trim() === FALLBACK_LABEL);
assert.deepEqual(
  empty.map(([route]) => route),
  [],
  `these routes carry a label that names nothing: ${empty.map(([route]) => route).join(", ")}`,
);

// The page the owner found, kept as a case - and the case has flipped, deliberately.
//
// 0095 kept the four OMNIS screens off the sidebar and named them in the trail instead, on the
// reasoning that the sidebar is the owner's list of what he works in and the build tools are not it.
// That reasoning assumed the screens were reachable another way. They were not: /admin/omnis was in
// no navigation registry at all, so nothing in the panel linked to it, the coverage test never saw
// it, and this label was the only thing in the repository that knew the page existed. A name is not
// a door.
//
// On 2027-01-01 the navigation phase registered all four OMNIS routes and placed them in النظام
// under «مركز القيادة»: they are system.read screens and he is the one who runs the panel, so they
// belong in his list rather than behind a typed URL. The label stays, because the breadcrumb of a
// sub-page borrows the section word from it, and a route that is both listed and named is not a
// contradiction - it is a page with a door and a name.
assert.ok(
  listed.includes("/admin/omnis"),
  "/admin/omnis must be listed in the sidebar: it was named in the trail for a month while no registry, sidebar or test could see it, which is a name with no door",
);
assert.ok(
  labels.has("/admin/omnis"),
  "/admin/omnis must stay named: its sub-pages borrow the section word from this label even now that the route is listed",
);

console.log(
  `admin route names: ${pages.length} pages (${staticRoutes.length} static, ${recordRoutes.length} record), ` +
    `${listed.length} in the sidebar, ${labels.size} named, none unnamed, none dead`,
);
