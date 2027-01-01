// Seeing the admin and acting in it are two permissions, and this test is what keeps them apart.
//
// On 16 December a lane tried to give itself eyes on the panel and found there was no such thing:
// 64 of 65 admin pages called requireAdminPermission with the manage permission of their area, so
// any account that could look could also press. The video area was fixed first, and its comment
// says the reason better than this file can:
//
//   "Until this existed, video.manage was the only way to open the control centre, so any account
//    that could see the page could also press its switches: a reader account was a write credential."
//
// The rest of the areas are this same change repeated, and these three tests are the part that has
// to survive the repetition - a rule that holds only on the day it was written is not a rule.

import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const { ADMIN_PERMISSIONS, ADMIN_ROLE_PERMISSIONS } = await import(
  "../../src/lib/access/admin-permissions"
);

type Permission = keyof typeof ADMIN_PERMISSIONS;
type Role = keyof typeof ADMIN_ROLE_PERMISSIONS;

/**
 * Every permission that lets somebody change something, and the read permission it requires.
 *
 * A manage permission is not allowed to be the only way in: whoever can act in an area must be able
 * to see it, and whoever can see it must not thereby be able to act. That is why the map runs
 * manage -> read and not the other way round.
 */
const MANAGE_REQUIRES_READ: Record<string, Permission> = {
  "content.manage": "content.read",
  "content.publish": "content.read",
  "content.delete": "content.read",
  "library.manage": "content.read",
  "sources.manage": "sources.read",
  "knowledge.manage": "knowledge.read",
  "kids.manage": "kids.read",
  "prophets.manage": "prophets.read",
  "battles.manage": "battles.read",
  "media.manage": "media.read",
  "video.manage": "video.read",
  "video.delete": "video.read",
  "social.manage": "social.read",
  "social.publish": "social.read",
  "sections.manage": "sections.read",
  "users.roles": "users.read",
  "audio.manage": "audio.read",
  "android.manage": "android.read",
  "site.metadata.manage": "site.metadata.read",
  "settings.manage": "settings.read",
  "notifications.manage": "notifications.read",
  "security.manage": "security.read",
  "release.manage": "release.read",
  "system.manage": "system.read",
};

/** The manage sets as they stand today. This PR may add reads; it may not move a single one of these. */
const MANAGE_BASELINE: Record<string, string[]> = {
  user: [],
  admin: [], // admin holds every permission, so its manage set is derived below
  super_admin: [],
  content_manager: [
    "content.manage", "content.publish", "content.delete", "library.manage", "sources.manage",
    "knowledge.manage", "kids.manage", "prophets.manage", "battles.manage", "media.manage",
    "sections.manage",
  ],
  editor: [
    "content.manage", "content.publish", "library.manage", "sources.manage", "knowledge.manage",
    "kids.manage", "prophets.manage", "battles.manage", "media.manage", "sections.manage",
  ],
  video_manager: ["media.manage", "video.manage", "video.delete"],
  video_reader: [],
  social_manager: ["media.manage", "social.manage", "social.publish", "notifications.manage"],
  moderator: ["content.manage", "library.manage", "kids.manage"],
  seo_manager: ["content.manage", "site.metadata.manage"],
  analyst: [],
  support: ["notifications.manage"],
};

/** A write permission: anything that lets a role change something, whatever it is called. */
function isWritePermission(permission: string): boolean {
  return (
    permission.endsWith(".manage") ||
    permission.endsWith(".publish") ||
    permission.endsWith(".delete") ||
    permission.endsWith(".roles")
  );
}

function managePermissionsOf(role: Role): string[] {
  return [...ADMIN_ROLE_PERMISSIONS[role]].filter(isWritePermission).sort();
}

// 1. Every role that can act in an area can also see it.
{
  const failures: string[] = [];
  for (const role of Object.keys(ADMIN_ROLE_PERMISSIONS) as Role[]) {
    const held = new Set<string>(ADMIN_ROLE_PERMISSIONS[role]);
    for (const permission of ADMIN_ROLE_PERMISSIONS[role]) {
      const read = MANAGE_REQUIRES_READ[permission];
      if (!read) continue;
      if (!held.has(read)) failures.push(`${role} holds ${permission} without ${read}`);
    }
  }
  assert.deepEqual(
    failures,
    [],
    "a role that can act in an area must be able to see it: " + failures.join("; "),
  );
}

