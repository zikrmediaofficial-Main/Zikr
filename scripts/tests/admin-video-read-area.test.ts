import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { join, relative, resolve } from "node:path";
import {
  ADMIN_PERMISSIONS,
  ADMIN_ROLE_PERMISSIONS,
  type AdminRole,
} from "../../src/lib/access/admin-permissions";

import { aliasRoutes as aliasRoutesOf, assertVideoReadDoor } from "./admin-page-shape.mjs";

// main made this read comment-blind: a guard that matches prose about a guard passes on a file
// that never calls it. The helper below takes this same read, so it inherits that.
const read = (path: string) => stripComments(readFileSync(resolve(process.cwd(), path), "utf8"));
const VIDEO_ROOT = "src/app/(ar)/admin/video";

function pageRoutes(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...pageRoutes(full));
    else if (entry === "page.tsx") {
      const rel = relative("src/app/(ar)/admin", full).replace(/\/page\.tsx$/, "").replace(/\\/g, "/");
      out.push(`/admin/${rel}`);
    }
  }
  return out;
}

const roles = Object.keys(ADMIN_ROLE_PERMISSIONS) as AdminRole[];

// 1. Manage implies read, for every area that has both. A role that can change a thing must be
//    able to look at it, or the panel has a role that can act blind.
for (const permission of Object.keys(ADMIN_PERMISSIONS)) {
  if (!permission.endsWith(".read")) continue;
  const area = permission.slice(0, -".read".length);
  const manage = `${area}.manage` as keyof typeof ADMIN_PERMISSIONS;
  if (!(manage in ADMIN_PERMISSIONS)) continue;
  for (const role of roles) {
    const held = ADMIN_ROLE_PERMISSIONS[role];
    if (held.includes(manage)) {
      assert.ok(held.includes(permission as never), `role ${role} holds ${manage} but not ${permission}`);
    }
  }
}

// 2. The reader role is a reader: the video area's read permission and nothing that writes there.
const reader = ADMIN_ROLE_PERMISSIONS.video_reader;
assert.ok(reader.includes("video.read"), "video_reader must hold video.read");
assert.ok(!reader.includes("video.manage"), "video_reader must not hold video.manage");
assert.ok(!reader.includes("video.delete"), "video_reader must not hold video.delete");

// 3. Every page in the video area renders on read, and none of them asks for manage. A page that
//    asks for manage is a door a reader cannot open, and the panel then has a room nobody told
//    them about. This is the assertion that fails the moment a new page copies the old guard.
const routes = pageRoutes(VIDEO_ROOT);
// Nine, not ten: the four tab aliases (/clips, /qa, /performance, /studio/curated) are edge rules
// now, so the area keeps its nine real rooms.
assert.ok(routes.length >= 9, `expected the video area to have at least nine pages, found ${routes.length}`);
for (const route of routes) {
  const source = read(`src/app/(ar)/admin${route.slice("/admin".length)}/page.tsx`);
  // The room-or-alias rule lives in admin-page-shape.mjs: an alias has to redirect to a page that
  // renders on video.read, so the door still has a lock behind it. One copy of that rule, because
  // every conversion has to teach the same shape.
  assertVideoReadDoor({ route, source, read });
}

// 4. Every page in the area has a navigation entry, and that entry asks for a permission the
//    reader holds. A page with no door is a page only a URL-remembering person can reach.
//    Detail routes are reached from their list, so they are exempt from the door check and keep
//    the read assertion above.
const navigation = read("src/features/admin/config/navigation.ts");
const aliasRoutes = aliasRoutesOf(routes, read);
for (const route of routes.filter((route) => !route.includes("[") && !aliasRoutes.has(route))) {
  const entry = new RegExp(`\\{ href: "${route.replace(/[[\]]/g, "\\$&")}", label: "[^"]*", permission: "([^"]+)"`);
  const match = navigation.match(entry);
  assert.ok(match, `${route} has no navigation entry`);
  const permission = match![1] as never;
  assert.ok(reader.includes(permission), `${route} is behind ${permission}, which video_reader does not hold`);
}

