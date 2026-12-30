import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const read = (path) => readFileSync(resolve(root, path), "utf8");
const failures = [];
const centers = read("src/features/admin/omnis/registry.ts");
const plan = read("src/features/admin/omnis/plan.ts");
const ledger = JSON.parse(read("docs/OMNIS_EXECUTION_LEDGER.json"));
const migration = read("supabase/migrations/20261125045720_zikr_omnis_execution_ledger.sql");
const navigation = read("src/features/admin/config/navigation.ts");
const page = read("src/app/(ar)/admin/omnis/page.tsx");
const actions = read("src/app/(ar)/admin/omnis/actions.ts");
const moduleDependencies = read("src/features/admin/omnis/module-dependencies.ts");
const moduleStatusService = read("src/features/admin/services/omnis-module-status.ts");
const incidents = read("src/features/admin/omnis/incidents.ts");
const importGraph = read("src/features/admin/omnis/import-graph.ts");
const importGraphGenerator = read("scripts/generate-omnis-import-graph.ts");
const importGraphSnapshot = JSON.parse(read("src/features/admin/omnis/import-graph.generated.json"));
const incidentLifecycle = read("src/features/admin/omnis/incident-lifecycle.ts");
const commands = read("src/features/admin/omnis/commands.ts");
const resourceIndex = read("src/features/admin/omnis/resource-index.ts");
const resourceService = read("src/features/admin/services/omnis-project-index.ts");
const explorerPage = read("src/app/(ar)/admin/omnis/project/page.tsx");

const centerIds = [...centers.matchAll(/id: "([^"]+)"/g)].map((m) => m[1]);
if (centerIds.length !== 30) failures.push("OMNIS must define exactly 30 control centers");
if (new Set(centerIds).size !== centerIds.length) failures.push("OMNIS center IDs must be unique");

