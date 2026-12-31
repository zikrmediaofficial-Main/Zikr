import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

import { stripComments } from "../lib/source-code.mjs";

// Comments out before anything is asserted. Every check below asks whether the route DOES the
// thing, and a route that merely writes about it - a comment above a disabled call, a doc line
// naming the permission - used to answer yes. Proved on 2026-12-21 by commenting out the real
// `requireAdminApi('kids.manage')` call: the file stayed green.
const read = (path) => stripComments(readFileSync(path, "utf8"));
const route = read("src/app/api/admin/videos/[id]/retry/route.ts");
const legacyRetryRoute = read("src/app/api/admin/videos/[id]/route.ts");
const client = read("src/features/admin/video-requests/components/admin-video-requests-client.tsx");
const verifier = read("scripts/verify-admin-api-guards.mjs");
const videoFactoryVerifier = read("scripts/verify-admin-video-factory.mjs");
const generationRoute = read("src/app/api/admin/video-generation/route.ts");
const createRoute = read("src/app/api/admin/videos/create/route.ts");
const templatesRoute = read("src/app/api/admin/video/templates/route.ts");
const narrationUploadRoute = read("src/app/api/admin/video-generation/narration-upload/route.ts");
const videoUploadRoute = read("src/app/api/admin/videos/upload/route.ts");
const contentPublisher = read("scripts/jobs/content-publishing.ts");
const contentPublishRefusal = read("src/features/videos/services/content-publish-refusal.ts");
const videoMediaContract = read("src/features/videos/services/video-media-contract.ts");
const studioClient = read("src/features/admin/video-studio/components/admin-video-studio-client.tsx");
const templateClient = read("src/features/admin/video-templates/components/template-studio-client.tsx");
const uploadField = read("src/features/admin/components/video-upload-field.tsx");
const videoAutomation = read("src/features/videos/services/video-automation.ts");

