// The step-up gate: what it is allowed to do, and what it must never do again.
//
// Until 2026-12-11 four call sites passed `forceMfa: true`, so a code was demanded
// regardless of the `require_mfa_for_destructive` setting. The owner asked for that gone
// («الغيه خالص»): the setting is off, no authenticator is enrolled, and those four actions
// sent him to a page that announced «تم تفعيل MFA للعمليات المدمرة» and then hung on
// «جاري تجهيز التحقق…». The policy is now the only switch, and the copy on that page is
// read from the policy instead of remembered.
//
// 2026-12-19: the second factor is gone altogether, on the owner's instruction («الغاء ال mfa»).
// The step-up no longer asks for a code, so the assertion below no longer demands the policy gate;
// it demands the stronger thing instead - that nothing in these guards can ask for a factor, while
// the authorization check stays exactly where it was.
//
// What must stay: the authorization check. A step-up was never what decided whether a
// caller may act; the permission check is, and it runs first.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { resolveDestructiveMfaRequirement } from "../../src/features/admin/services/security-policy";
import { getEditableAdminSettingDefinition } from "../../src/features/admin/config/settings-registry";

const read = (path: string) => stripComments(readFileSync(path, "utf8"));
const security = read("src/features/admin/services/security.ts");
const actions = read("src/app/(ar)/admin/system-actions.ts");
const omnis = read("src/app/(ar)/admin/omnis/actions.ts");
const stepUpPage = read("src/app/(ar)/admin/security/step-up/page.tsx");

// 1. The policy fails closed and is the only input.
assert.equal(resolveDestructiveMfaRequirement(undefined), true, "an unreadable policy must require step-up");
assert.equal(resolveDestructiveMfaRequirement("nonsense"), true, "a malformed policy must require step-up");
assert.equal(resolveDestructiveMfaRequirement(true), true, "an enabled policy must require step-up");
assert.equal(resolveDestructiveMfaRequirement(false), false, "only an explicit false may disable step-up");

// 2. Nothing may force a step-up past the policy.
assert.equal((security.match(/forceMfa/g) ?? []).length, 0, "the guards must not carry a force flag");
for (const [name, source] of [["system-actions", actions], ["omnis actions", omnis]]) {
  const callSites = source.match(/requireAdminStepUp\([^)]*\)/g) ?? [];
  assert.ok(callSites.length > 0, `${name} must still gate its actions through requireAdminStepUp`);
  for (const call of callSites) {
    assert.ok(!/,\s*true\s*\)/.test(call), `${name} must not force a step-up past the policy: ${call}`);
  }
}

// 3. The authorization check is untouched and still comes first.
assert.match(
  security,
  /const profile = await requireAdminPermission\(permission\);\n  if \(!abacAllowed/,
  "the page guard must check the role and ABAC before anything else",
);
// The second factor was removed on 19 December 2026. The guard must not be able to demand one,
// and it must still be the permission check that decides.
assert.ok(
  !security.includes("getAuthenticatorAssuranceLevel"),
  "the admin guard must not ask the auth provider for an assurance level any more",
);
assert.ok(
  !/\/admin\/security\/step-up/.test(security),
  "the admin guard must not send anyone to the step-up page any more",
);
assert.equal(
  (security.match(/await destructiveMfaRequired\(\)/g) ?? []).length,
  0,
  "the admin guard must not read the step-up policy at all any more",
);
assert.equal(
  (security.match(/await requireAdminPermission\(permission\)/g) ?? []).length,
  1,
  "the page guard must still check the role, exactly once",
);
assert.equal(
  (security.match(/await requireAdminPermissionApi\(permission\)/g) ?? []).length,
  1,
  "the API guard must still check the role, exactly once",
);
assert.match(
  security,
  /const auth = await requireAdminPermissionApi\(permission\);\n  if \(!auth\.ok\) return auth;/,
  "the API guard must reject a caller without the permission before the policy is read",
);

// 4. Settings writes still resolve the registry's step-up policy, and the permission check
// is what protects them while the policy is off.
assert.equal(
  getEditableAdminSettingDefinition("require_mfa_for_destructive")?.stepUpPolicy,
  "always",
  "changing the destructive-MFA policy must stay registered as a step-up definition",
);
assert.equal(getEditableAdminSettingDefinition("maintenance_mode")?.stepUpPolicy, "policy", "maintenance mode must follow the policy");
assert.equal(getEditableAdminSettingDefinition("admin_alerts_enabled")?.stepUpPolicy, "policy", "admin alerts must follow the policy");
assert.match(
  actions,
  /definition\.stepUpPolicy === "none"[\s\S]*?await requireAdminPermission\(definition\.permission\)/,
  "a definition that opts out of step-up must still pass the permission check",
);
assert.match(actions, /await requireAdminStepUp\(definition\.permission, "\/admin\/settings"\);/, "the generic settings action must gate on the policy");
assert.match(actions, /await requireAdminStepUp\(definition\.permission, "\/admin\/automation"\);/, "video setting writes must gate on the policy");
assert.ok(
  actions.indexOf('const profile = definition.stepUpPolicy === "none"') <
    actions.indexOf('await supabaseServerAdminRequest("/rest/v1/admin_settings?on_conflict=key"'),
  "authorization must precede the privileged settings mutation",
);
assert.match(
  actions,
  /const validation = validateAdminSettingValue\(key, rawValue\)[\s\S]*?if \(!validation\.ok\) throw new Error\(validation\.error\)/,
  "generic settings writes must use the shared typed validator before persistence",
);
assert.match(
  actions,
  /if \(key === "video_automation_enabled"\)[\s\S]*?purgeLeaseBlocksGeneration\(lease\)/,
  "the video-generation lock must remain enforced while writes use the registry",
);

// 5. The step-up page describes the policy it reads, never a remembered one.
assert.match(stepUpPage, /const mfaRequired = await destructiveMfaRequired\(\);/, "the step-up page must read the policy");
assert.ok(!stepUpPage.includes("تم تفعيل MFA"), "the page must not announce a policy it has not read");
assert.match(stepUpPage, /mfaRequired \? "تحقق إضافي مطلوب" : "التحقق الإضافي غير مفعّل"/, "the heading must follow the policy");

console.log("Admin gate: no second factor, authorization intact, permission check first.");
