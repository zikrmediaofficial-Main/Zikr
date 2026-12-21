import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import test from "node:test";

// A denial used to send a signed-in admin to /profile?error=admin_permission_required: the member
// profile, a raw token, and no way to tell a denial from a downgrade. Three measurement passes
// read that as the panel silently losing a role.
const source = stripComments(stripComments(readFileSync("src/features/admin/services/admin.ts", "utf8")));
const page = stripComments(stripComments(readFileSync("src/app/(ar)/access-unavailable/page.tsx", "utf8")));

test("a denial lands on the admin access page, naming the permission", () => {
  assert.doesNotMatch(source, /redirect\('\/profile\?error=admin_permission_required'\)/);
  assert.match(source, /reason=denied&permission=/);
  assert.match(source, /await redirectToDenied\(/);
});

test("the access page says denial and unreadable permissions are different states", () => {
  assert.match(page, /denied \?/);
  assert.match(page, /required: \{permission\}/);
});
