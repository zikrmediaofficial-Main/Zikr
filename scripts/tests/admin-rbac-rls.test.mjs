#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments as stripJsComments, stripSqlComments } from "../lib/source-code.mjs";
import { resolve } from "node:path";

// A permission a route derives from a profile it has ALREADY resolved is the same
// guard as a fresh requireAdminApi call and costs four sequential round trips
// less. The assertions below ask which permissions a route enforces, so both
// spellings are read as one, exactly as verify-admin-api-guards.mjs reads them.
const normalizeDerivedGuards = (source) =>
  source.replace(/profilePermission\s*\(\s*[\w.]+\.profile\s*,\s*(['"])([^'"]+)\1\s*\)/g, (_match, _quote, permission) => `requireAdminApi("${permission}")`);
// Named stripComments on purpose: this file's reads are stripped, and the ratchet
// in source-text-guards-strip-comments.test.mjs decides that by looking for the
// stripper immediately before each readFileSync. A wrapper with another name
// would make every assertion below look like it reads raw source.
const stripComments = (source) => normalizeDerivedGuards(stripJsComments(source));

const migrationPath = resolve(
  process.cwd(),
  "supabase/migrations/20261030050000_admin_rbac_permission_scope.sql",
);
const migration = stripSqlComments(readFileSync(migrationPath, "utf8"));
const permissionService = stripComments(readFileSync(resolve(process.cwd(), "src/lib/access/admin-permissions.ts"), "utf8"));
const publicRpcMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261030100000_admin_public_rpc_invoker.sql"),
  "utf8",
);
const userActions = stripComments(readFileSync(resolve(process.cwd(), "src/features/admin/actions/users.ts"), "utf8"));
const atomicRoleMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261101170000_admin_atomic_role_update.sql"),
  "utf8",
);
const selfRoleMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261111020000_admin_role_update_blocks_self_demotion.sql"),
  "utf8",
);
const roleAssignmentWritesMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261111050000_admin_role_assignments_service_role_only.sql"),
  "utf8",
);
const revokePublicAdminPredicateMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261111000000_revoke_anon_public_admin_predicate.sql"),
  "utf8",
);
const defaultFunctionExecuteMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261114020000_revoke_client_default_function_execute.sql"),
  "utf8",
);
const supabaseApiConfig = readFileSync(resolve(process.cwd(), "supabase/config.toml"), "utf8");
const defaultFunctionExecuteSetup = readFileSync(
  resolve(process.cwd(), "scripts/tests/client-table-privilege-hardening.integration-setup.sql"),
  "utf8",
);
const defaultFunctionExecuteIntegration = readFileSync(
  resolve(process.cwd(), "scripts/tests/client-table-privilege-hardening.integration.sql"),
  "utf8",
);
const publicAdminPolicyMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20260929062722_security_seo_hardening_20260929.sql"),
  "utf8",
);
const contentHubPolicyMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20260901123902_final_rls_security_cleanup.sql"),
  "utf8",
);
const publicReadPolicyMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261008082203_20261008120000_consolidate_duplicate_public_read_policies.sql"),
  "utf8",
);
const contentService = stripComments(readFileSync(resolve(process.cwd(), "src/features/admin/services/content.ts"), "utf8"));
const siteAudioMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261101190000_admin_atomic_site_audio_primary.sql"),
  "utf8",
);
const siteAudioRoute = stripComments(readFileSync(resolve(process.cwd(), "src/app/api/admin/site-audio/route.ts"), "utf8"));
const rlsEventTriggerMigration = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261106205519_revoke_public_execution_on_rls_auto_enable.sql"),
  "utf8",
);
const editorialActions = stripComments(readFileSync(resolve(process.cwd(), "src/app/(ar)/admin/editorial-actions.ts"), "utf8"));
const queuesPage = stripComments(readFileSync(resolve(process.cwd(), "src/app/(ar)/admin/queues/page.tsx"), "utf8"));
const socialRoute = stripComments(readFileSync(resolve(process.cwd(), "src/app/api/admin/social/route.ts"), "utf8"));
const socialAdminPage = stripComments(readFileSync(resolve(process.cwd(), "src/app/(ar)/admin/social/page.tsx"), "utf8"));
const socialAdminClient = stripComments(readFileSync(resolve(process.cwd(), "src/app/(ar)/admin/social/social-client.tsx"), "utf8"));
const writtenSocialRoute = stripComments(readFileSync(resolve(process.cwd(), "src/app/api/admin/social/written/route.ts"), "utf8"));
const writtenStudioPage = stripComments(readFileSync(resolve(process.cwd(), "src/app/(ar)/admin/social/written-studio/page.tsx"), "utf8"));
const writtenStudioClient = stripComments(readFileSync(resolve(process.cwd(), "src/app/(ar)/admin/social/written-studio/written-studio-client.tsx"), "utf8"));
const videoRoute = stripComments(readFileSync(resolve(process.cwd(), "src/app/api/admin/videos/[id]/route.ts"), "utf8"));
const videoRequestsRoute = stripComments(readFileSync("src/app/api/admin/videos/route.ts", "utf8"));
const videoGenerationRoute = stripComments(readFileSync(resolve(process.cwd(), "src/app/api/admin/video-generation/route.ts"), "utf8"));
const videoAutomation = stripComments(readFileSync(resolve(process.cwd(), "src/features/videos/services/video-automation.ts"), "utf8"));
const systemActions = stripComments(readFileSync(resolve(process.cwd(), "src/app/(ar)/admin/system-actions.ts"), "utf8"));
const adminSettingsRegistry = stripComments(readFileSync(resolve(process.cwd(), "src/features/admin/config/settings-registry.ts"), "utf8"));
// The custom-space form moved into the studio's visuals panel when the five
// video doors became panels; the system.manage gate had to move with it.
const videoVisualsPanel = stripComments(readFileSync(resolve(process.cwd(), "src/features/admin/video-studio/panels/visuals-panel.tsx"), "utf8"));