// 2. No admin page asks for a manage permission to render itself.
{
  const root = "src/app/(ar)/admin";
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      if (!/\.(tsx|ts)$/.test(entry)) continue;
      // Only the page and layout of a route decide whether somebody may look at it. Action files
      // and API routes are the places a manage permission belongs, and they are not scanned.
      if (!/^(page|layout)\.tsx$/.test(entry)) continue;
      const source = readFileSync(path, "utf8");
      for (const match of source.matchAll(/requireAdminPermission(?:Api)?\(\s*["']([a-z.]+)["']/g)) {
        const permission = match[1];
        if (MANAGE_REQUIRES_READ[permission]) {
          offenders.push(`${path} gates its own render on ${permission}`);
        }
      }
    }
  };
  walk(root);
  assert.deepEqual(
    offenders,
    [],
    "a page must gate its render on a read permission, not a manage permission: " + offenders.join("; "),
  );
}

// 3. This change adds reads. It does not move a manage permission between roles.
{
  const allPermissions = Object.keys(ADMIN_PERMISSIONS) as string[];
  for (const role of Object.keys(ADMIN_ROLE_PERMISSIONS) as Role[]) {
    const expected = MANAGE_BASELINE[role];
    if (!expected) continue;
    const actual = managePermissionsOf(role);
    if (role === "admin" || role === "super_admin") {
      // These two hold every permission by construction; their manage set is the whole catalogue
      // and moves only when a permission is added, which is the point of the slice.
      assert.deepEqual(
        actual,
        allPermissions.filter(isWritePermission).sort(),
        `${role} must still hold every manage permission`,
      );
      continue;
    }
    assert.deepEqual(
      actual,
      [...expected].sort(),
      `${role}'s manage permissions must not change in a read-only split`,
    );
  }
}

// 4. A reader can open the panel and change nothing: the role exists, it has access and at least one
//    area read, and it holds no manage permission at all.
{
  const readers = (Object.keys(ADMIN_ROLE_PERMISSIONS) as Role[]).filter((role) => {
    const held = ADMIN_ROLE_PERMISSIONS[role];
    return held.includes("admin.access") && managePermissionsOf(role).length === 0 && held.some((p) => p.endsWith(".read"));
  });
  assert.ok(
    readers.length > 0,
    "the panel needs at least one role that can look and cannot act - the point of the split",
  );
}

// 5. A reader can actually open every page: the role that cannot act holds the gate of every admin
//    page. This is the difference between "the panel has a reader role" and "a reader can use it" -
//    a page whose gate the reader lacks renders nothing for them, and nothing in the permission
//    matrix would say so.
{
  // One page a reader does not reach, and the reason is a decision rather than an oversight: the
  // user list carries every account's email and role. "Can look at the panel" is not the same as
  // "can look at the people in it", and granting that is a privacy choice, not a mechanical one.
  // The map fails closed in both directions: an exempt page that no longer needs its exemption is
  // a failure too, so an exemption cannot outlive the reason for it.
  const READER_EXEMPT: Record<string, string> = {
    "src/app/(ar)/admin/users/page.tsx": "the user list carries every account's email and role",
  };
  const exemptSeen = new Set<string>();
  const reader = new Set<string>(ADMIN_ROLE_PERMISSIONS.panel_reader);
  const root = "src/app/(ar)/admin";
  const unreachable: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      if (!/^page\.tsx$/.test(entry)) continue;
      const source = readFileSync(path, "utf8");
      const gates = [...source.matchAll(/requireAdminPermission(?:Api)?\(\s*["']([a-z.]+)["']/g)].map((m) => m[1]);
      if (READER_EXEMPT[path] && gates.every((permission) => reader.has(permission))) {
        unreachable.push(`${path} is exempt for "${READER_EXEMPT[path]}" but a reader can reach it now - remove the exemption`);
        continue;
      }
      if (READER_EXEMPT[path]) {
        exemptSeen.add(path);
        continue;
      }
      for (const permission of gates) {
        if (!reader.has(permission)) unreachable.push(`${path} needs ${permission}`);
      }
    }
  };
  walk(root);
  assert.deepEqual(
    unreachable,
    [],
    "panel_reader must hold the gate of every admin page, or the page renders nothing for a reader: " +
      unreachable.join("; "),
  );
  for (const path of Object.keys(READER_EXEMPT)) {
    assert.ok(exemptSeen.has(path), `${path} is exempt but no longer exists - drop the exemption`);
  }
}

console.log("admin read permissions: ok");

/**
 * Every role the application can assign is a role the database will accept.
 *
 * This is the same defect as the verifiers, one layer down. `admin_role_assignments.role` carries a
 * CHECK constraint, and the list in that constraint is a copy of ADMIN_ROLE_PERMISSIONS that nothing
 * compares to it. On 21 December the copy was missing `video_reader` and the brand-new
 * `panel_reader`: the panel offered both in its dropdown, the action validated both against the
 * code, and the insert was refused by the database with 23514 - a failure that names a constraint
 * and sends whoever reads it to the wrong layer.
 *
 * So the copy is read here, out of the migrations that actually define it, and compared to the code.
 * A role added to ADMIN_ROLE_PERMISSIONS without a migration fails this test; a migration that adds
 * a role the code does not have fails it too, which is the direction that matters if a role is ever
 * removed.
 */
{
  const migrationsDir = join("supabase", "migrations");
  const files = readdirSync(migrationsDir)
    .filter((name) => name.endsWith(".sql"))
    .sort();

  // The last migration that defines the constraint wins: `drop constraint ... if exists` followed by
  // `add constraint` in one file is the shape, so the add is the last mention in that file.
  let fromDatabase: string[] | null = null;
  let definingFile = "";
  for (const file of files) {
    const sql = readFileSync(join(migrationsDir, file), "utf8");
    const constraintAt = sql.lastIndexOf("admin_role_assignments_role_check");
    let block: string | null = null;
    if (constraintAt !== -1) {
      block = sql.slice(constraintAt, constraintAt + 900);
    } else {
      const createTable = sql.search(/role\s+text\s+NOT\s+NULL\s+CHECK\s*\(/i);
      if (createTable !== -1) block = sql.slice(createTable, createTable + 400);
    }
    if (block) {
      fromDatabase = [...new Set([...block.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]))];
      definingFile = file;
    }
  }

  assert.ok(
    fromDatabase,
    "no migration defines admin_role_assignments.role's CHECK - the comparison below would pass over nothing",
  );

  const assignableInCode = Object.keys(ADMIN_ROLE_PERMISSIONS)
    .filter((role) => role !== "user" && role !== "admin")
    .sort();

  assert.deepEqual(
    [...fromDatabase!].sort(),
    assignableInCode,
    `${definingFile} accepts a different set of roles than ADMIN_ROLE_PERMISSIONS. ` +
      "The database refusing a role the code offers is a 23514 at the moment somebody tries to use " +
      "it; the database accepting a role the code has never heard of is a role that grants nothing " +
      "and looks like a permission problem.",
  );

  // The same list exists a second time, inside admin_update_user_role's v_allowed_roles, and finding
  // only the first one is exactly how the constraint fix shipped and the provisioning run still
  // failed with 22023 "invalid administrator role". A rule that lives in two places in one database
  // is a rule with two chances to be half-fixed.
  let fromFunction: string[] | null = null;
  let functionFile = "";
  for (const file of files) {
    const sql = readFileSync(join(migrationsDir, file), "utf8");
    // The assignment, not the variable: the function also reads v_allowed_roles in its guard, and
    // searching for the last mention of the name finds that line instead of the list.
    const assignment = sql.match(/v_allowed_roles[^=]*:=\s*ARRAY\[([\s\S]*?)\]/);
    if (!assignment) continue;
    fromFunction = [...new Set([...assignment[1].matchAll(/'([a-z_]+)'/g)].map((match) => match[1]))];
    functionFile = file;
  }

  assert.ok(
    fromFunction,
    "no migration defines admin_update_user_role's v_allowed_roles - the comparison below would pass over nothing",
  );

  assert.deepEqual(
    [...fromFunction!].sort(),
    [...assignableInCode, "admin", "user"].sort(),
    `${functionFile} accepts a different set of roles than ADMIN_ROLE_PERMISSIONS. ` +
      "This function refuses a role with 22023 before the CHECK constraint ever sees it, so a role " +
      "widened in the constraint alone still cannot be assigned - which is what happened.",
  );
}

// 6. A panel is a page's body, not a page. A component that refuses to render without a write
//    permission leaves the screen unviewable for a reader even when its route is readable, and the
//    page-level scan above cannot see it: the route is fine, the body is not. This is the same rule
//    as 2, one level down.
//
//    The exceptions are panels whose controls are not yet gated per role. Flipping their guard to the
//    read permission without hiding what a reader cannot press would trade "you cannot look" for
//    "you can look at buttons that fail" - a different defect, not a fix. Each is listed with the
//    reason and must leave the list when its controls learn to hide themselves.
{
  const EXEMPT: Record<string, string> = {
    "src/features/admin/video-studio/panels/assets-panel.tsx":
      "its controls are not gated per role yet; hiding them is the next step for the video area",
    "src/features/admin/video-studio/panels/scripts-panel.tsx":
      "its controls are not gated per role yet; hiding them is the next step for the video area",
    "src/features/admin/video-studio/panels/sources-panel.tsx":
      "its controls are not gated per role yet; hiding them is the next step for the video area",
    "src/features/admin/video-studio/panels/visuals-panel.tsx":
      "its controls are not gated per role yet; hiding them is the next step for the video area",
    "src/features/admin/video-studio/panels/voices-panel.tsx":
      "its controls are not gated per role yet; hiding them is the next step for the video area",
  };
  const offenders: string[] = [];
  const roots = ["src/features/admin", "src/app/(ar)/admin"];
  const scan = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        scan(path);
        continue;
      }
      if (!path.endsWith(".tsx")) continue;
      if (/^(page|layout)\.tsx$/.test(entry)) continue;
      const source = readFileSync(path, "utf8");
      // A React component is an exported async function whose name starts uppercase. An action
      // handler is lower-case by convention in this tree, and a manage permission belongs there.
      for (const match of source.matchAll(/export\s+(?:default\s+)?async\s+function\s+([A-Z][A-Za-z0-9]*)\s*\(/g)) {
        const body = source.slice(match.index, match.index + 900);
        const guard = body.match(/requireAdminPermission\(\s*["']([a-z.]+)["']/);
        if (!guard) continue;
        if (!isWritePermission(guard[1])) continue;
        if (EXEMPT[path]) continue;
        offenders.push(`${path} renders ${match[1]} only for holders of ${guard[1]}`);
      }
    }
  };
  for (const root of roots) scan(root);
  assert.deepEqual(
    offenders,
    [],
    "a component must gate its render on a read permission, or say in EXEMPT why it cannot yet: " +
      offenders.join("; "),
  );
}
