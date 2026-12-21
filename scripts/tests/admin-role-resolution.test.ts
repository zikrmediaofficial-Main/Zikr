import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments, stripSqlComments } from "../lib/source-code.mjs";
import { hasAdminPermission, resolveAdminRole, resolveAdminRoleState } from "../../src/features/admin/services/permissions";
import { resolveDestructiveMfaRequirement } from "../../src/features/admin/services/security-policy";
import { getEditableAdminSettingDefinition } from "../../src/features/admin/config/settings-registry";

assert.equal(resolveAdminRole("admin", null), "admin", "a full admin without a delegated assignment remains a full admin");
assert.equal(resolveAdminRole("admin", "content_manager"), "content_manager", "a valid delegated assignment must be respected");
assert.equal(resolveAdminRole("admin", "editor"), "editor");
assert.equal(resolveAdminRole("admin", "moderator"), "moderator");
// A failed lookup is "unknown", not "user". The old resolver returned the visitor
// role, and the guard then redirected to /profile as if access had been decided:
// a super admin was demoted to a visitor by a transient database error.
assert.deepEqual(
  resolveAdminRoleState("admin", null, true),
  { status: "unresolved", reason: "assignment_lookup_failed" },
  "an assignment lookup failure must be reported as unresolved, not as the visitor role",
);
assert.notEqual(resolveAdminRoleState("admin", "content_manager", true).status, "resolved", "a failed lookup must never resolve to a privilege");
assert.deepEqual(
  resolveAdminRoleState("user", "content_manager", true),
  { status: "resolved", role: "user" },
  "a non-admin profile flag is a real denial even when the assignment read fails",
);
assert.equal(resolveAdminRole("admin", "not-a-role"), "user", "an invalid assignment must fail closed");
assert.equal(resolveAdminRole("admin", "__proto__"), "user", "inherited object keys are not valid roles");
assert.equal(resolveAdminRole("user", "content_manager"), "user", "delegated assignments cannot override a non-admin profile flag");
assert.equal(resolveAdminRole("user", null), "user");
const adminGuardSource = stripComments(stripComments(stripComments(readFileSync("src/features/admin/services/admin.ts", "utf8"))));
assert.ok(
  adminGuardSource.includes("/access-unavailable?next="),
  "a role that could not be read must render an explicit unavailable state with a retry, never a lower privilege",
);
assert.ok(
  adminGuardSource.includes("status: 503"),
  "the API guard must answer 503 when the role could not be read, not 403 as if it were a denial",
);
assert.match(
  adminGuardSource,
  /access\.status === 'unavailable'[\s\S]{0,400}redirect\(`\/access-unavailable/,
  "the page guard must branch on the unresolved state before any permission check",
);
const profilePage = stripComments(stripComments(stripComments(readFileSync("src/app/(ar)/profile/page.tsx", "utf8"))));
assert.ok(
  profilePage.includes("PROFILE_ERRORS[params.error]"),
  "error codes must be rendered as sentences; the raw token admin_permission_required is not a message",
);
const unavailablePage = stripComments(stripComments(stripComments(readFileSync("src/app/(ar)/access-unavailable/page.tsx", "utf8"))));
for (const token of ["إعادة المحاولة", "لم يتغيّر شيء في حسابك", "robots: { index: false, follow: false }"]) {
  assert.ok(unavailablePage.includes(token), `the unavailable page must explain the state and offer a retry: ${token}`);
}

assert.equal(hasAdminPermission("support", "users.read"), true);
assert.equal(hasAdminPermission("support", "audit.read"), false, "support must not inherit audit access from users.read");
assert.equal(hasAdminPermission("support", "users.roles"), false, "read-only support must not receive role-management controls");
assert.equal(hasAdminPermission("admin", "users.roles"), true);
assert.equal(hasAdminPermission("admin", "audit.read"), true);
assert.equal(hasAdminPermission("super_admin", "users.roles"), true);
assert.equal(hasAdminPermission("moderator", "content.manage"), true);
assert.equal(hasAdminPermission("moderator", "content.publish"), false, "moderators may review content but must not see publish controls");
assert.equal(hasAdminPermission("moderator", "content.delete"), false, "moderators must not see delete controls");
assert.equal(hasAdminPermission("editor", "content.publish"), true);
assert.equal(hasAdminPermission("editor", "content.delete"), false, "editors may publish but may not delete content");
assert.equal(hasAdminPermission("content_manager", "content.delete"), true);

const contentPage = stripComments(stripComments(stripComments(readFileSync("src/app/(ar)/admin/content/page.tsx", "utf8"))));
const contentConsole = stripComments(stripComments(stripComments(readFileSync("src/app/(ar)/admin/content/content-console.tsx", "utf8"))));
assert.match(contentPage, /hasAdminPermission\(admin\.role, 'content\.publish'\)/);
assert.match(contentPage, /hasAdminPermission\(admin\.role, 'content\.delete'\)/);
assert.match(contentPage, /canPublish=\{canPublish\}/);
assert.match(contentPage, /canDelete=\{canDelete\}/);
// The console renders these across lines now that the table is the shared one; the assertion is about
// the gate being on the action, not about how the JSX is wrapped.
assert.match(contentConsole, /canPublish \? \(\s*<form action=\{safeTogglePublishAction\}/);
assert.match(contentConsole, /canPublish && scheduledAvailable/);
assert.match(contentConsole, /canDelete \? \(\s*<form action=\{safeDeleteContentAction\}/);

assert.equal(hasAdminPermission("moderator", "kids.manage"), true);
assert.equal(hasAdminPermission("moderator", "media.manage"), false);
assert.equal(hasAdminPermission("moderator", "content.publish"), false);
assert.equal(hasAdminPermission("editor", "kids.manage"), true);
assert.equal(hasAdminPermission("editor", "media.manage"), true);
assert.equal(hasAdminPermission("editor", "content.publish"), true);

const kidsOverviewPage = stripComments(stripComments(stripComments(readFileSync("src/app/(ar)/admin/kids/page.tsx", "utf8"))));
assert.match(kidsOverviewPage, /hasAdminPermission\(admin\.role, "content\.publish"\)/);
assert.match(kidsOverviewPage, /hasAdminPermission\(admin\.role, "media\.manage"\)/);
assert.match(kidsOverviewPage, /canPublish=\{canPublish\} canManageMedia=\{canManageMedia\}/);
// /admin/kids/content redirected into /admin/kids: one screen, one URL, one page to read.
const kidsContentManager = stripComments(stripComments(stripComments(readFileSync("src/features/admin/components/kids-content-manager.tsx", "utf8"))));
const kidsContentActions = stripComments(stripComments(stripComments(readFileSync("src/app/(ar)/admin/kids/actions.ts", "utf8"))));
assert.match(kidsContentManager, /canManageMedia \? <CloudinaryImageUploadField/);
assert.match(kidsContentManager, /canPublish \? <label/);
assert.match(kidsContentActions, /if \(published \|\| ageAppropriate\) await requireAdminStepUp\("content\.publish"/);
assert.match(kidsContentActions, /requireAdminPermission\("media\.manage"\)/);


assert.equal(resolveDestructiveMfaRequirement(false), false, "an explicit false setting may disable optional step-up MFA");
assert.equal(resolveDestructiveMfaRequirement(true), true);
assert.equal(resolveDestructiveMfaRequirement(undefined), true, "a missing MFA setting must fail closed");
assert.equal(resolveDestructiveMfaRequirement(null), true, "a null MFA setting must fail closed");
assert.equal(resolveDestructiveMfaRequirement("false"), true, "a malformed string must not disable destructive-action MFA");

const securityService = stripComments(stripComments(stripComments(readFileSync("src/features/admin/services/security.ts", "utf8"))));
const adminSystemActions = stripComments(stripComments(stripComments(readFileSync("src/app/(ar)/admin/system-actions.ts", "utf8"))));
assert.equal(
  getEditableAdminSettingDefinition("require_mfa_for_destructive")?.stepUpPolicy,
  "always",
  "changing the destructive-action MFA policy must stay registered as a step-up definition",
);
// The registry still selects the step-up path; what is gone is the forced override that
// ignored the policy itself (owner's instruction, 2026-12-11).
assert.match(
  adminSystemActions,
  /definition\.stepUpPolicy === "none"[\s\S]*?requireAdminStepUp\(definition\.permission, "\/admin\/settings"\)/,
  "the shared settings action must derive step-up from registry metadata and the configured policy",
);
assert.doesNotMatch(
  adminSystemActions,
  /requireAdminStepUp\([^)]*,\s*true\)/,
  "no settings action may force a step-up past the configured policy",
);

const securityPage = stripComments(stripComments(stripComments(readFileSync("src/app/(ar)/admin/security/page.tsx", "utf8"))));
const settingsPage = stripComments(stripComments(stripComments(readFileSync("src/app/(ar)/admin/settings/page.tsx", "utf8"))));
assert.match(securityService, /resolveDestructiveMfaRequirement\(rows\[0\]\?\.value\)/, "runtime enforcement must fail closed when the setting row is absent");
assert.match(securityPage, /resolveDestructiveMfaRequirement\(settings\.require_mfa_for_destructive\)/, "the security dashboard must display the same fail-closed effective policy");
assert.match(settingsPage, /key === "require_mfa_for_destructive"[\s\S]*?resolveDestructiveMfaRequirement\(storedValue\)/, "the registry-driven settings form must show MFA enabled when the setting is missing or malformed");

const usersPage = stripComments(stripComments(stripComments(readFileSync("src/app/(ar)/admin/users/page.tsx", "utf8"))));
const usersTable = stripComments(stripComments(stripComments(readFileSync("src/features/admin/components/users-table.tsx", "utf8"))));
const usersAction = stripComments(stripComments(stripComments(readFileSync("src/features/admin/actions/users.ts", "utf8"))));
assert.match(usersPage, /hasAdminPermission\(currentAdmin\.role, "audit\.read"\)/);
assert.match(usersPage, /resolveAdminRole\(user\.role, roleByUser\.get\(user\.id\)\)/, "the users table must not display a delegated assignment for a profile that is not admin");
assert.match(usersPage, /async function getTotalUsers\(\): Promise<number \| null>/, "the users page must tolerate a failed count query without failing the whole page");
assert.match(usersPage, /totalUsers \?\? "غير متاح"/, "a failed total-user count must be shown as unavailable rather than crashing or implying zero");

assert.match(usersPage, /user_id=in\.\(/, "delegated role lookups must be scoped to the displayed user IDs");
assert.match(usersPage, /userIds\.map\(\(id\) => encodeURIComponent\(id\)\)\.join\(","\)/, "role assignment filters must encode each displayed UUID");

assert.match(usersPage, /canReadAudit \? getRecentAdminActions\(\)/, "audit rows must not be fetched for users without audit.read");
assert.match(usersPage, /canManageRoles=\{canManageRoles\}/);
assert.match(usersPage, /canAssignFullAdminAccounts=\{canAssignFullAdminAccounts\}/);
assert.match(usersTable, /!canManageRoles/);
assert.match(usersTable, /!canAssignFullAdminAccounts && \(effectiveRole === "admin" \|\| effectiveRole === "super_admin"\)/);
assert.match(usersTable, /value !== "admin" && value !== "super_admin"/);
assert.match(usersAction, /admin\.role !== "super_admin" && \(roleValue === "admin" \|\| roleValue === "super_admin"\)/);
assert.match(usersAction, /userId === admin\.id && roleValue !== admin\.role/, "the server action must block self-demotion even from super_admin to admin");
const roleIntegrationSql = stripComments(readFileSync("scripts/tests/admin-role-update.integration.sql", "utf8"));
assert.ok(
  !roleIntegrationSql.split(/\r?\n/).some((line: string) => line === "DO $" || line === "$;"),
  "anonymous PL/pgSQL blocks must use paired dollar-quote delimiters",
);
const roleIntegrationRunner = stripComments(stripComments(stripComments(readFileSync("scripts/tests/admin-role-update.integration.sh", "utf8"))));
assert.ok(
  roleIntegrationRunner.includes("20261111020000_admin_role_update_blocks_self_demotion.sql"),
  "the SQL integration test must apply the self-demotion migration before exercising the RPC",
);
const selfRoleMigration = stripSqlComments(readFileSync("supabase/migrations/20261111020000_admin_role_update_blocks_self_demotion.sql", "utf8"));
assert.match(selfRoleMigration, /p_user_id = p_actor_user_id AND p_role <> v_previous_role/);
assert.match(selfRoleMigration, /self-role changes are not allowed/);



const adminPredicateGrantMigration = stripSqlComments(readFileSync("supabase/migrations/20261111000000_revoke_anon_public_admin_predicate.sql", "utf8"));
assert.match(
  adminPredicateGrantMigration,
  /REVOKE EXECUTE ON FUNCTION public\.is_admin_user\(\) FROM\s+PUBLIC,\s*anon;/i,
  "anonymous clients must not retain EXECUTE on the public admin compatibility wrapper",
);

const adminService = stripComments(stripComments(stripComments(readFileSync("src/features/admin/services/admin.ts", "utf8"))));
const profileService = stripComments(stripComments(stripComments(readFileSync("src/features/profile/services/profile.ts", "utf8"))));
assert.match(adminService, /error: assignmentError/, "the assignment query error must be captured");
// The guard branches on the error before it resolves anything: a failed read is an
// unresolved state, and the resolver is only asked once the read has succeeded.
assert.match(
  adminService,
  /if \(assignmentError\) \{[\s\S]{0,200}status: 'unavailable', reason: 'assignment_lookup_failed'/,
  "a failed assignment read must return the unavailable state instead of a role",
);
assert.match(
  adminService,
  /resolveAdminRoleState\(\s*profile\.role,\s*assignment\?\.role,\s*false,?\s*\)/,
  "the resolver must be asked only after the lookup succeeded",
);
// Two correct spellings, one accepted: the inline `Boolean(assignmentRes.error)` and a named
// `roleUnresolved` extracted for readability. Pinning one of them turns a readability edit into a
// red gate, which is the same mistake as measuring the distance between two strings. What the rule
// requires is that the third argument carries the lookup failure, so the variable form has to be
// shown to come from the error rather than merely be named for it.
const profileResolverCall =
  /resolveAdminRole\(\s*profileRes\.data\?\.\[0\]\?\.role,\s*assignmentRes\.data\?\.role,\s*(Boolean\(assignmentRes\.error\)|roleUnresolved)\s*,?\s*\)/.exec(
    profileService,
  );
assert.ok(profileResolverCall, "profile UI data must use the same fail-closed role resolver");
if (profileResolverCall[1] === "roleUnresolved") {
  assert.match(
    profileService,
    /const roleUnresolved = Boolean\(assignmentRes\.error\);/,
    "a named roleUnresolved must be derived from the assignment lookup error, not merely named for it",
  );
}
assert.match(
  profileService,
  /assignedRole\s*=\s*effectiveRole !== "admin" && effectiveRole !== "user"/,
  "profile UI must not expose an admin shortcut when role resolution fails",
);

console.log("Admin role resolution fail-closed tests passed.");


const knowledgeActions = stripComments(stripComments(stripComments(readFileSync("src/app/(ar)/admin/knowledge/actions.ts", "utf8"))));
for (const name of ["saveCompanionAction", "saveScholarAction", "saveHadithAction"]) {
  const start = knowledgeActions.indexOf(`export async function ${name}`);
  const next = knowledgeActions.indexOf("export async function ", start + 1);
  const body = knowledgeActions.slice(start, next < 0 ? knowledgeActions.length : next);
  assert.ok(body.includes('await requireAdminPermission("knowledge.manage");'), `${name} must require knowledge.manage`);
  assert.ok(body.includes('await requireAdminStepUp("content.publish", "/admin/knowledge");'), `${name} must require step-up MFA before publishing`);
}
