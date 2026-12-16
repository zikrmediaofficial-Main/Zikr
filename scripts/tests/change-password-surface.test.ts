import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// The password surface, asserted as a set of reachable pages rather than as a set of files.
//
// Three cases exist and each needs a place to happen: I forgot it (a request page), I followed
// the recovery link (a page that sets a new password), and I still know it and want to change it
// (a section in my own account). Two of the three existed in Arabic only, and the third did not
// exist at all; this pins all three, in both trees.

const read = (path: string) => readFileSync(path, "utf8");

// 1. The request page, and the way in from the sign-in form.
const login = read("src/features/auth/components/login-page.tsx");
assert.match(login, /href="\/auth\/forgot"/, "the sign-in form must link to the password request page");
for (const tree of ["(ar)", "en"]) {
  assert.ok(read(`src/app/${tree}/auth/forgot/page.tsx`).length > 0, `${tree} must have the request page`);
}

// 2. The recovery page, and the action behind it.
for (const tree of ["(ar)", "en"]) {
  assert.ok(read(`src/app/${tree}/auth/reset/page.tsx`).length > 0, `${tree} must have the recovery page`);
}
const reset = read("src/features/auth/components/reset-password-page.tsx");
assert.match(reset, /updatePasswordAction/, "the recovery page must set the password through the recovery action");

// 3. The signed-in change-password section, mounted where a reader looks for it.
const settings = read("src/app/(ar)/settings/page.tsx");
assert.match(settings, /<ChangePasswordSection \/>/, "the settings page must render the change-password section");
const section = read("src/features/auth/components/change-password-section.tsx");
assert.match(section, /changePasswordAction/, "the section must change the password through its own action");

// The action itself: a session is not proof of ownership, so the current password is verified
// before anything is updated, and the recovery action is left alone because it has no password
// to ask for yet.
const actions = read("src/features/auth/actions.ts");
const changeBody = actions.split("export async function changePasswordAction")[1]?.split("export async function forgotAction")[0] ?? "";
assert.ok(changeBody.length > 0, "changePasswordAction must exist");
assert.match(changeBody, /formData\.get\('currentPassword'\)/, "the change action must read the current password");
const verifyAt = changeBody.indexOf("signInWithPassword");
const updateAt = changeBody.indexOf("updateUser({ password })");
assert.ok(verifyAt > 0, "the change action must verify the current password");
assert.ok(updateAt > verifyAt, "the current password must be verified before the new one is stored");
assert.match(changeBody, /isStrongPassword\(password\)/, "the new password must meet the same policy as registration");
assert.match(changeBody, /isPwnedPassword\(password\)/, "the new password must be screened against known breaches");

const recoveryBody = actions.split("export async function updatePasswordAction")[1]?.split("export async function changePasswordAction")[0] ?? "";
assert.doesNotMatch(
  recoveryBody,
  /currentPassword/,
  "the recovery action must not ask for a password the reader does not have",
);

console.log("change-password surface: request page, recovery page and signed-in section, in both trees");