function requireMatch(pattern, description) {
  assert.match(migration, pattern, `Missing admin RLS invariant: ${description}`);
}

requireMatch(
  /CREATE OR REPLACE FUNCTION private\.current_admin_role\(\)[\s\S]*?WHEN p\.role::text IS DISTINCT FROM 'admin' THEN 'user'[\s\S]*?WHEN assignment\.role IS NOT NULL THEN assignment\.role[\s\S]*?ELSE 'admin'/i,
  "assigned roles must be resolved separately from the legacy admin profile flag",
);
requireMatch(
  /CREATE OR REPLACE FUNCTION private\.has_admin_role\(required_roles text\[\]\)[\s\S]*?= ANY\(COALESCE\(required_roles, ARRAY\[\]::text\[\]\)\)/i,
  "role checks must use an explicit allow-list",
);
requireMatch(
  /CREATE OR REPLACE FUNCTION private\.is_admin_user\(\)[\s\S]*?private\.has_admin_role\(ARRAY\['admin', 'super_admin'\]::text\[\]\)/i,
  "global RLS administration must exclude delegated roles",
);
requireMatch(
  /CREATE OR REPLACE FUNCTION public\.is_admin_user\(\)[\s\S]*?SELECT private\.is_admin_user\(\)/i,
  "the public compatibility predicate must not retain the old broad check",
);

const policyBlock = migration.slice(migration.indexOf("DROP POLICY IF EXISTS admin_role_assignments_select"));
assert.doesNotMatch(
  policyBlock,
  /FROM public\.profiles[\s\S]*?role::?text?\s*=\s*'admin'/i,
  "RLS policies must not infer full administrator access from profiles.role alone",
);

assert.match(
  roleAssignmentWritesMigration,
  /REVOKE ALL PRIVILEGES ON TABLE public\.admin_role_assignments[\s\S]*?FROM PUBLIC, anon, authenticated/i,
  "browser roles must not mutate role assignments outside the audited service RPC",
);
assert.match(
  roleAssignmentWritesMigration,
  /GRANT SELECT ON TABLE public\.admin_role_assignments TO authenticated/i,
  "authenticated sessions must retain the role read needed for delegated-admin resolution",
);
assert.match(
  roleAssignmentWritesMigration,
  /GRANT SELECT, INSERT, UPDATE, DELETE[\s\S]*?TO service_role/i,
  "the service role must retain the atomic role RPC's table access",
);
for (const policy of ["write", "insert", "update", "delete"]) {
  assert.match(
    roleAssignmentWritesMigration,
    new RegExp("DROP POLICY IF EXISTS admin_role_assignments_" + policy + " ON public\\.admin_role_assignments", "i"),
    "direct role-assignment " + policy + " policy must be removed",
  );
}
assert.doesNotMatch(
  roleAssignmentWritesMigration,
  /CREATE POLICY admin_role_assignments_(?:write|insert|update|delete)/i,
  "no browser-facing role-assignment write policy may remain",
);
assert.match(
  userActions,
  /admin\.role !== "super_admin" && \(roleValue === "admin" \|\| roleValue === "super_admin"\)/,
  "only a super administrator may assign either full-admin role",
);
assert.match(
  userActions,
  /userId === admin\.id && roleValue !== admin\.role/,
  "the server action must reject every self-role change",
);
assert.match(
  selfRoleMigration,
  /IF p_user_id = p_actor_user_id AND p_role <> v_previous_role THEN[\s\S]*?self-role changes are not allowed through this action/i,
  "the database transaction must reject self-promotion and self-demotion",
);
assert.match(
  selfRoleMigration,
  /PERFORM profile\.id[\s\S]*?WHERE profile\.id IN \(p_actor_user_id, p_user_id\)[\s\S]*?ORDER BY profile\.id[\s\S]*?FOR UPDATE/i,
  "actor and target profiles must be locked in a deterministic order before role authorization",
);
assert.match(
  selfRoleMigration,
  /PERFORM assignment\.user_id[\s\S]*?WHERE assignment\.user_id IN \(p_actor_user_id, p_user_id\)[\s\S]*?ORDER BY assignment\.user_id[\s\S]*?FOR UPDATE/i,
  "actor and target role assignments must be locked in a deterministic order before role authorization",
);
const roleAssignmentUpsert = selfRoleMigration.match(/ON CONFLICT \(user_id\) DO UPDATE([\s\S]*?);/i)?.[1] ?? "";
assert.match(
  roleAssignmentUpsert,
  /SET role = EXCLUDED\.role[\s\S]*?updated_at = EXCLUDED\.updated_at/i,
  "role reassignment must update the role and timestamp",
);
assert.doesNotMatch(
  roleAssignmentUpsert,
  /created_by\s*=\s*EXCLUDED\.created_by/i,
  "created_by must remain the original assignment creator when a delegated role is changed",
);