// 5. The mutations keep manage. Every video API route that writes still asks for it, and no write
//    path anywhere in the area is gated on the read permission.
const writeGuards = [
  "src/app/api/admin/video/slots/route.ts",
  "src/app/api/admin/video/switches/route.ts",
  "src/app/api/admin/video/automation-defaults/route.ts",
  "src/app/api/admin/video/publish-defaults/route.ts",
  "src/app/api/admin/video/requests/[id]/master/route.ts",
];
// A file that both reads and writes carries both permissions now, so the rule is per
// handler rather than per file: every mutating handler asks for video.manage and none of
// them accepts video.read. A file-level check passed only while a GET and a POST in the
// same file were forced to agree on one permission.
const HANDLER = /export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\s*\(/g;
for (const file of writeGuards) {
  const source = read(file);
  const marks = [...source.matchAll(HANDLER)];
  assert.ok(marks.length > 0, `${file} exports no handler`);
  for (const [index, mark] of marks.entries()) {
    const body = source.slice(mark.index, marks[index + 1]?.index ?? source.length);
    if (mark[1] === "GET") {
      assert.ok(body.includes("video.read"), `${file} GET must ask for video.read`);
      continue;
    }
    assert.match(body, /video\.manage/, `${file} ${mark[1]} writes, so it must keep asking for video.manage`);
    assert.ok(!body.includes("video.read"), `${file} ${mark[1]} must not accept the read permission for a write`);
  }
}
for (const file of ["src/app/(ar)/admin/system-actions.ts", "src/app/(ar)/admin/omnis/actions.ts"]) {
  const source = read(file);
  assert.ok(!source.includes("video.read"), `${file} writes, so it must not be gated on video.read`);
}

console.log(`admin video read area tests passed (${routes.length} pages)`);

// ---------------------------------------------------------------------------------------------
// The component pass: a reader must not be handed a control that will refuse.
// ---------------------------------------------------------------------------------------------

const access = read("src/features/admin/video-control/video-area-access.ts");
assert.match(access, /hasAdminPermission\(role, "video\.read"\)/, "canView comes from the read permission");
assert.match(access, /hasAdminPermission\(role, "video\.manage"\)/, "canManage comes from the manage permission");
assert.match(access, /hasAdminPermission\(role, "video\.delete"\)/, "canDelete comes from the delete permission");

// One resolver, on the server. No client in the area may decide a permission for itself, or the
// client's idea and the server's can drift and the drift is invisible until someone presses.
const clientDirs = [
  "src/features/admin/video-studio",
  "src/features/admin/video-templates",
  "src/features/admin/video-requests",
  "src/features/admin/video-library",
];
function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (entry.endsWith(".tsx")) out.push(full);
  }
  return out;
}
for (const dir of clientDirs) {
  for (const file of walk(dir)) {
    const source = readFileSync(file, "utf8");
    if (!source.startsWith('"use client"') && !source.startsWith("'use client'")) continue;
    assert.ok(!source.includes("hasAdminPermission"), `${file} is a client and must not decide a permission; the server resolves it`);
  }
}