const taskKeys = [...plan.matchAll(/taskKey: "(OMNIS-P\d{2}-\d{2})"/g)].map((m) => m[1]);
if (taskKeys.length !== 45) failures.push("OMNIS execution plan must define exactly 45 stable tasks");
if (new Set(taskKeys).size !== taskKeys.length) failures.push("OMNIS task keys must be unique");
if (ledger.phases.length !== 15) failures.push("execution manifest must contain 15 phases");
const manifestKeys = ledger.phases.flatMap((phase) => phase.tasks.map((task) => task.task_key));
if (manifestKeys.length !== 45 || new Set(manifestKeys).size !== manifestKeys.length) {
  failures.push("execution manifest must contain 45 unique task keys");
}
if (taskKeys.some((key) => !manifestKeys.includes(key)) || manifestKeys.some((key) => !taskKeys.includes(key))) {
  failures.push("TypeScript plan and JSON execution manifest must contain the same stable task keys");
}
if (!migration.includes("ON CONFLICT (task_key) DO NOTHING")) failures.push("migration must seed tasks idempotently");
if (!migration.includes("FOR UPDATE")) failures.push("state transition RPC must lock task rows");
if (!migration.includes("private.has_admin_role")) failures.push("RLS policies must restrict reads to admin roles");
if (!migration.includes("SECURITY INVOKER")) failures.push("transition RPC must not use SECURITY DEFINER");
if (!migration.includes("GRANT EXECUTE ON FUNCTION public.transition_admin_omnis_task") || !migration.includes("TO service_role")) {
  failures.push("transition RPC must be service-role only");
}
if (!migration.includes("valid 40-character commit SHA") || !migration.includes("meaningful test and verification summary")) {
  failures.push("completion must require commit and test evidence");
}
// The door is a read, the switches behind it are the write. This check asserted system.manage for
// both until the read/write split moved the page and its navigation entry to system.read, which is
// the point of the split: a reader must be able to see the command centre without being able to act
// in it. The step-up controls below are still asserted against system.manage, which is where acting lives.
// The command centre left the sidebar when the build-tools zone was dissolved: it is a build surface,
// not one of the eight jobs of a content operation. It stays a route, and the guard is what this check
// is for - the page still has to refuse anyone without system.read, and it must not creep back into the
// navigation by accident.
if (navigation.includes('href: "/admin/omnis"')) failures.push("OMNIS command center is a build surface and must not sit in the sidebar navigation");
if (!page.includes('requireAdminPermission("system.read")') || !page.includes("getOmnisExecutionSnapshot") || !page.includes("OMNIS_CENTERS.map")) failures.push("OMNIS page must enforce system.read and render persisted execution status and the 30-center registry");
if (!actions.includes("requireAdminStepUp") || !actions.includes("transition_admin_omnis_task")) {
  failures.push("state changes must require step-up authorization and the row-locked RPC");
}
if (!actions.includes("recordAdminAuditEvent")) failures.push("state changes must write an admin audit event");
// Vercel is gone from the app (#347 removed the last of it), so the command centre's dependency
// list no longer carries a vercel-deployment probe. The rule this asserts is that the four live
// dependencies are still declared, not that a retired one is.
if (!moduleDependencies.includes('moduleId: "global-command", dependencyIds: ["supabase-database", "github-status", "github-workflows", "video-generation-queue"]')) {
  failures.push("Global command center must include database, GitHub and video queue dependencies");
}
if (!moduleStatusService.includes('health.queues.videoRetryWait > 0') || !moduleStatusService.includes('health.queues.videoPending') || !moduleStatusService.includes('health.queues.videoProcessing') || !moduleStatusService.includes('health.queues.videoFailed')) {
  failures.push("Global command center must report all exact video queue states and surface retry/failure attention");
}
if (!page.includes('globalOperationalDependencies.map') || !page.includes('dependency.freshness') || !page.includes('dependency.source') || !page.includes('moduleStatusSnapshot.error')) {
  failures.push("OMNIS command center must show source-backed operational cards, freshness and probe errors");
}
if (!incidents.includes("buildOmnisIncidents") || !incidents.includes("affectedModules") || !incidents.includes("owner")) {
  failures.push("OMNIS incident view must aggregate affected modules and define an accountable owner");
}
if (
  !commands.includes('key: "refresh-operational-status"')
  || !commands.includes('key: "pause-video-automation"')
  || !commands.includes('key: "resume-video-automation"')
  || !commands.includes("mutates: true")
  || !commands.includes("requiresStepUp: true")
  || !commands.includes("resolveOmnisSafeCommand")
) {
  failures.push("OMNIS commands must be allow-listed and mutating commands must require step-up");
}
if (
  !actions.includes('command.operation !== "pause"')
  || !actions.includes('command.operation !== "resume"')
  || !actions.includes("saveAdminSettingVersion")
  || !actions.includes("isVideoPurgeLockResponseActive")
  || !actions.includes("ENABLE_VIDEO_AUTOMATION")
  || !page.includes('value="pause-video-automation"')
  || !page.includes('value="resume-video-automation"')
) {
  failures.push("OMNIS video pause/resume must use the canonical versioned owner adapter, purge-lock guard and explicit MFA confirmation");
}
// The permission check may arrive through either guard: requireAdminStepUp checks
// system.manage itself and only adds the policy-controlled step-up on top of it.
if (!actions.includes("resolveOmnisSafeCommand") || !actions.includes("admin.omnis.safe_command.inspect") || !/(requireAdminPermission|requireAdminStepUp)\("system\.manage"/.test(actions)) {
  failures.push("OMNIS operational refresh command must check permission and append an audit event");
}
if (
  !page.includes("moduleStatusSnapshot.incidents.slice(0, 12).map")
  || !page.includes("runOmnisSafeCommandAction")
  || !page.includes("incidentEvents.slice(0, 12).map")
  || !page.includes("updateOmnisIncidentLifecycleAction")
  || !page.includes("incidentHistoryAvailable")
) {
  failures.push("OMNIS command center must display live incidents, persisted lifecycle history and guarded acknowledgement/resolution actions");
}
if (
  !incidents.includes("`omnis:${dependency.dependencyId}`")
  || !incidentLifecycle.includes("applyOmnisIncidentLifecycle")
  || !incidentLifecycle.includes("canResolveOmnisIncident")
  || !incidentLifecycle.includes('dependency.freshness === "fresh"')
  || !incidentLifecycle.includes("/rest/v1/admin_audit_events")
  || !moduleStatusService.includes("buildOmnisIncidentHistoryQuery")
  || !incidentLifecycle.includes("action=in.(admin.omnis.incident.acknowledged,admin.omnis.incident.resolved)")
  || !incidentLifecycle.includes("order=created_at.desc,id.desc")
) {
  failures.push("OMNIS incident identity, append-only audit lifecycle and fresh-healthy recovery gate must be implemented");
}
if (
  !actions.includes("updateOmnisIncidentLifecycleAction")
  || !actions.includes("requireAdminStepUp")
  || !actions.includes("admin.omnis.incident.acknowledged")
  || !actions.includes("admin.omnis.incident.resolved")
) {
  failures.push("OMNIS incident lifecycle writes must require step-up and use the existing admin audit stream");
}
if (!resourceIndex.includes("classifyOmnisResource") || !resourceIndex.includes("analyzeOmnisResourceImpact") || !resourceIndex.includes("OMNIS_MODULE_DEPENDENCIES")) {
  failures.push("Project Explorer must classify resources and expand a registered dependency impact graph");
}
if (!resourceService.includes('import "server-only"') || !resourceService.includes("/git/trees/") || !resourceService.includes("GITHUB_DISPATCH_TOKEN")) {
  failures.push("Project Explorer index must read the current GitHub tree server-side without exposing credentials");
}
if (!explorerPage.includes('requireAdminPermission("system.read")') || !explorerPage.includes("OMNIS_MODULE_DEPENDENCIES.map") || !explorerPage.includes("analyzeOmnisResourceImpact(resourcePath, index.importGraph)")) {
  failures.push("Project Explorer page must require admin permission and use the exact-commit import graph when available");
}
if (
  !importGraph.includes("buildOmnisImportGraph")
  || !importGraph.includes("getTransitiveOmnisImporters")
  || !importGraphGenerator.includes("buildOmnisImportGraph")
  || !resourceService.includes("generatedImportGraphJson")
  || !resourceService.includes("exactImportGraphForCommit")
  || !resourceIndex.includes('confidence: "import-graph"')
  || !explorerPage.includes("impact.relatedTests")
  || importGraphSnapshot.version !== 1
) {
  failures.push("P04 must generate an exact-commit reverse import graph and expose impacted files/tests with a safe fallback");
}
if (!centers.includes('id: "project-explorer"') || !centers.includes('path: "/admin/omnis/project"')) {
  failures.push("Project Explorer must be reachable from the registered OMNIS center");
}

if (failures.length) {
  console.error("OMNIS verification failed:\n- " + failures.join("\n- "));
  process.exit(1);
}
console.log("OMNIS verification passed: 30 centers, 15 phases, 45 unique tasks, audited incident lifecycle, step-up worker controls and exact-commit import impact graph.");
