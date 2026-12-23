/**
 * A handmade film is not a render request.
 *
 * On 2026-12-20 the 04:14Z worker run processed six rows and completed none. All six were films
 * placed by hand: five carry `content.placement: "manual"`, the sixth `content.handmade: true`,
 * and every one already had its film URL. A P08 revalidation pass had refused each film and put
 * the row back to pending, the worker claimed it, found no narration to render, and refused it
 * three times. Four of them landed terminal as «فشل» with a message about a narration length that
 * none of them has.
 *
 * Three things this file pins down:
 *   1. the predicate that tells a placement row from a render request;
 *   2. the claim refuses one even when its status and timestamps would otherwise allow it;
 *   3. the P08 pass records `needs_replacement` on it instead of putting it back in the queue, and
 *      every surface that shows a status knows the word.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import test from "node:test";

import {
  buildVideoRequestClaimFilter,
  isPlacementOnlyRequest,
} from "../../src/features/videos/services/video-queue-claim";

const read = (path: string) => stripComments(readFileSync(path, "utf8"));

// --- the predicate ---

test("a manual placement row is not a render request", () => {
  assert.equal(isPlacementOnlyRequest({ content: { placement: "manual", durationSeconds: 285 } }), true);
  assert.equal(isPlacementOnlyRequest({ content: { handmade: true, filmFile: "badr-episode-v3-peak.mp4" } }), true);
});

test("a real generation request is claimable", () => {
  assert.equal(isPlacementOnlyRequest({ content: { automationKey: "quran-khatmah:15:30", sourceId: "quran:110:1-2" } }), false);
  assert.equal(isPlacementOnlyRequest({ content: { placement: "auto" } }), false);
  assert.equal(isPlacementOnlyRequest({ content: { handmade: false } }), false);
  assert.equal(isPlacementOnlyRequest({ content: {} }), false);
});

test("content that is missing or not an object is not treated as a placement", () => {
  // The default matters: a row with no content must stay claimable, or the guard would quietly
  // stop the queue instead of protecting it.
  assert.equal(isPlacementOnlyRequest(null), false);
  assert.equal(isPlacementOnlyRequest({}), false);
  assert.equal(isPlacementOnlyRequest({ content: null }), false);
  assert.equal(isPlacementOnlyRequest({ content: "manual" }), false);
  assert.equal(isPlacementOnlyRequest({ content: ["manual"] }), false);
});

// --- the claim ---

test("the claim filter refuses a placement row that is otherwise claimable", () => {
  const now = "2026-12-20T04:14:32.000Z";
  const claimable = {
    id: "27ba928e-666b-45d9-9c62-a2e11979ccd9",
    status: "pending",
    updated_at: "2026-12-20T03:31:00.000Z",
    next_retry_at: null,
  };
  assert.ok(buildVideoRequestClaimFilter(claimable, now), "the same row without placement content is claimable");
  assert.equal(
    buildVideoRequestClaimFilter({ ...claimable, content: { placement: "manual" } }, now),
    null,
    "a manual placement is never claimable",
  );
  assert.equal(
    buildVideoRequestClaimFilter({ ...claimable, content: { handmade: true } }, now),
    null,
    "a handmade film is never claimable",
  );
});

test("the queue read drops placement rows before the claim loop", () => {
  const job = read("scripts/jobs/template-video-automation.ts");
  // The filter and the slice are separate statements now: the published-film guard (#1555) splits
  // the pool between them, so the placement filter no longer carries the slice on the same line.
  // Assert both halves of the rule instead of one exact line shape.
  assert.match(
    job,
    /rows = rows\.filter\(\(request\) => !isPlacementOnlyRequest\(request\)\);/,
    "the candidate list is filtered, not just the claim",
  );
  assert.match(
    job,
    /rows = poolSplit\.claimable\.slice\(0, candidateLimit\);/,
    "and the surviving pool is sliced to the candidate limit after the published-film split",
  );
  assert.match(job, /const readLimit = candidateLimit \* 4;/, "the read is widened so placement rows cannot crowd real requests out");
  assert.match(job, /skipped \$\{placementRows\} placement row\(s\)/, "the skip is logged rather than silent");
});

// --- the P08 pass ---

test("a placement row that fails P08 gets its own terminal state, not pending", () => {
  const job = read("scripts/jobs/template-video-automation.ts");
  const guard = job.indexOf("if (isPlacementOnlyRequest(row)) {");
  const requeue = job.indexOf("const requeuedRows = await supabaseServerAdminRequest");
  assert.ok(guard > 0, "the revalidation pass checks the row kind");
  assert.ok(requeue > guard, "and the check comes before the requeue it is meant to prevent");
  const branch = job.slice(guard, requeue);
  assert.match(branch, /status: "needs_replacement"/, "the state names the gap");
  assert.match(branch, /error_details: message\.slice\(0, 2000\)/, "and the failing criterion is written on the row");
  assert.doesNotMatch(branch, /status: "pending"/, "the row never goes back into the render queue");
  assert.match(
    job.slice(requeue),
    /error_message: "إعادة رندر: الفحص الفني P08 رفض الملف المنشور سابقًا."/,
    "a row that is not a placement still takes the old route",
  );
});

// --- every surface that shows a status knows the word ---

test("needs_replacement is named on every surface a status reaches", () => {
  const surfaces: Array<[string, RegExp]> = [
    ["src/lib/types/video.ts", /'needs_replacement'/],
    ["src/app/(ar)/admin/queues/page.tsx", /needs_replacement: "بحاجة إلى استبدال الفيلم"/],
    ["src/app/api/admin/videos/route.ts", /value: 'needs_replacement'/],
    ["src/features/admin/video-requests/components/admin-video-requests-client.tsx", /needs_replacement: "بحاجة إلى استبدال الفيلم"/],
    ["src/features/admin/video-studio/components/saved-videos-panel.tsx", /needs_replacement: \{ label: "بحاجة إلى استبدال الفيلم"/],
    ["supabase/migrations/20261220120000_video_request_needs_replacement_status.sql", /'needs_replacement'\)/],
  ];
  for (const [path, pattern] of surfaces) {
    assert.match(read(path), pattern, path + " does not name needs_replacement");
  }
});

test("an accepted film is not screened again", () => {
  const job = read("scripts/jobs/template-video-automation.ts");
  const query = job.slice(job.indexOf("export async function revalidateLegacyRendersWithP08"), job.indexOf("let checked = 0;"));
  assert.match(query, /content->ownerAcceptance=is\.null/, "a row the owner accepted is skipped");
  assert.match(query, /content->p08Refusal=is\.null/, "and so is a row that already records a refusal");
});

test("the studio panel and the requests page both file it under review, not open", () => {
  const panel = read("src/features/admin/video-studio/components/saved-videos-panel.tsx");
  assert.match(panel, /id: "failed", label: "تحتاج مراجعة", statuses: \["failed", "cancelled", "needs_source", "needs_replacement"\]/);
  const client = read("src/features/admin/video-requests/components/admin-video-requests-client.tsx");
  assert.match(client, /r\.status === "needs_replacement"\)\.length/, "it is counted");
  assert.match(client, /\|\| r\.status === "needs_replacement"\)\.length/, "and it counts as review");
});