assert.match(
  route,
  /import \{ requireAdminStepUpApi \} from ['"]@\/features\/admin\/services\/security['"]/,
  "video retry must use the centralized step-up policy",
);
assert.match(
  route,
  /requireAdminStepUpApi\(['"]video\.manage['"],\s*['"]\/admin\/video\/requests['"]\)/,
  "re-queuing a failed video generation request must require video.manage plus configured MFA step-up",
);
assert.match(route, /profilePermission\(auth\.profile,\s*['"]kids\.manage['"]\)/,
  "retrying a Kids generation request must additionally require kids.manage, derived from the profile the step-up already resolved rather than a second resolution");
assert.match(route, /resolveVideoRequestAudience\(current\.content\)/,
  "retry authorization must classify the stored request content, including legacy Kids markers");
assert.match(route, /kidsAuth\.profile\.id !== auth\.profile\.id/,
  "the Kids permission check must resolve to the same authenticated administrator");
assert.match(route, /select=status,content,updated_at/,
  "retry authorization must read the exact audience and row revision before mutation");
assert.match(route, /updateVideoRequestStatus\(id, 'pending', undefined, 'failed', current\.updated_at\)/,
  "retry must compare-and-set the same revision used for Kids authorization");
assert.match(legacyRetryRoute, /profilePermission\(auth\.profile,\s*['"]kids\.manage['"]\)/,
  "the legacy PATCH retry endpoint must enforce the same Kids permission from the profile it already resolved");
assert.match(legacyRetryRoute, /resolveVideoRequestAudience\(current\.content\)/,
  "the legacy PATCH retry endpoint must classify the stored request audience");
assert.match(legacyRetryRoute, /kidsAuth\.profile\.id !== auth\.profile\.id/,
  "the legacy PATCH retry endpoint must bind both permissions to one administrator");
assert.match(legacyRetryRoute, /updateVideoRequestStatus\(id, 'pending', undefined, 'failed', current\.updated_at\)/,
  "the legacy PATCH retry endpoint must compare-and-set the authorized row revision");
assert.match(client, /retryAudience\.audience !== "kids" \|\| canManageKids/,
  "the queue UI must hide Kids retry controls from video managers without kids.manage");
assert.ok(
  route.indexOf("requireAdminStepUpApi") < route.indexOf("supabaseServerAdminRequest"),
  "step-up authorization must run before any privileged database read or mutation",
);
assert.match(
  client,
  /data\.error === ["']step_up_required["'][\s\S]*?redirectToAdminStepUp\(data\.nextPath\)/,
  "the retry UI must send administrators through the step-up flow instead of showing a generic error",
);
assert.match(
  verifier,
  /videoRetrySource[\s\S]*requireAdminStepUpApi/,
  "the canonical admin API guard verifier must retain the retry-specific step-up contract",
);

assert.match(generationRoute, /readBoundedJsonBody\(request,/);
assert.equal((generationRoute.match(/readBoundedJsonBody\(request,/g) || []).length, 1, "PATCH body parsing must remain bounded; legacy DELETE is disabled without reading a body");
assert.doesNotMatch(generationRoute, /request\.json\(\)/, "the admin video-generation route must not parse unbounded JSON bodies");
const generationDelete = generationRoute.split("export async function DELETE()")[1]?.split("export async function PATCH")[0] ?? "";
assert.ok(generationDelete.includes("VIDEO_GENERATION_DELETE_REQUIRES_REFERENCE_AUDIT"), "legacy request-row deletion must remain disabled until media and queue references are audited");
assert.ok(generationDelete.includes("status: 410"), "disabled legacy delete endpoint must return 410");
assert.ok(generationDelete.includes("requireAdminStepUpApi('video.delete'"), "disabled legacy delete endpoint must remain step-up protected");
assert.ok(!generationDelete.includes("supabaseServerAdminRequest") && !generationDelete.includes("method: 'DELETE'"), "disabled legacy delete endpoint must not perform database mutations");
assert.match(generationRoute, /VIDEO_REQUEST_ID_PATTERN/, "video request IDs must be validated as UUIDs before building PostgREST filters");

assert.match(createRoute, /requireAdminStepUpApi\(["']video\.manage["'],\s*["']\/admin\/video\/studio["']\)/);
assert.match(createRoute, /readBoundedJsonBody\(request, 64 \* 1024\)/);
assert.doesNotMatch(createRoute, /request\.json\(\)/);
const createPost = createRoute.slice(createRoute.indexOf("export async function POST"));
assert.ok(createPost.indexOf("requireAdminStepUpApi") < createPost.indexOf("createVideoGenerationRequest"));

const templatePost = templatesRoute.slice(templatesRoute.indexOf("export async function POST"));
assert.match(templatePost, /requireAdminStepUpApi\(["']video\.manage["'],\s*["']\/admin\/video\/templates["']\)/);
assert.match(templatePost, /readBoundedJsonBody\(request, 64 \* 1024\)/);
assert.doesNotMatch(templatePost, /request\.json\(\)/);
assert.ok(templatePost.indexOf("requireAdminStepUpApi") < templatePost.indexOf("supabaseServerAdminRequest"));

assert.match(narrationUploadRoute, /requireAdminStepUpApi\(["']video\.manage["']/);
const narrationUploadPost = narrationUploadRoute.slice(narrationUploadRoute.indexOf("export async function POST"));
assert.ok(narrationUploadPost.indexOf("requireAdminStepUpApi") < narrationUploadPost.indexOf("readBoundedRequestBytes"));
assert.match(videoUploadRoute, /requireAdminStepUpApi\(['"]video\.manage['"]/);
const videoUploadPost = videoUploadRoute.slice(videoUploadRoute.indexOf("export async function POST"));
assert.ok(videoUploadPost.indexOf("requireAdminStepUpApi") < videoUploadPost.indexOf("createPresignedUploadUrl"));

// The media-state checks now live in the canonical predicate that owns them; the property is
// pinned where it lives, and the publisher must still call that predicate.
assert.match(videoMediaContract, /metadata\.mediaState !== ["']purged["']/,
  "scheduled video publication must reject media already marked purged");
assert.match(videoMediaContract, /metadata\.mediaState !== ["']unlinked["']/,
  "scheduled video publication must reject media whose storage link is unlinked");
assert.match(contentPublisher, /isApprovedZikrOwnedMedia\(metadata\)/,
  "scheduled video publication must use the canonical ZIKR-owned media predicate, on either host");
assert.match(contentPublisher, /assertPublishedMediaIsReleaseBacked\(\{/,
  "scheduled video publication must refuse a release master published beside a Cloudinary poster");
// The revalidation itself moved into videoEligibilityFailures when the refusal vocabulary did, so the
// assertion follows it rather than the spelling that used to sit in the publisher: the publisher hands
// the source-bound snapshot over, and the gate refuses on it in its own words. Both halves are asserted
// because either one alone can be true while the video publishes without its approval being checked.
assert.match(contentPublisher, /approval:\s*\{\s*approved:\s*approval\.approved,\s*reason:\s*approval\.reason,\s*missingChecks:\s*approval\.missingChecks,\s*approvalStatus:\s*approval\.approvalStatus,/,
  "scheduled video publication must hand the source-bound approval snapshot to the eligibility gate");
assert.match(contentPublishRefusal, /if \(!input\.approval\.approved\)/,
  "the eligibility gate must refuse a video whose approval snapshot is not approved");

assert.match(studioClient, /redirectToAdminStepUp/);
assert.match(studioClient, /payload\.error === ["']step_up_required["'][\s\S]*?redirectToAdminStepUp\(payload\.nextPath\)/);
assert.match(templateClient, /payload\.error === ["']step_up_required["'][\s\S]*?redirectToAdminStepUp\(payload\.nextPath\)/);
assert.match(uploadField, /presignData\.error === ["']step_up_required["'][\s\S]*?redirectToAdminStepUp\(presignData\.nextPath\)/);

assert.match(videoFactoryVerifier, /p_expected_request_updated_at/);
assert.match(videoFactoryVerifier, /p_expected_catalog_updated_at/);
assert.doesNotMatch(videoFactoryVerifier, /metadata->>videoGenerationRequestId=eq\./,
  "the atomic approval RPC replaces the former PostgREST catalog compare-and-set filter");

const verifierRun = spawnSync(process.execPath, ["scripts/verify-admin-video-factory.mjs"], { encoding: "utf8" });
assert.match(videoFactoryVerifier, /p_expected_request_updated_at/);
assert.match(videoFactoryVerifier, /p_expected_catalog_updated_at/);
assert.doesNotMatch(videoFactoryVerifier, /metadata->>videoGenerationRequestId=eq\./,
  "the atomic approval RPC replaces the former PostgREST catalog compare-and-set filter");

assert.equal(
  verifierRun.status,
  0,
  `Admin Video Factory verification must accept the step-up-protected create and narration-upload routes.\\n${verifierRun.stdout}\\n${verifierRun.stderr}`,
);

const pendingInventoryStart = videoAutomation.indexOf("export async function getPendingVideoRequests");
const claimStart = videoAutomation.indexOf("/** Optimistic queue claim.", pendingInventoryStart);
const pendingInventory = videoAutomation.slice(pendingInventoryStart, claimStart);
assert.match(pendingInventory, /if \(!Array\.isArray\(rows\)\)/);
assert.match(pendingInventory, /throw error;/);

const allInventoryStart = videoAutomation.indexOf("export async function getAllVideoRequests");
const updateStart = videoAutomation.indexOf("export async function updateVideoRequestStatus", allInventoryStart);
const allInventory = videoAutomation.slice(allInventoryStart, updateStart);
assert.match(allInventory, /if \(!Array\.isArray\(rows\)\)/);
assert.match(allInventory, /throw error;/);

const updateStatusStart = videoAutomation.indexOf("export async function updateVideoRequestStatus");
const metadataStart = videoAutomation.indexOf("export function generateYoutubeMetadata", updateStatusStart);
const updateStatus = videoAutomation.slice(updateStatusStart, metadataStart);
assert.match(updateStatus, /if \(!Array\.isArray\(existingContentRows\)\)/);
assert.match(updateStatus, /if \(!Array\.isArray\(updated\)\)/);
assert.match(updateStatus, /throw error;/);

console.log("Admin video generation, retry step-up, and queue-read failure contracts passed.");