// Each page resolves once and passes the answer down; each client gates its own writes on it.
const requestsPage = read("src/app/(ar)/admin/video/requests/page.tsx");
assert.match(requestsPage, /const access = videoAreaAccess\(admin\.role\)/, "the requests page resolves access once");
assert.match(requestsPage, /canManage=\{access\.canManage\}/, "the requests page passes canManage down");
const requestsClient = read("src/features/admin/video-requests/components/admin-video-requests-client.tsx");
assert.match(requestsClient, /canManage\?: boolean/, "the requests client takes canManage");
assert.match(requestsClient, /disabled=\{!canManage \|\|/, "the bulk approval is disabled for a reader, not silently refusing");
assert.match(requestsClient, /\{canManage && request\.status === "failed"/, "retry is not offered to a reader");
assert.match(requestsClient, /\{canManage && request\.status === "completed"/, "approval is not offered to a reader");

const clipsPage = read("src/features/admin/components/video-clips-panel.tsx");
assert.match(clipsPage, /canManage=\{videoAreaAccess\(admin\.role\)\.canManage\}/, "the clips page passes canManage down");
const clipsClient = read("src/features/admin/video-studio/components/admin-video-clips-client.tsx");
assert.match(clipsClient, /hidden=\{!canManage\}/, "the clip registration form is not shown to a reader");
assert.match(clipsClient, /\{canManage && clip\.status === "pending"/, "clip approval is not offered to a reader");
assert.match(clipsClient, /\{canManage && clip\.status !== "retired"/, "clip retirement is not offered to a reader");

const templatesPage = read("src/app/(ar)/admin/video/templates/page.tsx");
assert.match(templatesPage, /canManage=\{access\.canManage\}/, "the templates page passes canManage down");
const templatesClient = read("src/features/admin/video-templates/components/template-studio-client.tsx");
for (const control of ["createVersion", "approve(version)", "activate(version)", "runPreview(version)"]) {
  assert.ok(
    templatesClient.includes(`canManage && <button onClick={() => ${control}`) ||
      templatesClient.includes(`disabled={!canManage || !selectedTemplate`),
    `the template studio must gate ${control} on canManage`,
  );
}

const studioPage = read("src/app/(ar)/admin/video/studio/page.tsx");
assert.match(studioPage, /const writable = \(node: ReactNode\) => \(canManage \? node : <ReadOnlyNote \/>\)/, "the studio wraps every write panel the same way");
for (const panel of ["LaylProgramPanel", "HadyGenerator", "ProphetsPanel", "ProphetGenerator", "KidsGenerator", "PromoGenerator", "SourcesPanel", "ScriptsPanel", "VoicesPanel", "AssetsPanel"]) {
  assert.ok(studioPage.includes(`writable(<${panel}`) || studioPage.includes(`writable(\n      <${panel}`), `${panel} writes, so a reader must not be shown it`);
}
// The client now takes props (the publish times it displays), so the assertion allows attributes and
// still holds the thing it is about: the generator renders only behind canManage, with ReadOnlyNote
// for a reader. It was an exact-string match, which fails the moment a prop is added to a component
// whose gating has not changed.
assert.match(
  studioPage,
  /\{canManage \? <AdminVideoStudioClient[^>]*\/> : <ReadOnlyNote \/>\}/,
  "the generator itself is not shown to a reader",
);
assert.match(studioPage, /\{canManage \? <PurgeGeneratedVideosControl \/> : null\}/, "the purge control is not shown to a reader");

const libraryPage = read("src/features/admin/components/video-library-panel.tsx");
for (const control of ["UseAsClipButton", "NextKidsEpisodeButton", "NextLaylEpisodeButton"]) {
  assert.ok(libraryPage.includes(`access.canManage && <${control}`) || libraryPage.includes(`access.canManage ? (\n                  <${control}`), `${control} writes, so a reader must not be offered it`);
}
assert.match(libraryPage, /<ReadOnlyNote>/, "the library tells a reader why the actions are missing");

// 6. Every page in the video area is measured by the admin contrast sweep. The list fell behind the
//    area once: eight routes, none of them video, one of them (/admin/videos) a route that has never
//    existed. A sweep that measures a 404 and counts it as coverage is worse than a shorter list.
const sweepList = JSON.parse(read("scripts/contrast-admin-pages.json")) as { pages: string[] };
for (const route of routes.filter((route) => !route.includes("[") && !aliasRoutes.has(route))) {
  assert.ok(
    sweepList.pages.includes(route),
    `${route} is a video page the contrast sweep does not measure; add it to scripts/contrast-admin-pages.json`,
  );
}
// And every route the sweep claims to measure must be a page that exists, or the sweep is counting a
// 404 as a page.
for (const route of sweepList.pages) {
  const file = `src/app/(ar)${route}/page.tsx`;
  assert.ok(existsSync(resolve(process.cwd(), file)), `the contrast sweep lists ${route}, which has no page at ${file}`);
  const source = read(file);
  assert.doesNotMatch(source, /^\s*(permanentRedirect|redirect)\(/m, `the contrast sweep lists ${route}, which redirects instead of rendering`);
}