assert.match(
  selfRoleMigration,
  /IF v_actor_role <> 'super_admin' AND \([\s\S]*?v_previous_role IN \('admin', 'super_admin'\)[\s\S]*?p_role IN \('admin', 'super_admin'\)/i,
  "only super administrators may manage full-admin accounts",
);
assert.match(
  selfRoleMigration,
  /REVOKE ALL ON FUNCTION public\.admin_update_user_role\(uuid, text, uuid\)[\s\S]*?FROM PUBLIC, anon, authenticated[\s\S]*?GRANT EXECUTE ON FUNCTION public\.admin_update_user_role\(uuid, text, uuid\)[\s\S]*?TO service_role/i,
  "the self-role protection RPC must remain service-role only",
);
assert.match(
  atomicRoleMigration,
  /v_actor_role <> 'super_admin'[\s\S]*?v_previous_role IN \('admin', 'super_admin'\)/,
  "the atomic database function must prevent delegated administrators from managing full-admin accounts",
);
requireMatch(
  /CREATE POLICY admin_audit_events_admin_select[\s\S]*?'analyst'/i,
  "audit visibility must match the audit.read role set",
);
requireMatch(
  /CREATE POLICY admin_queue_alert_deliveries_admin_read[\s\S]*?'support'/i,
  "alert delivery visibility must match notifications.manage",
);
requireMatch(
  /CREATE POLICY social_publish_queue_admin_write[\s\S]*?'social_manager'/i,
  "social queue writes must be restricted to social managers and full admins",
);
requireMatch(
  /SET search_path = ''/i,
  "security-definer functions must use an empty search path",
);

assert.match(
  publicRpcMigration,
  /CREATE OR REPLACE FUNCTION public\.is_admin_user\(\)[\s\S]*?SECURITY INVOKER[\s\S]*?SELECT private\.is_admin_user\(\)/i,
  "the exposed compatibility wrapper must execute as invoker, not definer",
);
assert.doesNotMatch(
  publicRpcMigration,
  /CREATE OR REPLACE FUNCTION public\.is_admin_user\(\)[\s\S]*?SECURITY DEFINER/i,
  "the public RPC must not become a security-definer entry point",
);
assert.match(
  publicRpcMigration,
  /GRANT EXECUTE ON FUNCTION public\.is_admin_user\(\) TO anon, authenticated, service_role/i,
  "the wrapper must remain callable where public-read RLS policies reference it",
);

assert.match(
  revokePublicAdminPredicateMigration,
  /REVOKE EXECUTE ON FUNCTION public\.is_admin_user\(\) FROM PUBLIC, anon/i,
  "anonymous execute must be revoked from PUBLIC as well as anon so inherited grants cannot survive",
);
assert.doesNotMatch(
  revokePublicAdminPredicateMigration,
  /REVOKE EXECUTE ON FUNCTION public\.is_admin_user\(\) FROM PUBLIC, anon, authenticated/i,
  "the authenticated compatibility grant must remain intact",
);

assert.ok(
  supabaseApiConfig.includes('schemas = ["public", "storage", "graphql_public"]'),
  "the API schema inventory must stay aligned with the default-function hardening scope",
);
assert.ok(
  defaultFunctionExecuteMigration.includes("ARRAY['public', 'storage', 'graphql_public', 'graphql']"),
  "the migration must cover every exposed and GraphQL API schema for postgres/supabase_admin owners",
);
assert.match(
  defaultFunctionExecuteMigration,
  /ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA %I REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated/i,
  "postgres schema-specific defaults must revoke browser EXECUTE",
);
assert.match(
  defaultFunctionExecuteMigration,
  /ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA %I REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated/i,
  "supabase_admin schema-specific defaults must revoke browser EXECUTE",
);
assert.match(
  defaultFunctionExecuteMigration,
  /ALTER DEFAULT PRIVILEGES FOR ROLE supabase_storage_admin REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated/i,
  "global PUBLIC EXECUTE must be revoked for the actual Storage function owner",
);
assert.match(
  defaultFunctionExecuteMigration,
  /ALTER DEFAULT PRIVILEGES FOR ROLE supabase_storage_admin IN SCHEMA storage REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated/i,
  "future Storage functions owned by supabase_storage_admin must not inherit browser EXECUTE",
);
assert.match(
  defaultFunctionExecuteMigration,
  /ALTER DEFAULT PRIVILEGES FOR ROLE supabase_storage_admin IN SCHEMA storage GRANT EXECUTE ON FUNCTIONS TO service_role/i,
  "service_role must retain explicit execution on future Storage functions",
);
assert.match(
  defaultFunctionExecuteMigration,
  /GRANT EXECUTE ON FUNCTIONS TO service_role/i,
  "server-side execution must be explicitly preserved after removing PUBLIC defaults",
);
assert.match(defaultFunctionExecuteSetup, /CREATE ROLE supabase_storage_admin NOLOGIN/i);
assert.match(defaultFunctionExecuteSetup, /SET ROLE supabase_storage_admin[\s\S]*?storage\.client_default_execute_supabase_storage_admin_before/i);
assert.match(
  defaultFunctionExecuteIntegration,
  /storage\.client_default_execute_supabase_storage_admin_after\(\)/,
  "the integration contract must create and verify a function under the live Storage function owner",
);

assert.doesNotMatch(
  publicAdminPolicyMigration,
  /CREATE POLICY[\s\S]*?TO (?:anon|public)[\s\S]*?public\.is_admin_user\(\)/i,
  "anonymous public-read policies must not depend on the revoked public compatibility wrapper",
);
const publicWrapperPolicyBlocks = publicAdminPolicyMigration.split(/CREATE POLICY/i).slice(1);
assert.ok(
  publicWrapperPolicyBlocks.filter(block => block.includes("public.is_admin_user()")).every(block => /\bTO authenticated\b/i.test(block)),
  "every legacy policy that calls public.is_admin_user must target authenticated sessions only",
);
const contentHubAdminPolicies = contentHubPolicyMigration.split(/CREATE POLICY/i).slice(1).filter(block => /_admin_all\b/i.test(block));
assert.ok(contentHubAdminPolicies.length > 0 && contentHubAdminPolicies.every(block => /\bTO authenticated\b/i.test(block)),
  "content-hub admin policies that resolve the compatibility predicate must remain authenticated-only",
);
assert.match(
  publicReadPolicyMigration,
  /TO public[\s\S]*?private\.is_admin_user\(\)/i,
  "public hadith/story/scholar reads must keep using the private predicate after anonymous wrapper access is revoked",
);
assert.doesNotMatch(
  publicReadPolicyMigration,
  /TO public[\s\S]*?public\.is_admin_user\(\)/i,
  "public read policies must not call the revoked compatibility wrapper",
);

assert.match(
  atomicRoleMigration,
  /CREATE OR REPLACE FUNCTION public\.admin_update_user_role\([\s\S]*?SECURITY INVOKER[\s\S]*?SET search_path = ''/i,
  "role updates must use a fixed-search-path invoker RPC",
);
assert.match(
  atomicRoleMigration,
  /INSERT INTO public\.admin_audit_events[\s\S]*?'users\.role\.update'[\s\S]*?GRANT EXECUTE ON FUNCTION public\.admin_update_user_role\(uuid, text, uuid\)[\s\S]*?TO service_role/i,
  "role changes and audit entries must commit inside one service-role-only database transaction",
);
assert.match(
  atomicRoleMigration,
  /REVOKE ALL ON FUNCTION public\.admin_update_user_role\(uuid, text, uuid\)[\s\S]*?FROM PUBLIC, anon, authenticated/i,
  "the atomic role RPC must not be callable from browser roles",
);
assert.match(
  userActions,
  /supabaseServerAdminRequest\([\s\S]*?["']\/rest\/v1\/rpc\/admin_update_user_role["'][\s\S]*?p_actor_user_id: admin\.id/,
  "the role server action must call the atomic RPC using the authenticated server actor",
);
assert.doesNotMatch(
  userActions,
  /supabaseServerAdminRequest\([\s\S]*?["']\/rest\/v1\/(?:admin_role_assignments|profiles\?id=eq\.)/,
  "the role server action must not split one role change across independent REST mutations",
);
assert.match(
  contentService,
  /const encodedId = encodeURIComponent\(id\);[\s\S]*?id=eq\.\$\{encodedId\}&updated_at=eq\.\$\{encodeURIComponent\(String\(target\.updated_at\)\)\}[\s\S]*?Prefer: "return=representation"[\s\S]*?if \(!updated\?\.length\)/,
  "content publish toggles must compare-and-set and verify the affected row",
);
assert.match(
  contentService,
  /\/rest\/v1\/\$\{table\}\?id=eq\.\$\{encodeURIComponent\(id\)\}&updated_at=eq\.\$\{encodeURIComponent\(String\(current\[0\]\.updated_at\)\)\}[\s\S]*?method: "DELETE"[\s\S]*?if \(!deleted\.length\)/,
  "content deletion must compare-and-set against the row version",
);
assert.match(
  editorialActions,
  /updateEditorialContentAtVersion[\s\S]*?return rows\.length > 0/,
  "editorial mutations must update using a version predicate and check affected rows",
);
assert.match(
  queuesPage,
  /hasAdminPermission\(admin\.role, "video\.manage"\)[\s\S]*?hasAdminPermission\(admin\.role, "social\.manage"\)/,
  "the operations page must not read module queues beyond the viewer's role permissions",
);
// The analytics hub gates each tab on the viewer's own permission. Ratified by the owner on
// 2026-12-12: the old pair (video.manage AND social.manage) was wrong twice, because it hid
// analytics from people who could read analytics and it made every tab as wide as two
// unrelated powers. Per-tab gating is narrower on each tab even though more roles reach the
// hub, so these assertions pin the tab-to-permission mapping one tab at a time: changing a
// single tab's requirement must fail here.
const analyticsHub = stripComments(readFileSync(resolve(process.cwd(), "src/app/(ar)/admin/analytics/page.tsx"), "utf8"));
assert.match(
  analyticsHub,
  /requireAnyAdminPermission\(TABS\.map\(\(tab\) => tab\.permission\)\)/,
  "the analytics hub must guard the union of its tabs' permissions",
);
assert.match(
  analyticsHub,
  /const visibleTabs = TABS\.filter\(\(tab\) => hasAdminPermission\(admin\.role, tab\.permission\)\)/,
  "each analytics tab must be visible only to a viewer who holds that tab's own permission",
);
for (const [key, permission] of [
  ["platform", "analytics.read"],
  ["kids", "kids.manage"],
  ["growth", "system.manage"],
]) {
  assert.match(
    analyticsHub,
    new RegExp(`key: "${key}"[^}]*permission: "${permission}"`),
    `the ${key} tab must require ${permission} and nothing else`,
  );
}
assert.doesNotMatch(
  analyticsHub,
  /permission: "video\.manage"/,
  "the analytics hub must not require video.manage: that hid analytics from readers who could read analytics",
);
assert.doesNotMatch(
  analyticsHub,
  /permission: "social\.manage"/,
  "the analytics hub must not require social.manage: a social manager has no business in platform analytics",
);
assert.doesNotMatch(
  analyticsHub,
  /key: "platform"[^}]*permission: "kids\.manage"/,
  "the platform tab must not be reachable on kids.manage",
);
// The negative, structurally: the active tab is chosen from visibleTabs and each section
// renders only when it is active, so a role holding only kids.manage gets the kids section
// and cannot reach the platform numbers.
assert.match(
  analyticsHub,
  /const active = visibleTabs\.find\(\(tab\) => tab\.key === params\.tab\) \?\? visibleTabs\[0\]/,
  "the active analytics tab must come from the viewer's visible tabs",
);
assert.match(
  analyticsHub,
  /\{active\.key === "platform" \? <PlatformAnalyticsSection/,
  "the platform numbers must render only when the platform tab is the active one",
);

assert.match(
  socialRoute,
  /requireAdminApi\("social\.manage"\)[\s\S]*?requireAdminStepUpApi\("social\.publish"/,
  "social execution must require separate management and publishing permissions",
);
assert.match(
  socialRoute,
  /dispatchGitHubWorkflow\("publish-social\.yml"/,
  "social API must dispatch the controlled GitHub publisher",
);
assert.match(
  writtenSocialRoute,
  /export async function GET\(\)[\s\S]*?requireAdminApi\("kids\.manage"\)[\s\S]*?isWrittenPostVisibleToSocialManager/,
  "written queue reads must filter Kids and unknown legacy rows unless the same administrator has kids.manage",
);
assert.match(
  writtenSocialRoute,
  /kidsAuth\.profile\.id !== auth\.profile\.id/,
  "written queue Kids visibility must bind permission checks to the same administrator session",
);
assert.match(
  writtenSocialRoute,
  /kids_content\?id=in\.\([\s\S]*?kidsSourceIds/,
  "written queue reads must resolve source IDs against kids_content before returning general-only rows",
);
assert.match(
  writtenSocialRoute,
  /select=id,content_id,content_type,automation_key/,
  "written queue visibility classification must select the content_type consumed by the fail-closed helper",
);
assert.match(
  writtenSocialRoute,
  /const items = visibleRows\.slice\(0, 100\)\.map/,
  "internal content IDs and automation keys must not be added to the written-studio response contract",
);

assert.match(
  writtenSocialRoute,
  /requireAdminApi\("social\.manage"\)[\s\S]*?requireAdminStepUpApi\("social\.publish"/,
  "written-content generation must require separate management permission and publishing permission with MFA step-up",
);
assert.match(
  writtenSocialRoute,
  /dispatchGitHubWorkflow\("generate-written-content\.yml"/,
  "written-content generation must dispatch only the controlled GitHub workflow",
);
assert.doesNotMatch(
  socialRoute,
  /SOCIAL_PUBLISHING_RETIRED|status: 410/,
  "social API must not remain in its retired state",
);
assert.match(
  videoRoute,
  /recordAdminAuditEvent\([\s\S]*?video_generation\.update/,
  "video request updates must append audit events",
);
const videoDetailReadRoute = videoRoute;
const videoGenerationReadRoute = videoGenerationRoute;
const videoTemplateReadRoute = stripComments(readFileSync(resolve(process.cwd(), "src/app/api/admin/video/templates/route.ts"), "utf8"));
const videoSourceReadRoute = stripComments(readFileSync(resolve(process.cwd(), "src/app/api/admin/video-generation/sources/route.ts"), "utf8"));
for (const [name, source, filter] of [
  ["video list", videoRequestsRoute, "canViewVideoRequestRow(request, canManageKids)"],
  ["video detail", videoDetailReadRoute, "canViewVideoRequestRow(item, canManageKids)"],
  ["video generation list", videoGenerationReadRoute, "canViewVideoRequestRow(row, canManageKids)"],
  ["video templates", videoTemplateReadRoute, "canViewVideoTemplateAudience(template.audience, canManageKids)"],
  ["video sources", videoSourceReadRoute, "!isKidsVideoSource(source)"],
]) {
  // A read endpoint resolves the Kids READ permission now that seeing and changing are
  // separate; every role that holds kids.manage already holds kids.read.
  assert.match(source, /requireAdminApi\(['"]kids\.(?:read|manage)['"]\)/, name + " must resolve the separate Kids permission");
  assert.ok(source.includes(filter), name + " must filter Kids-only data before returning it");
}
const safeVideoDelete = videoRoute.match(/export async function DELETE\([\s\S]*$/)?.[0] ?? "";
assert.match(safeVideoDelete, /requireAdminStepUpApi\(['"]video\.delete['"]/);
assert.match(safeVideoDelete, /body\.confirmed !== true/);
assert.match(safeVideoDelete, /body\.expectedUpdatedAt/);
assert.match(safeVideoDelete, /requireAdminApi\(['"]kids\.manage['"]\)/);
assert.match(safeVideoDelete, /admin_delete_unreferenced_video_generation_request/);
assert.match(safeVideoDelete, /runPostCommitAudit[\s\S]*recordAdminAuditEvent/);
assert.match(safeVideoDelete, /VIDEO_REQUEST_DELETE_\(\?:CONFLICT\|NOT_TERMINAL\|HAS_MEDIA\|REFERENCED_BY_/);
const safeVideoDeleteMigration = readFileSync(resolve(process.cwd(), "supabase/migrations/20261120170000_preserve_video_request_media_references.sql"), "utf8");
for (const token of ["FOR UPDATE", "request_row.status NOT IN ('failed', 'cancelled')", "request_row.video_url", "request_row.thumbnail_url", "request_row.content ->> 'audioUrl'", "request_row.content ->> 'audioMediaAssetId'", "request_row.content ->> 'audioSource' = 'human_recording'", "request_row.provider_job_id", "video.metadata ->> 'videoGenerationRequestId'", "queue_item.content_id = p_request_id::text", "GRANT EXECUTE ON FUNCTION public.admin_delete_unreferenced_video_generation_request", "TO service_role;"]) {
  assert.ok(safeVideoDeleteMigration.includes(token), `safe video-request deletion contract is missing ${token}`);
}
const legacyVideoPatch = videoRoute.match(/export async function PATCH\([\s\S]*?(?=export async function DELETE|$)/)?.[0] ?? "";
assert.match(
  legacyVideoPatch,
  /body\.status !== 'pending'[\s\S]*?current\.status !== 'failed'[\s\S]*?requireAdminApi\(['"]kids\.manage['"]\)[\s\S]*?updateVideoRequestStatus\(id, 'pending', undefined, 'failed', current\.updated_at\)/,
  "the legacy request reset must be limited to failed rows and use the compare-and-set retry service",
);
assert.match(
  videoGenerationRoute,
  /DIRECT_VIDEO_STATUS_MUTATION_RETIRED/,
  "the generic admin endpoint must not let callers overwrite worker-owned video queue states",
);
assert.doesNotMatch(
  videoGenerationRoute,
  /ALLOWED_STATUSES|const patch: Record<string, unknown> = \{ status, updated_at:/,
  "unrestricted status mutation must not remain reachable through the legacy route",
);
assert.match(videoAutomation, /select=content,status,updated_at/);
assert.match(videoAutomation, /expectedRowUpdatedAt = existingRow\.updated_at/);
assert.match(videoAutomation, /expectedUpdatedAt && existingRow\.updated_at !== expectedUpdatedAt/);
assert.match(videoAutomation, /&updated_at=eq\.\$\{encodeURIComponent\(expectedRowUpdatedAt\)\}/,
  "failed-request retry must compare the same row version that supplied its preserved content metadata");


assert.match(
  siteAudioMigration,
  /CREATE OR REPLACE FUNCTION public\.admin_set_primary_site_audio_asset\([\s\S]*?SECURITY INVOKER[\s\S]*?SET search_path = ''/i,
  "primary audio changes must use a fixed-search-path invoker RPC",
);
assert.match(
  siteAudioMigration,
  /UPDATE public\.site_audio_assets[\s\S]*?SET is_primary = false[\s\S]*?UPDATE public\.site_audio_assets[\s\S]*?SET is_primary = true[\s\S]*?INSERT INTO public\.admin_audit_events[\s\S]*?'site_audio\.primary\.set'/i,
  "primary audio change and its audit event must run in one database transaction",
);
assert.match(
  siteAudioMigration,
  /REVOKE ALL ON FUNCTION public\.admin_set_primary_site_audio_asset\(uuid, text, uuid\)[\s\S]*?FROM PUBLIC, anon, authenticated[\s\S]*?GRANT EXECUTE ON FUNCTION public\.admin_set_primary_site_audio_asset\(uuid, text, uuid\)[\s\S]*?TO service_role/i,
  "primary audio RPC must be executable by service_role only",
);
assert.match(
  siteAudioRoute,
  /rpc\/admin_set_primary_site_audio_asset[\s\S]*?p_actor_user_id: guard\.profile\.id/,
  "primary audio API must call the atomic RPC with the authenticated actor",
);
assert.doesNotMatch(
  siteAudioRoute,
  /update\(\{ is_primary: false \}\)/,
  "the API route must not clear primary audio in a separate non-atomic request",
);

const socialManagerPermissions = permissionService.match(/social_manager:\s*\[([\s\S]*?)\],/);
const videoManagerPermissions = permissionService.match(/video_manager:\s*\[([\s\S]*?)\],/);
assert.ok(socialManagerPermissions?.[1].includes("'social.manage'"));
assert.ok(socialManagerPermissions?.[1].includes("'social.publish'"));
assert.equal(socialManagerPermissions?.[1].includes("'video.manage'"), false);
assert.equal(socialManagerPermissions?.[1].includes("'video.delete'"), false);
assert.ok(videoManagerPermissions?.[1].includes("'video.manage'"));
assert.equal(videoManagerPermissions?.[1].includes("'social.publish'"), false);
assert.equal(videoManagerPermissions?.[1].includes("'social.manage'"), false);
assert.equal(videoManagerPermissions?.[1].includes("'system.manage'"), false);
assert.match(socialAdminPage, /hasAdminPermission\(admin\.role,\s*"video\.manage"\)/,
  "the publishing center must derive video-review visibility from the effective admin role");
assert.match(socialAdminPage, /canReviewVideos=\{canReviewVideos\}/,
  "the server-computed video permission must be passed to the publishing client");
assert.match(socialAdminClient, /canReviewVideos &&/i,
  "video review links must not be rendered for social-only managers without video.manage");
assert.match(socialAdminClient, /href="\/admin\/video\/review"/,
  "video managers must have a direct link to the video review queue");
assert.match(socialAdminClient, /href="\/admin\/video\/requests"/,
  "video managers must have a direct link to all generated-video requests");

const customSpacesAction = systemActions.match(
  /export async function saveCustomVideoSpacesAction[\s\S]*?(?=\nexport async function |$)/,
)?.[0] ?? "";
assert.match(
  customSpacesAction,
  /requireAdminStepUp\("system\.manage", "\/admin\/video\/studio\?panel=visuals"\)/,
  "custom Hugging Face Space configuration must require system-level permission and MFA step-up",
);
assert.match(customSpacesAction, /permission: "system\.manage"/);
assert.match(videoVisualsPanel, /hasAdminPermission\(admin\.role, "system\.manage"\)/);


const saveVideoAutomationAction = systemActions.match(
  /export async function saveVideoAutomationSettingAction[\s\S]*?(?=\nexport async function |$)/,
)?.[0] ?? "";
const runVideoAutomationAction = systemActions.match(
  /export async function requestVideoAutomationRunAction[\s\S]*?(?=\nexport async function |$)/,
)?.[0] ?? "";
// The step-up gate is still here; what went away is the forced override that ignored the
// configured policy (owner's instruction, 2026-12-11).
const videoSettingsStepUpPosition = saveVideoAutomationAction.indexOf(
  'requireAdminStepUp(definition.permission, "/admin/automation")',
);
const videoSettingsLockReadPosition = saveVideoAutomationAction.indexOf("supabaseServerAdminRequest<");
const videoSettingsMutationPosition = saveVideoAutomationAction.indexOf("saveAdminSettingVersion(");
assert.ok(
  videoSettingsStepUpPosition >= 0 &&
    videoSettingsLockReadPosition > videoSettingsStepUpPosition &&
    videoSettingsMutationPosition > videoSettingsLockReadPosition,
  "video automation settings must complete the configured step-up before the purge-lock read and atomic versioned write",
);
assert.doesNotMatch(
  saveVideoAutomationAction,
  /requireAdminPermission\("system\.manage"\)/,
  "video automation settings must not bypass the destructive-action MFA policy",
);
for (const key of [
  "video_automation_enabled",
  "video_automation_ai_enabled",
  "video_automation_auto_publish",
  "video_automation_batch_size",
  "video_automation_daily_target",
  "video_automation_ai_attempts_per_run",
  "video_automation_video_seconds",
]) {
  const start = adminSettingsRegistry.indexOf(`key: "${key}"`);
  const end = adminSettingsRegistry.indexOf("revalidatePaths:", start);
  assert.ok(start >= 0 && end > start, key + " must exist in the settings registry");
  assert.ok(
    adminSettingsRegistry.slice(start, end).includes('stepUpPolicy: "always"'),
    key + " must require mandatory step-up",
  );
}
const runStepUpPosition = runVideoAutomationAction.indexOf('requireAdminStepUp("system.manage", "/admin/automation")');
const runMutationPosition = runVideoAutomationAction.indexOf("supabaseServerAdminRequest(");
assert.ok(runStepUpPosition >= 0 && runMutationPosition > runStepUpPosition, "video automation run-now must complete configured MFA step-up before any database mutation");
assert.doesNotMatch(runVideoAutomationAction, /requireAdminPermission\("system\.manage"\)/, "video automation run-now must not bypass the destructive-action MFA policy");
assert.ok(
  runVideoAutomationAction.indexOf("requireAdminStepUp(") < runVideoAutomationAction.indexOf('dispatchGitHubWorkflow("generate-ai-video.yml"'),
  "run-now must step up before dispatching generation that may auto-publish",
);

assert.ok(
  rlsEventTriggerMigration.includes("to_regprocedure('public.rls_auto_enable()')") &&
    rlsEventTriggerMigration.includes(
      "REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated",
    ),
  "RLS event-trigger function must not be callable by browser roles",
);

const videoGenerationDelete = videoGenerationRoute.match(
  /export async function DELETE\([\s\S]*?(?=export async function PATCH|$)/,
)?.[0] ?? "";
assert.match(
  videoGenerationDelete,
  /requireAdminStepUpApi\(['"]video\.delete['"]/,
  "bulk video-generation deletion must require the dedicated video.delete permission and MFA step-up",
);
assert.doesNotMatch(
  videoGenerationDelete,
  /requireAdminApi\(['"]video\.manage['"]/,
  "video-generation deletion must not be authorized by the less-privileged video.manage permission",
);

const kidsVideoApprovalBlock = videoGenerationRoute.match(
  /if \(action === ['"]approve_publish['"]\) \{[\s\S]*?(?=if \(action === ["']retry_publish["']\))/,
)?.[0] ?? "";
const kidsAudiencePosition = kidsVideoApprovalBlock.indexOf("const audience = normalizeVideoAudience(currentContent.audience)");
const kidsManualApprovalGuardPosition = kidsVideoApprovalBlock.indexOf("KIDS_AUTOMATED_QA_ONLY");
const kidsCatalogLookupPosition = kidsVideoApprovalBlock.indexOf("const catalogSlug =", kidsManualApprovalGuardPosition);
const kidsApprovalRpcPosition = kidsVideoApprovalBlock.indexOf("/rest/v1/rpc/admin_approve_video_generation_request", kidsManualApprovalGuardPosition);
assert.ok(
  kidsAudiencePosition >= 0 &&
    kidsManualApprovalGuardPosition > kidsAudiencePosition &&
    kidsCatalogLookupPosition > kidsManualApprovalGuardPosition &&
    kidsApprovalRpcPosition > kidsManualApprovalGuardPosition &&
    kidsVideoApprovalBlock.includes("status: 410"),
  "Kids video manual approval must be rejected at the API boundary before any catalog lookup or atomic approval RPC",
);
assert.ok(
  !kidsVideoApprovalBlock.includes("requireAdminApi('kids.manage')"),
  "Kids publication must not be an administrator override path; its only approval source is the automated QA worker",
);
// Role permissions are already asserted against the bounded videoManagerPermissions match above.

const clientPrivilegeHardeningMigration = stripSqlComments(readFileSync("supabase/migrations/20261112103200_revoke_client_non_dml_table_privileges.sql", "utf8"));
assert.match(
  clientPrivilegeHardeningMigration,
  /REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN\s+ON ALL TABLES IN SCHEMA public\s+FROM PUBLIC, anon, authenticated/i,
  "browser roles and PUBLIC must lose non-DML table privileges on every existing public table",
);
assert.match(
  clientPrivilegeHardeningMigration,
  /ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public\s+REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLES\s+FROM PUBLIC, anon, authenticated/i,
  "future postgres-owned public tables must not inherit browser DDL privileges",
);
assert.ok(
  clientPrivilegeHardeningMigration.includes("rolname = 'supabase_admin'") &&
    clientPrivilegeHardeningMigration.includes("pg_has_role(current_user, 'supabase_admin', 'MEMBER')") &&
    clientPrivilegeHardeningMigration.includes("ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin IN SCHEMA public REVOKE TRUNCATE, REFERENCES, TRIGGER, MAINTAIN ON TABLES FROM PUBLIC, anon, authenticated"),
  "future supabase_admin-owned public tables must lose browser DDL privileges only when the migration role may alter its defaults",
);
assert.ok(
  defaultFunctionExecuteMigration.includes("pg_has_role(current_user, 'supabase_admin', 'MEMBER')") &&
    defaultFunctionExecuteMigration.includes("pg_has_role(current_user, 'supabase_storage_admin', 'MEMBER')"),
  "default function ACL changes for managed roles must be skipped unless the migration executor is a member",
);
assert.doesNotMatch(
  clientPrivilegeHardeningMigration,
  /GRANT\s+(?:TRUNCATE|REFERENCES|TRIGGER|MAINTAIN)\b/i,
  "the privilege hardening migration must not re-grant non-DML table privileges",
);


const storageWritePolicyMigration = stripSqlComments(readFileSync("supabase/migrations/20261114030000_scope_video_storage_writes.sql", "utf8"));
assert.ok(
  storageWritePolicyMigration.includes("DROP POLICY IF EXISTS public_assets_admin_write ON storage.objects;"),
  "the legacy public-assets bucket must not retain an untracked browser write/delete path",
);
assert.ok(
  storageWritePolicyMigration.includes("DROP POLICY IF EXISTS video_assets_admin_update ON storage.objects;"),
  "browser clients must not overwrite stored video objects",
);
assert.ok(
  storageWritePolicyMigration.includes("DROP POLICY IF EXISTS video_assets_admin_delete ON storage.objects;"),
  "video deletion must remain behind the retention-safe server path",
);
assert.ok(
  storageWritePolicyMigration.includes("DROP POLICY IF EXISTS video_assets_admin_insert ON storage.objects;") &&
    !storageWritePolicyMigration.includes("CREATE POLICY video_assets_admin_insert"),
  "authenticated clients must not mint video upload capabilities directly through Storage RLS; video uploads use the audited server-signed capability",
);
const videoUploadRouteForStorage = stripComments(readFileSync("src/app/api/admin/videos/upload/route.ts", "utf8"));
const genericStoragePresignRoute = stripComments(readFileSync("src/app/api/storage/presign/route.ts", "utf8"));
assert.match(videoUploadRouteForStorage, /requireAdminStepUpApi\(['"]video\.manage['"]/);
assert.match(videoUploadRouteForStorage, /runPostCommitAudit/);
assert.match(videoUploadRouteForStorage, /purpose:\s*['"]video['"]/);
assert.match(
  genericStoragePresignRoute,
  /const PURPOSES = new Set<StorageObjectPurpose>\(\['avatar', 'media', 'audio', 'document'\]\)/,
  "the generic user presign route must not expose the service-role video upload purpose",
);
assert.ok(
  !storageWritePolicyMigration.includes("CREATE POLICY video_assets_admin_update") &&
    !storageWritePolicyMigration.includes("CREATE POLICY video_assets_admin_delete") &&
    !storageWritePolicyMigration.includes("CREATE POLICY public_assets_admin_write"),
  "browser clients must not regain direct update/delete or legacy public-assets write policies",
);
assert.ok(
  !storageWritePolicyMigration.includes("profiles.role"),
  "storage policies must not treat every delegated profile.role=admin as a full administrator",
);

assert.ok(videoRequestsRoute.includes("requireAdminApi('video.read')"), "video queue must require the area read permission, not the manage one");
assert.ok(videoRequestsRoute.includes("'Cache-Control': 'no-store'"), "private video queue responses must be no-store");


assert.ok(writtenSocialRoute.includes('requireAdminApi("kids.manage")'), "written Kids generation must require the dedicated Kids permission");
assert.ok(writtenSocialRoute.includes('allow_kids: String(allowKids)'), "the admin API must pass its server-derived Kids authorization to GitHub Actions");
assert.ok(writtenSocialRoute.includes('category === "kids" && !kidsAuth.ok'), "explicit Kids generation must be denied without kids.manage");
assert.ok(writtenSocialRoute.includes("kidsAuth.profile.id !== manageAuth.profile.id") && writtenSocialRoute.includes("kidsAuth.profile.id !== publishAuth.profile.id"), "Kids authorization must bind to the same administrator as social.manage and social.publish step-up");
assert.ok(writtenStudioPage.includes('hasAdminPermission(profile.role, "kids.manage")'), "the written studio must derive Kids controls from the effective delegated role");
assert.ok(writtenStudioClient.includes('CATEGORY_OPTIONS.filter((option) => option.value !== "kids")'), "the written studio must hide the Kids category from social-only managers");

console.log("Admin RBAC/RLS migration contract passed.");
