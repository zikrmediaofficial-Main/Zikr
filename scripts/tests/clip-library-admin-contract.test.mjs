import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// Comments stripped: these assertions are about what the route, the panel and the sidebar DO. Read
// raw, a comment that names a guard satisfies the assertion that the guard is there, which is how a
// test passes over code that no longer has it. Caught by
// scripts/tests/source-text-guards-strip-comments.test.mjs on 2026-12-21, after this file landed.
const read = (path) => stripComments(readFileSync(new URL(path, import.meta.url), "utf8"));
const route = read("../../src/app/api/admin/video-clips/route.ts");
const page = read("../../src/features/admin/components/video-clips-panel.tsx");
const client = read("../../src/features/admin/video-studio/components/admin-video-clips-client.tsx");
const navigation = read("../../src/features/admin/config/navigation.ts");
const layout = read("../../src/features/admin/config/navigation-layout.ts");

assert.ok(route.includes("requireAdminApi('video.manage')"), "GET must require video.manage");
assert.ok(route.includes("requireAdminStepUpApi('video.manage'"), "writes must require step-up MFA");
assert.ok(client.includes("redirectToAdminStepUp(data.nextPath)"), "admin writes must complete the Step-Up flow when required");
assert.ok(route.includes("readBoundedJsonBody(request, MAX_BODY_BYTES)"), "JSON payload must be size-bounded");
assert.ok(route.includes("validateClipRow(candidate)"), "clip metadata must pass shared Cloudinary/rights validation");
assert.ok(route.includes("status: registration.status") && route.includes("clipRegistrationDecision(sourceKind, reviewer)"),
  "registration must decide the status from provenance, never approve external footage");
const provenance = stripComments(readFileSync("src/features/videos/providers/clip-provenance.ts", "utf8"));
const ownProvenanceLine = provenance.split("\n").find((line) => line.includes("OWN_PROVENANCE_SOURCE_KINDS = new Set")) || "";
assert.ok(ownProvenanceLine.includes('"flow_manual"') && ownProvenanceLine.includes('"owned_original"') &&
  !ownProvenanceLine.includes("stock_licensed") && !ownProvenanceLine.includes("other_documented"),
  "only footage the project produces or owns may auto-approve");
assert.ok(provenance.includes("status: \"approved\"") && provenance.includes("status: \"pending\""),
  "own-provenance clips register approved; externally sourced clips register pending");
assert.ok(route.includes("statusFilter = '&status=eq.pending'"), "approval must be a compare-and-set from pending");
assert.ok(route.includes("rights_reviewer: approvalReviewer") && route.includes("rights_reviewed_at: approvalReviewedAt"), "the actual approving admin and review time must replace the pending uploader placeholder");
assert.ok(route.includes("rightsReviewer: approvalReviewer") && route.includes("rightsReviewedAt: approvalReviewedAt"), "the admin audit record must carry the same approving identity and timestamp");
assert.ok(route.includes("statusFilter = '&status=in.(pending,approved)'"), "retirement must be conditional");
assert.ok(route.includes("recordAdminAuditEvent"), "mutations must be audited");
assert.ok(route.includes("audioMuted !== true"), "the source clip must be explicitly confirmed muted");
assert.ok(!route.includes("formData()") && !route.includes("readBoundedRequestBytes"), "this route must store metadata only, not accept binary uploads");
// The page renders on the area's read permission; every clip write still asks for video.manage with a
// step-up factor, asserted on the route above. A reader may look at the library and cannot change it.
assert.ok(page.includes("requireAdminPermission('video.read')"), "page must render on video.read");
assert.ok(client.includes("/api/admin/video-clips"), "admin UI must use the guarded metadata API");
assert.ok(client.includes("updateClip(clip.id, \"approve\")") && client.includes("updateClip(clip.id, \"retire\")"), "admin UI must expose review and retirement actions");
// The clip shelf is the second tab of the video libraries page: one door in the sidebar, three rooms.
const libraryPage = read("../../src/app/(ar)/admin/video/library/page.tsx");
assert.ok(navigation.includes('href: "/admin/video/library"'), "video libraries must be registered in admin navigation");
assert.ok(layout.includes('"/admin/video/library"'), "video libraries must be placed in the video sidebar");
assert.ok(libraryPage.includes('key: "clips"') && libraryPage.includes("<VideoClipsPanel />"),
  "the clips shelf must be a tab of the video libraries page");
assert.ok(read("../../src/app/(ar)/admin/video/clips/page.tsx").includes('redirect("/admin/video/library?tab=clips")'),
  "the old clips address must keep working as a redirect");
const migration = read("../../supabase/migrations/20261128120000_video_clip_library.sql");
assert.ok(migration.includes("video_clip_library_cloudinary_public_id_uidx"), "one Cloudinary asset must not be registered more than once");
assert.ok(migration.includes("enable row level security"), "clip table must enable RLS");
assert.ok(migration.includes("revoke all on table public.video_clip_library from public, anon, authenticated"), "client roles must have no table privileges");
assert.ok(migration.includes("grant select, insert, update on table public.video_clip_library to service_role"), "only worker service role gets required table access");
assert.ok(migration.includes("mark_video_clip_library_used"), "clip usage counter must have an atomic RPC");
assert.ok(migration.includes("grant execute on function public.mark_video_clip_library_used(uuid) to service_role"), "clip usage RPC must be service-role-only");

console.log("Clip library admin contract passed: step-up, bounded input, provenance-based registration status, CAS approval, audit, Cloudinary checks, navigation and schema separation.");

// The error classifier must say WHAT is missing. It used to test the message against a regex that included
// the table's own name, so a missing column (PGRST204) was answered with "the table is not enabled" while the
// same route's GET was serving rows from that table. Two predicates, two messages.
assert.ok(route.includes("function missingClipColumn("), "a missing column must be classified separately from a missing table");
assert.ok(route.includes("Could not find the '([^']+)' column"), "PGRST204 must be parsed for the column name");
assert.ok(route.includes("PGRST204"), "the PostgREST column code must be recognised");
assert.ok(route.includes("PGRST205"), "the PostgREST missing-table code must be recognised");
assert.ok(route.includes("missingColumnResponse("), "a missing column must answer with its own message");
assert.ok(!/isMissingClipTable[\s\S]{0,120}video_clip_library\|PGRST205/.test(route),
  "the table classifier must not treat the table's own name as proof that the table is missing");
assert.ok(route.indexOf("missingClipColumn(error)") < route.indexOf("isMissingClipTable(error)"),
  "a missing column must be checked before a missing table");
