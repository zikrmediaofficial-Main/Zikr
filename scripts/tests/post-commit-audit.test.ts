import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { runPostCommitAudit } from "../../src/features/admin/services/post-commit-audit";

let successfulWrites = 0;
let failureLogs = 0;
assert.equal(
  await runPostCommitAudit(async () => { successfulWrites += 1; }, () => { failureLogs += 1; }),
  true,
);
assert.equal(successfulWrites, 1);
assert.equal(failureLogs, 0);

const auditFailure = new Error("admin audit table unavailable");
let loggedFailure: unknown;
assert.equal(
  await runPostCommitAudit(async () => { throw auditFailure; }, (error) => {
    failureLogs += 1;
    loggedFailure = error;
  }),
  false,
  "a failed post-commit audit write must be reported as incomplete without rejecting the committed action",
);
assert.equal(failureLogs, 1);
assert.equal(loggedFailure, auditFailure);

assert.equal(
  await runPostCommitAudit(async () => { throw auditFailure; }, () => { throw new Error("logger unavailable"); }),
  false,
  "a logging failure must not rethrow after the business mutation has committed",
);

const actions = stripComments(readFileSync("src/app/(ar)/admin/content-actions.ts", "utf8"));
assert.match(actions, /runPostCommitAudit/);
assert.equal(
  (actions.match(/await recordContentAuditEvent\(/g) ?? []).length,
  4,
  "publish, delete, schedule, and cancellation actions must all protect their committed result from audit-log failures",
);
const operationChecks = [
  ["safeTogglePublishAction", "await toggleManagedContent("],
  ["safeDeleteContentAction", "await deleteManagedContent("],
  ["scheduleContentPublishAction", "await supabaseServerAdminRequest("],
  ["cancelContentPublishAction", 'method: "PATCH"'],
] as const;
for (const [name, operation] of operationChecks) {
  const start = actions.indexOf(`export async function ${name}`);
  const next = actions.indexOf("export async function ", start + 1);
  const body = actions.slice(start, next < 0 ? actions.length : next);
  assert.ok(start >= 0, `${name} must remain present`);
  assert.ok(body.indexOf(operation) >= 0, `${name} must perform its business mutation`);
  if (name === "scheduleContentPublishAction") assert.ok(body.includes("/rest/v1/content_publish_queue"), "schedule action must write the content publish queue");
  assert.ok(
    body.indexOf(operation) < body.indexOf("await recordContentAuditEvent("),
    `${name} must record the audit event only after its business mutation commits`,
  );
}

const postCommitRoutes = [
  ["src/app/api/admin/video-generation/route.ts", 2],
  ["src/app/api/admin/video-purge/route.ts", 1],
  ["src/app/api/admin/videos/[id]/route.ts", 4],
  ["src/app/api/admin/videos/[id]/retry/route.ts", 1],
  ["src/app/api/admin/videos/create/route.ts", 1],
  ["src/app/api/admin/videos/upload/route.ts", 1],
  ["src/app/api/admin/video/templates/route.ts", 4],
  ["src/app/api/admin/sections/route.ts", 1],
] as const;
for (const [path, expectedCalls] of postCommitRoutes) {
  const source = readFileSync(path, "utf8");
  const auditCalls = source.split("recordAdminAuditEvent(").length - 1;
  const wrappedCalls = source.split("runPostCommitAudit(").length - 1;
  assert.equal(auditCalls, expectedCalls, `${path} must keep every post-mutation audit call accounted for`);
  assert.equal(wrappedCalls, expectedCalls, `${path} must not turn a committed mutation into a generic failure when audit persistence fails`);
  assert.match(source, /auditRecorded/, `${path} must surface whether its audit event was persisted`);
}

console.log("Post-commit admin audit failure contract passed.");


const videoGenerationRoute = stripComments(readFileSync("src/app/api/admin/video-generation/route.ts", "utf8"));
const videoGenerationDelete = videoGenerationRoute.split("export async function DELETE()")[1]?.split("export async function PATCH")[0] ?? "";
assert.ok(videoGenerationDelete.includes("VIDEO_GENERATION_DELETE_REQUIRES_REFERENCE_AUDIT"), "legacy video request DELETE must remain disabled until retention references are audited");
assert.ok(videoGenerationDelete.includes("status: 410"), "disabled video request DELETE must not mutate data");
assert.ok(!videoGenerationDelete.includes("recordAdminAuditEvent") && !videoGenerationDelete.includes("supabaseServerAdminRequest"), "disabled video request DELETE must not perform or audit a database mutation");

const singleVideoRoute = stripComments(readFileSync("src/app/api/admin/videos/[id]/route.ts", "utf8"));
const singleVideoDelete = singleVideoRoute.split("export async function DELETE(")[1] ?? "";
assert.ok(singleVideoDelete.includes("admin_delete_unreferenced_video_generation_request"), "single-row video deletion must use the atomic reference-checking RPC");
assert.ok(singleVideoDelete.includes("runPostCommitAudit") && singleVideoDelete.includes("recordAdminAuditEvent"), "single-row video deletion must preserve post-commit auditing");
assert.ok(/requireAdminStepUpApi\(\s*["']video\.delete["']/.test(singleVideoDelete), "single-row video deletion must require the dedicated delete permission and step-up");

const postCommitActions = [
  ["src/app/(ar)/admin/android/actions.ts", 1],
  ["src/app/(ar)/admin/categories/actions.ts", 2],
  ["src/app/(ar)/admin/editorial-actions.ts", 3],
  ["src/app/(ar)/admin/knowledge/actions.ts", 4],
  ["src/app/(ar)/admin/release/actions.ts", 4],
  ["src/app/(ar)/admin/seo/actions.ts", 1],
  ["src/app/(ar)/admin/system-actions.ts", 9],
] as const;
for (const [path, expectedCalls] of postCommitActions) {
  const source = readFileSync(path, "utf8");
  const safeCalls = source.split("recordAdminAuditEventSafely(").length - 1;
  assert.equal(safeCalls - 1, expectedCalls, `${path} must route every post-commit audit write through the best-effort wrapper`);
  assert.ok(source.includes("runPostCommitAudit("), `${path} must preserve the business result when audit persistence fails`);
  assert.equal(source.includes("await recordAdminAuditEvent({"), false, `${path} must not leave an unguarded post-commit audit write`);
}


const systemActionsForRestore = stripComments(readFileSync("src/app/(ar)/admin/system-actions.ts", "utf8"));
const restoreActionStart = systemActionsForRestore.indexOf("export async function restoreAdminSettingVersionAction");
const restoreActionEnd = systemActionsForRestore.indexOf("\nexport async function ", restoreActionStart + 1);
const restoreSettingAction = systemActionsForRestore.slice(restoreActionStart, restoreActionEnd < 0 ? undefined : restoreActionEnd);
assert.ok(
  restoreSettingAction.includes('action: "admin.settings.restore"') &&
    restoreSettingAction.includes("recordAdminAuditEventSafely("),
  "settings rollback must be recorded through the best-effort post-commit audit wrapper",
);

const adminPagesVerifier = stripComments(readFileSync("scripts/verify-admin-pages.mjs", "utf8"));
assert.ok(adminPagesVerifier.includes("'recordAdminAuditEventSafely({'"), "admin page verifier must accept best-effort post-commit audit wrappers");
assert.ok(adminPagesVerifier.includes("'runPostCommitAudit('"), "admin page verifier must require the shared post-commit audit guard");
const adminGovernanceVerifier = stripComments(readFileSync("scripts/verify-admin-governance.mjs", "utf8"));
assert.ok(adminGovernanceVerifier.includes("await recordAdminAuditEventSafely"), "admin governance verifier must count safe audit call sites rather than helper internals");
