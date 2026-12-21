#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import * as ts from "typescript";
import { spawnSync } from "node:child_process";
import { stripComments } from "./lib/source-code.mjs";

// Routes and server actions are code: an assertion that a route requires a permission has to read
// the call, and a comment that names it must not satisfy the check. The permission matrix below is
// a Markdown table, where matching the literal row IS the rule, so that read stays raw.
// A permission a route derives from a profile it has ALREADY resolved is the same
// guard as a fresh requireAdminApi call and costs four sequential round trips
// less, so the checks below read both forms as one. Normalising here keeps every
// assertion below in the single dialect it was written in instead of teaching a
// dozen patterns a second spelling.
const DERIVED_GUARD = /profilePermission\s*\(\s*[\w.]+\.profile\s*,\s*(['"])([^'"]+)\1\s*\)/g;
const withDerivedGuards = (source) =>
  source.replace(DERIVED_GUARD, (_match, _quote, permission) => `requireAdminApi("${permission}")`);
const readSource = (file) => withDerivedGuards(stripComments(readFileSync(file, "utf8")));

const root = process.cwd();
const apiRoot = join(root, "src/app/api/admin");
const actionRoots = [
  join(root, "src/app/(ar)/admin"),
  join(root, "src/features/admin/actions"),
].filter((dir) => existsSync(dir));
const failures = [];
const permissionMatrix = readFileSync(join(root, "docs/admin/ADMIN_API_PERMISSION_MATRIX_2026-11-06.md"), "utf8");
const methods = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]);

if (!existsSync(apiRoot) || actionRoots.length === 0) {
  console.error("ADMIN_SECURITY_SURFACE_CHECK_FAILED: admin API or action root is missing.");
  process.exit(1);
}

function walk(dir) {
  const out = [];
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, item.name);
    if (item.isDirectory()) out.push(...walk(fullPath));
    else if (item.isFile()) out.push(fullPath);
  }
  return out;
}

