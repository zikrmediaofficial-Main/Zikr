import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import {
  ADMIN_PERMISSIONS,
  ADMIN_ROLE_PERMISSIONS,
  type AdminRole,
} from "../../src/lib/access/admin-permissions";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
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
assert.ok(routes.length >= 10, `expected the video area to have at least ten pages, found ${routes.length}`);
for (const route of routes) {
  const source = read(`src/app/(ar)/admin${route.slice("/admin".length)}/page.tsx`);
  assert.match(source, /requireAdminPermission\(["']video\.read["']\)/, `${route} must render on video.read`);
  assert.doesNotMatch(source, /requireAdminPermission\(["']video\.manage["']\)/, `${route} must not require video.manage to render`);
}

// 4. Every page in the area has a navigation entry, and that entry asks for a permission the
//    reader holds. A page with no door is a page only a URL-remembering person can reach.
//    Detail routes are reached from their list, so they are exempt from the door check and keep
//    the read assertion above.
const navigation = read("src/features/admin/config/navigation.ts");
for (const route of routes.filter((route) => !route.includes("["))) {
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
for (const file of writeGuards) {
  const source = read(file);
  assert.match(source, /video\.manage/, `${file} writes, so it must keep asking for video.manage`);
  assert.ok(!source.includes("video.read"), `${file} must not accept the read permission for a write`);
}
for (const file of ["src/app/(ar)/admin/system-actions.ts", "src/app/(ar)/admin/omnis/actions.ts"]) {
  const source = read(file);
  assert.ok(!source.includes("video.read"), `${file} writes, so it must not be gated on video.read`);
}

console.log(`admin video read area tests passed (${routes.length} pages)`);
