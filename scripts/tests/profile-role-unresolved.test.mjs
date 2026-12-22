// On 2026-12-12 a burst of Cloudflare 1102s made the delegated-role lookup fail, and the panel
// answered that failure with a demotion: a super admin was sent to /profile?error=admin_permission_required,
// where the page rendered the literal token in a red box, and the profile itself showed the
// account as "مستخدم".
//
// The access path was already fixed before this: getAdminAccess returns unavailable, never a
// lower role, and sends the person to /access-unavailable with a retry. This holds the two
// places where the same mistake could come back, both of them display-only:
//   - a role that could not be read is reported as unread, not as "user";
//   - an error code the page does not know never reaches the person as a raw token.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

const read = (path) => stripComments(readFileSync(path, "utf8"));

const profileService = read("src/features/profile/services/profile.ts");
const profilePage = read("src/app/(ar)/profile/page.tsx");

// The display role: a failed lookup is not an answer.
assert.match(profileService, /const roleUnresolved = Boolean\(assignmentRes\.error\)/, "the profile must record that the role lookup failed");
assert.match(
  profileService,
  /const effectiveRole = roleUnresolved\s*\?\s*null\s*:\s*resolveAdminRole\(/,
  "an unread role must be null, not resolved to a lower role",
);
assert.match(profileService, /role_unresolved: roleUnresolved/, "the unresolved flag must travel with the profile");

// The page: say what happened instead of showing a demotion or a token.
assert.match(profilePage, /const roleUnresolved = Boolean\(profile\?\.role_unresolved\)/, "the page must read the flag");
assert.match(profilePage, /roleUnresolved \? "الصلاحية غير متاحة الآن"/, "the badge must say the role is unavailable, not that the account is a user");
assert.match(profilePage, /تعذّر التحقق من صلاحية الإدارة في هذه اللحظة/, "the page must explain a failed role check");
assert.doesNotMatch(
  profilePage,
  /PROFILE_ERRORS\[params\.error\] \?\? params\.error/,
  "an unknown error code must never be rendered to the person as a raw token",
);

// And the guard that a new code cannot slip through: every code the admin service redirects
// with must have a sentence on the profile page.
const adminService = read("src/features/admin/services/admin.ts");
const codes = [...adminService.matchAll(/\/profile\?error=([a-z_]+)/g)].map((match) => match[1]);
const known = new Set([...profilePage.matchAll(/^\s{2}([a-z_]+):\s*"/gm)].map((match) => match[1]));
for (const code of new Set(codes)) {
  assert.ok(known.has(code), `the profile page has no sentence for the error code ${code}`);
}

console.log("profile-role-unresolved: an unread role is reported as unread, and no error code reaches the person raw");
