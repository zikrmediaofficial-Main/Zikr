import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { stripComments } from "../lib/source-code.mjs";
import {
  ADMIN_ACCESS_TTL_MS,
  adminAccessVersion,
  cacheAdminAccess,
  invalidateAdminAccess,
  readCachedAdminAccess,
  resetAdminAccessCache,
} from "../../src/features/admin/services/admin-access-cache";

// The cache saves two round trips on a hot path. What it must never do is keep a
// permission that has already been taken away, so the invalidation behaviour is
// the part worth asserting rather than the hit rate.

const profile = (id: string, role: "panel_reader" | "admin") => ({
  id,
  email: `${id}@example.test`,
  display_name: id,
  role,
});

resetAdminAccessCache();

// A second read inside the TTL is served from the entry.
const reader = profile("user-1", "panel_reader");
cacheAdminAccess(reader, 1_000);
assert.equal(readCachedAdminAccess("user-1", 1_001)?.role, "panel_reader", "a fresh entry must be readable");

// The TTL is the backstop: past it, the next request resolves for itself.
assert.equal(
  readCachedAdminAccess("user-1", 1_000 + ADMIN_ACCESS_TTL_MS),
  null,
  "an entry at its expiry must not be served",
);

// THE CASE THE PARENT NAMED: a demotion takes effect on the NEXT request, not at
// the end of the TTL.
resetAdminAccessCache();
cacheAdminAccess(profile("user-2", "admin"), 5_000);
assert.equal(readCachedAdminAccess("user-2", 5_001)?.role, "admin", "precondition: the admin entry is cached");
invalidateAdminAccess("user-2");
assert.equal(
  readCachedAdminAccess("user-2", 5_002),
  null,
  "a role change must be visible on the next request, not after the TTL",
);
assert.equal(adminAccessVersion("user-2"), 1, "the invalidation must bump that user's version");

// One user's invalidation must not touch another's entry.
resetAdminAccessCache();
cacheAdminAccess(profile("user-3", "admin"), 9_000);
cacheAdminAccess(profile("user-4", "panel_reader"), 9_000);
invalidateAdminAccess("user-3");
assert.equal(readCachedAdminAccess("user-3", 9_001), null, "the invalidated user must resolve again");
assert.equal(
  readCachedAdminAccess("user-4", 9_001)?.role,
  "panel_reader",
  "another user's entry must survive an invalidation that was not theirs",
);

// The key is the verified session's user id: a read for an id that was never
// stored returns nothing rather than a neighbouring entry.
assert.equal(readCachedAdminAccess("user-never-seen", 9_001), null, "an unknown user must never read an entry");

// The role change that matters is wired to the invalidation. A cache with no
// caller of invalidateAdminAccess would pass every test above and still serve a
// demoted administrator until the TTL ran out.
const roleAction = stripComments(
  readFileSync("src/features/admin/actions/users.ts", "utf8"),
);
assert.match(
  roleAction,
  /admin_update_user_role[\s\S]*?invalidateAdminAccess\(userId\)/,
  "the role-change action must invalidate the resolved permissions after the database accepts the change",
);

// And the resolver has to consult it, otherwise the cache is a write-only store.
const adminService = stripComments(
  readFileSync("src/features/admin/services/admin.ts", "utf8"),
);
assert.match(adminService, /readCachedAdminAccess\(user\.id\)/, "the resolver must read the cache by the verified user id");
assert.match(adminService, /cacheAdminAccess\(resolved\)/, "the resolver must store what it resolved");
assert.match(
  adminService,
  /supabase\.auth\.getUser\(\)[\s\S]*?readCachedAdminAccess/,
  "the session must still be verified on every request BEFORE the cached role is trusted",
);

console.log("admin access cache: invalidation is immediate, the TTL is only a backstop, and the session is still verified every request");