function isMethodRejectionOnly(block) {
  // Explicit 405 stubs have no data access or side effects and need no role lookup.
  return (
    /return\s+(?:NextResponse\.json|(?:jsonError|errorResponse))\(\s*['"]Method not allowed['"]\s*,\s*405\s*\)/i.test(block) &&
    !/(?:createAdminClient|supabaseServerAdminRequest|dispatchGitHubWorkflow|\.insert\s*\(|\.update\s*\(|\.delete\s*\(|\.upsert\s*\(|uploadCloudinaryImage|createPresignedUploadUrl|createVideoGenerationRequest|fetch\s*\()/i.test(block)
  );
}

const privilegedPatterns = [
  /\brequest\.(?:json|formData|text|arrayBuffer)\s*\(/,
  /\bsupabaseServerAdminRequest\s*[<(]?/,
  /\bcreateAdminClient\s*\(/,
  /\bdispatchGitHubWorkflow\s*\(/,
  /\b(?:uploadCloudinaryImage|createPresignedUploadUrl|createVideoGenerationRequest|toggleManagedContent|deleteManagedContent)\s*\(/,
  /\bsupabase\s*\.from\s*\(/,
];

// Registry-owned settings pass their typed permission through definition.permission.
// Multi-domain read gates use requireAnyAdminPermission([...]); these remain server-side guards.
function checkGuardedBlock({ block, label, allow405 = false }) {
  // The optional second argument is a route timing object and nothing else: the
  // guard still has to name its permission as the first argument, and no other
  // second argument is accepted. A timed route measures the auth chain it runs;
  // it does not change which permission it asks for.
  const gatePattern =
    /\brequireAdminApi\s*\(\s*(['"])([a-z][a-z0-9_-]*\.[a-z][a-z0-9_.-]*)\1\s*(?:,\s*timing\s*)?\)|\brequireAdminStepUpApi\s*\(\s*(['"])([a-z][a-z0-9_-]*\.[a-z][a-z0-9_.-]*)\3\s*,|\brequireAdminPermission\s*\(\s*(?:(['"])([a-z][a-z0-9_-]*\.[a-z][a-z0-9_.-]*)\5|definition\.permission)\s*\)|\brequireAdminStepUp\s*\(\s*(?:(['"])([a-z][a-z0-9_-]*\.[a-z][a-z0-9_.-]*)\7|definition\.permission)\s*,|\brequireAnyAdminPermission\s*\(\s*\[|\brequireAdmin\s*\(\s*\)/;
  const gate = gatePattern.exec(block);

  if (!gate && allow405 && isMethodRejectionOnly(block)) {
    return "explicit-405";
  }
  if (!gate) {
    failures.push(label + ": missing a server-side admin permission/step-up guard");
    return "missing";
  }

  if (gate.index > 900) {
    failures.push(label + ": authorization guard is too far from the entry point");
  }

  let firstPrivilegedIndex = Infinity;
  for (const pattern of privilegedPatterns) {
    const candidate = pattern.exec(block);
    if (candidate && candidate.index < firstPrivilegedIndex) {
      firstPrivilegedIndex = candidate.index;
    }
  }
  if (firstPrivilegedIndex !== Infinity && gate.index > firstPrivilegedIndex) {
    failures.push(label + ": protected work begins before authorization");
  }

  return "guarded";
}

// The permissions a handler enforces are read from the handler. A second copy of them
// here was a copy that could disagree with the code it described - the same defect the
// role list taught us three times in one day - and a Markdown table parsed as a source
// of truth would have been a third. The matrix in docs/ is generated from the code by
// scripts/generate-admin-api-matrix.mjs, and this verifier fails when the committed copy
// is stale. What stays a rule here is that every handler has a guard at all.
const documentedHandlers = new Map();
for (const line of permissionMatrix.split(/\r?\n/)) {
  const row = /^\|\s*(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s*\|\s*`([^`]+)`\s*\|\s*(.+?)\s*\|$/.exec(line);
  if (!row) continue;
  const permissions = [...row[3].matchAll(/`([^`]+)`/g)].map((match) => match[1]).sort();
  documentedHandlers.set(`${row[1]} ${row[2]}`, { permissions, cell: row[3] });
}

// The matrix is a projection of the code, so the only thing to check is that the
// committed projection is current. Regenerating it is one command, and a stale copy
// fails here rather than being read by somebody as the truth.
{
  const generated = spawnSync(process.execPath, ["scripts/generate-admin-api-matrix.mjs", "--check"], {
    encoding: "utf8",
  });
  if (generated.status !== 0) {
    failures.push(
      "docs/admin/ADMIN_API_PERMISSION_MATRIX_2026-11-06.md does not match the guards in the code. " +
        (generated.stderr || generated.stdout || "").trim(),
    );
  }
}

const activeSocialHandlers = [
  "GET /api/admin/social/facebook/callback",
  "GET /api/admin/social/facebook/connect",
  "GET /api/admin/social",
  "POST /api/admin/social",
  "GET /api/admin/social/tiktok/connect",
  "GET /api/admin/social/written",
  "POST /api/admin/social/written",
  "GET /api/admin/social/youtube/connect",
  "GET /api/admin/social/youtube/callback",
];
for (const key of activeSocialHandlers) {
  const row = documentedHandlers.get(key);
  if (!row || /retired|HTTP 410/i.test(row.cell)) {
    failures.push(key + ": active OAuth/social queue route must not be documented as retired.");
  }
}
for (const key of [
  "POST /api/admin/youtube-facebook/register-media",
  "POST /api/admin/youtube-facebook/upload-url",
]) {
  const row = documentedHandlers.get(key);
  if (!row || !/retired|HTTP 410/i.test(row.cell)) {
    failures.push(key + ": retired external media-import route must remain documented as HTTP 410.");
  }
}
if (
  !permissionMatrix.includes("youtube.upload") ||
  !permissionMatrix.includes("youtube.readonly") ||
  !permissionMatrix.includes("yt-analytics.readonly")
) {
  failures.push("YouTube OAuth documentation must disclose all requested upload, channel-read, and analytics-read scopes.");
}

const videoPurgeSource = readSource(join(apiRoot, "video-purge/route.ts"));
const videoPurgePostStart = videoPurgeSource.indexOf("export async function POST(");
const videoPurgePost = videoPurgePostStart >= 0 ? videoPurgeSource.slice(videoPurgePostStart) : "";
if (!videoPurgePost.includes('requireAdminStepUpApi("video.delete",')) {
  failures.push("video purge POST must enforce the configured destructive-action MFA step-up policy");
}

const videoRetrySource = readSource(join(apiRoot, "videos/[id]/retry/route.ts"));
if (!/requireAdminStepUpApi\s*\(\s*['"]video\.manage['"]\s*,\s*['"]\/admin\/video\/requests['"]\s*\)/.test(videoRetrySource)) {
  failures.push("video retry POST must enforce the configured step-up policy before re-queuing external video generation");
}
if (
  !videoRetrySource.includes("resolveVideoRequestAudience(current.content)") ||
  !/requireAdminApi\s*\(\s*['"]kids\.manage['"]\s*\)/.test(videoRetrySource) ||
  !videoRetrySource.includes("kidsAuth.profile.id !== auth.profile.id")
) {
  failures.push("video retry POST must conditionally require kids.manage for Kids requests and bind both guards to the same administrator");
}
const legacyVideoRetrySource = readSource(join(apiRoot, "videos/[id]/route.ts"));
const videoReadRoutes = [
  ["video-generation/route.ts", "canViewVideoRequestRow(row, canManageKids)"],
  ["videos/route.ts", "canViewVideoRequestRow(request, canManageKids)"],
  ["videos/[id]/route.ts", "canViewVideoRequestRow(item, canManageKids)"],
  ["video/templates/route.ts", "canViewVideoTemplateAudience(template.audience, canManageKids)"],
  ["video-generation/sources/route.ts", "!isKidsVideoSource(source)"],
];
for (const [relativePath, requiredFilter] of videoReadRoutes) {
  const source = readSource(join(apiRoot, relativePath));
  // A read endpoint asks for the Kids READ permission now that the two are separate:
  // seeing Kids rows and changing them are different acts, and every role that holds
  // kids.manage already holds kids.read, so no existing account loses reach.
  if (!/requireAdminApi\s*\(\s*['"]kids\.(?:read|manage)['"]\s*\)/.test(source)) {
    failures.push(relativePath + ": Kids-sensitive read endpoint must resolve the Kids permission for the same admin session.");
  }
  if (!source.includes(requiredFilter)) {
    failures.push(relativePath + ": Kids-sensitive read endpoint must filter child-directed records before returning data.");
  }
}
if (
  !legacyVideoRetrySource.includes("resolveVideoRequestAudience(current.content)") ||
  !/requireAdminApi\s*\(\s*['"]kids\.manage['"]\s*\)/.test(legacyVideoRetrySource) ||
  !legacyVideoRetrySource.includes("kidsAuth.profile.id !== auth.profile.id")
) {
  failures.push("legacy video retry PATCH must conditionally require kids.manage for Kids requests and bind both guards to the same administrator");
}

const socialRouteSource = readSource(join(apiRoot, "social/route.ts"));
const adoptionActionStart = socialRouteSource.indexOf('if (action === "adopt_server_facebook_token")');
const adoptionActionEnd = socialRouteSource.indexOf('if (action === "release_auth_blocked_queue")', adoptionActionStart);
const adoptionActionBlock = adoptionActionStart >= 0 && adoptionActionEnd > adoptionActionStart
  ? socialRouteSource.slice(adoptionActionStart, adoptionActionEnd)
  : "";
if (
  !adoptionActionBlock.includes("adoptServerConfiguredFacebookPageToken()") ||
  /unblockFacebookAuthBlockedQueue|triggerSocialWorker/.test(adoptionActionBlock)
) {
  failures.push("server Facebook token adoption must validate/store credentials only; it must not resume or dispatch queued posts");
}
const socialActionGateStart = socialRouteSource.indexOf("if ([");
const socialActionGateEnd = socialRouteSource.indexOf("const ids", socialActionGateStart);
const socialActionGate = socialActionGateStart >= 0 && socialActionGateEnd > socialActionGateStart
  ? socialRouteSource.slice(socialActionGateStart, socialActionGateEnd)
  : "";
if (
  !socialActionGate.includes("adopt_server_facebook_token") ||
  !socialActionGate.includes("release_auth_blocked_queue") ||
  !/\brequireAdmin(?:StepUp)?Api\s*\(\s*["']social\.publish["']\s*(?:,|\))/.test(socialActionGate)
) {
  failures.push("social token adoption and auth-blocked queue release must require social.publish MFA step-up");
}
const facebookOAuthCallbackSource = readSource(join(apiRoot, "social/facebook/callback/route.ts"));
if (facebookOAuthCallbackSource.includes("unblockFacebookAuthBlockedQueue")) {
  failures.push("Facebook OAuth callback must store credentials only; queue recovery requires the separate confirmed social.publish action");
}
const facebookOAuthConnectSource = readSource(join(apiRoot, "social/facebook/connect/route.ts"));
if (!facebookOAuthConnectSource.includes('requireAdminStepUpApi("social.publish"')) {
  failures.push("Facebook OAuth connect must require social.publish MFA step-up before beginning a publishing-capable OAuth flow");
}
const youtubeOAuthConnectSource = readSource(join(apiRoot, "social/youtube/connect/route.ts"));
if (!youtubeOAuthConnectSource.includes('requireAdminStepUpApi("social.publish"')) {
  failures.push("YouTube OAuth connect must require social.publish MFA step-up before beginning a publishing-capable OAuth flow");
}
const releaseActionStart = socialRouteSource.indexOf('if (action === "release_auth_blocked_queue")');
const releaseActionEnd = socialRouteSource.indexOf('if (action === "run_worker")', releaseActionStart);
const releaseActionBlock = releaseActionStart >= 0 && releaseActionEnd > releaseActionStart
  ? socialRouteSource.slice(releaseActionStart, releaseActionEnd)
  : "";
if (
  !releaseActionBlock.includes("body.confirmed !== true") ||
  !releaseActionBlock.includes('health.facebookConnectionStatus !== "connected"') ||
  !releaseActionBlock.includes("unblockFacebookAuthBlockedQueue()")
) {
  failures.push("Facebook auth-blocked queue release must require confirmation, a healthy connected Page, and the explicit social.publish step-up gate");
}

// A machine-only health probe answers a shared secret header instead of an admin session:
// the deploy runner holds no cookie, and an anonymous health route would be an inventory of
// the system for anyone who found it. Each entry must prove the token check, must answer 404
// without it, and must not put data in the body.
const MACHINE_ONLY_HEALTH_ROUTES = new Map([
  ["src/app/api/admin/data-health/route.ts GET", { header: "x-zikr-health-token", env: "ADMIN_HEALTH_TOKEN" }],
]);

const routeFiles = walk(apiRoot)
  .filter((file) => file.endsWith("route.ts"))
  .sort();
let handlerCount = 0;
let apiGuardedCount = 0;
let methodRejectionCount = 0;

if (!routeFiles.length) failures.push("no admin API route files were discovered");

for (const file of routeFiles) {
  const source = readSource(file);
  const route = relative(root, file).split(sep).join("/");
  const handlers = [
    ...source.matchAll(/export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE|OPTIONS|HEAD)\s*\(/g),
  ].filter((match) => methods.has(match[1]));

  if (!handlers.length) {
    failures.push(route + ": route.ts exports no recognized HTTP handler");
    continue;
  }

  for (let i = 0; i < handlers.length; i++) {
    handlerCount++;
    const match = handlers[i];
    const end = handlers[i + 1]?.index ?? source.length;
    const block = source.slice(match.index, end);
    // One resolution per request. A guard call costs four sequential round trips
    // (createClient, auth.getUser, the profiles row, the role assignment), so a
    // handler that asks twice pays eight for one answer. A second permission is a
    // lookup on the profile the first call returned: profilePermission(...).
    // Step-up guards are deliberately fresh and are not counted here.
    const resolutions = (block.match(/\bawait\s+requireAdminApi\s*\(/g) || []).length;
    if (resolutions > 1) {
      failures.push(
        route +
          " " +
          match[1] +
          ": the handler resolves the admin session " +
          resolutions +
          " times. Resolve once and derive the second permission from that profile with profilePermission(...); each extra resolution is four sequential round trips on one request.",
      );
    }
    if (route === "src/app/api/admin/social/written/route.ts" && match[1] === "GET") {
      if (
        !block.includes('requireAdminApi("kids.manage")') ||
        !block.includes("kidsAuth.profile.id !== auth.profile.id") ||
        !block.includes("isWrittenPostVisibleToSocialManager") ||
        !block.includes("kids_content?id=in.") ||
        !block.includes("select=id,content_id,content_type,automation_key") ||
        !block.includes("const items = visibleRows.slice(0, 100).map")
      ) {
        failures.push(route + " GET: Kids/unknown written posts must be hidden unless the same administrator has kids.manage and source IDs are checked against kids_content.");
      }
    }
    if (route === "src/app/api/admin/social/written/route.ts" && match[1] === "POST") {
      if (!/requireAdmin(?:StepUp)?Api\s*\(\s*(["'])social\.publish\1\s*(?:,|\))/.test(block)) {
        failures.push(route + " POST: auto-published written-content generation requires social.publish.");
      }
      if (
        !block.includes('category === "auto" || category === "kids"') ||
        !block.includes('requireAdminApi("kids.manage")') ||
        !block.includes('category === "kids" && !kidsAuth.ok') ||
        !block.includes("kidsAuth.profile.id !== manageAuth.profile.id") ||
        !block.includes("kidsAuth.profile.id !== publishAuth.profile.id") ||
        !block.includes("allowKids = kidsAuth.ok")
      ) {
        failures.push(route + " POST: Kids source generation must be conditionally gated by kids.manage, with auto restricted to general sources for social-only managers.");
      }
    }
    const handlerKey = route + " " + match[1];
    const machineOnly = MACHINE_ONLY_HEALTH_ROUTES.get(handlerKey);
    if (machineOnly) {
      if (!block.includes(machineOnly.header) || !block.includes(machineOnly.env)) {
        failures.push(handlerKey + ": a machine-only probe must check the shared secret header " + machineOnly.header + " against " + machineOnly.env + ".");
      }
      if (!/status:\s*404/.test(block)) {
        failures.push(handlerKey + ": a machine-only probe must answer 404 to a caller without the token.");
      }
      if (/\b(?:rows|count|ms|detail)\s*:/.test(block)) {
        failures.push(handlerKey + ": a machine-only probe must return a boolean and a code, not data.");
      }
      continue;
    }
    // What this handler asks for is whatever its guard call says. There is no second
    // list here to disagree with it: the matrix in docs/ is generated from these calls,
    // and the generated-artefact check above fails when the committed copy is stale.
    const result = checkGuardedBlock({
      block,
      label: route + " " + match[1],
      allow405: true,
    });
    if (result === "guarded") apiGuardedCount++;
    if (result === "explicit-405") methodRejectionCount++;
  }
}

function isUseServerDirective(statement) {
  return (
    ts.isExpressionStatement(statement) &&
    (ts.isStringLiteral(statement.expression) ||
      ts.isNoSubstitutionTemplateLiteral(statement.expression)) &&
    statement.expression.text === "use server"
  );
}

function discoverServerActions(file, source) {
  const scriptKind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, scriptKind);
  const trimmed = source.trimStart();
  const isModuleActionFile =
    trimmed.startsWith('"use server"') || trimmed.startsWith("'use server'");
  const actions = [];

  const visit = (node) => {
    if (ts.isFunctionDeclaration(node) && node.body) {
      const modifiers = node.modifiers ?? [];
      const isAsync = modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword);
      const isExported = modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
      const isInlineAction = isUseServerDirective(node.body.statements[0]);

      if (isAsync && (isModuleActionFile ? isExported : isInlineAction)) {
        actions.push(node);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);

  return { sourceFile, actions };
}

const actionFiles = actionRoots
  .flatMap((actionRoot) => walk(actionRoot))
  .filter((file) => /\.(?:ts|tsx)$/.test(file))
  .map((file) => {
    const source = readSource(file);
    const discovered = discoverServerActions(file, source);
    return { file, source, ...discovered };
  })
  .filter((entry) => entry.actions.length > 0)
  .sort((a, b) => a.file.localeCompare(b.file));

let actionCount = 0;
let actionGuardedCount = 0;
if (!actionFiles.length) failures.push("no admin server-action files were discovered");

for (const entry of actionFiles) {
  const relativePath = relative(root, entry.file).split(sep).join("/");
  for (const action of entry.actions) {
    actionCount++;
    const block = entry.source.slice(action.getStart(entry.sourceFile), action.end);
    const label = action.name?.text ?? "anonymous";
    const outcome = checkGuardedBlock({
      block,
      label: relativePath + " :: " + label,
    });
    if (outcome === "guarded") actionGuardedCount++;
  }
}

// Machine-only probes are inventoried too: they carry no admin permission, but they must
// still be known here, or a route could be added without this audit seeing it.
// The inventory has to keep seeing every handler. It used to compare against a written
// list; now the count is whatever the route files export, and the check that matters is
// that no handler slipped past the guard rules above - which the per-handler checks do.
if (handlerCount === 0) {
  failures.push("no admin API handlers were discovered; the inventory is not reading the routes.");
}
if (handlerCount < routeFiles.length) failures.push("HTTP handler inventory is inconsistent with the route-file inventory");

if (failures.length) {
  console.error("ADMIN_SECURITY_SURFACE_CHECK_FAILED");
  for (const failure of failures) console.error("❌ " + failure);
  process.exit(1);
}

console.log(
  "✅ Admin security-surface audit passed: " +
    routeFiles.length + " API route files, " +
    handlerCount + " API handlers (" + apiGuardedCount + " guarded, " + methodRejectionCount + " explicit 405 stubs), " +
    actionFiles.length + " server-action modules across app/admin and features/admin/actions, " +
    actionCount + " server actions (" + actionGuardedCount + " guarded) by role permission or MFA step-up."
);
