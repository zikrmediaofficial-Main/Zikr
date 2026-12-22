import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { classifyRequestRejection } from "../../src/features/videos/services/video-request-rejection";

// A missing source is a property of the row, not a transient failure. On 18 December a
// story request with no published source was attempted three times over two hours and
// landed as «فاشل» with "Template generation failed" on the panel - three wasted renders,
// and a system-fault label on something a person could fix in a minute.
const missing = classifyRequestRejection("story video rejected: a selected, published source is required.", {
  title: "أنبياء الله | يونس عليه السلام — النداء في الظلمات",
});
assert.equal(missing.terminal, true, "a missing source is terminal");
assert.equal(missing.status, "needs_source", "it gets its own state, not failed");
assert.match(missing.summary ?? "", /أنبياء الله \| يونس عليه السلام/, "the summary names the request");
assert.match(missing.summary ?? "", /مصدر منشور/, "the summary says what is missing");
assert.match(missing.summary ?? "", /مكتبة المصادر/, "the summary says where to fix it");

const unpublished = classifyRequestRejection(
  "quran video rejected: source is missing, unpublished, unreferenced, or has no recorded grade.",
);
assert.equal(unpublished.terminal, true, "an unpublished source is terminal too");
assert.equal(unpublished.status, "needs_source");
assert.match(unpublished.summary ?? "", /مصدر منشور/, "the summary is still useful without a title");

// Everything else keeps the old behaviour: retry, then failed. A render that timed out
// may well succeed on the next attempt, and turning that into a terminal state would
// strand requests that a retry would have fixed.
for (const transient of [
  "Template generation failed",
  "videos.list failed (HTTP 503)",
  "The operation timed out after 25000ms",
  "Storyboard duration must be between 1 and 135 seconds.",
]) {
  const verdict = classifyRequestRejection(transient);
  assert.equal(verdict.terminal, false, `"${transient}" must stay retryable`);
  assert.equal(verdict.status, null, `"${transient}" must not claim a state of its own`);
  assert.equal(verdict.summary, null, `"${transient}" must not overwrite the panel's wording`);
}

// The worker has to use the verdict for the state, and stop hardcoding "Template generation
// failed" as the message: that sentence is what hid the real reason for two hours.
const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
assert.ok(worker.includes("classifyRequestRejection(message, { title: request.title })"), "the worker classifies the rejection");
assert.ok(
  worker.includes('const terminalStatus = verdict.status ?? (attempts >= engineConfig().maxRetries ? "failed" : "retry_wait")'),
  "a terminal verdict wins over the attempt count",
);
assert.ok(worker.includes("error_message: verdict.summary ?? \"Template generation failed\""), "the panel shows the verdict's sentence when there is one");

// The state has to exist in the database, the API's counts and the panel, or the row is
// written into a state nothing displays.
const migration = readFileSync("supabase/migrations/20261218200000_video_request_needs_source_status.sql", "utf8");
assert.match(migration, /check \(status in \([^)]*'needs_source'\)\)/, "the status check allows needs_source");
const route = readFileSync("src/app/api/admin/videos/route.ts", "utf8");
assert.match(route, /value: 'needs_source'/, "the API counts it");
assert.match(route, /failed: failedCount \+ cancelledCount \+ needsSourceCount/, "it counts with needs review, not with open work");
assert.match(route, /open: Math\.max\(0, total - completedCount - failedCount - cancelledCount - needsSourceCount - needsReplacementCount\)/, "and it is excluded from in-progress");
const panel = readFileSync("src/features/admin/video-studio/components/saved-videos-panel.tsx", "utf8");
assert.match(panel, /needs_source: \{ label: "بحاجة إلى مصدر"/, "the panel has words for it");
assert.match(panel, /statuses: \["failed", "cancelled", "needs_source", "needs_replacement"\]/, "and the needs-review filter includes it");

console.log("Video request rejection contracts passed.");

// The fourth place the state has to exist, and the one nobody counted: the shared type.
// A migration can widen the column and the panel can have words for it, but if
// VideoGenerationRequest['status'] cannot express it, no TypeScript code can read the row.
// Raw on purpose: the note in the type file is documentation that is deliberately load-bearing,
// so this check reads it unstripped. Behaviour is asserted on the stripped copy.
const sharedTypeRaw = readFileSync("src/lib/types/video.ts", "utf8");
const sharedType = stripComments(readFileSync("src/lib/types/video.ts", "utf8"));
assert.match(
  sharedType,
  /status: 'pending' \| 'processing' \| 'completed' \| 'failed' \| 'retry_wait' \| 'cancelled' \| 'needs_source' \| 'needs_replacement';/,
  "the shared status union must include needs_source, or the column can be written but not read",
);

// Two other admin surfaces render video statuses with their own label maps. A state
// with no label there shows as a raw key, which is worse than a wrong word.
const queuesPage = readFileSync("src/app/(ar)/admin/queues/page.tsx", "utf8");
assert.match(queuesPage, /needs_source: "بحاجة إلى مصدر"/, "the queues page has words for it");
const requestsClient = readFileSync("src/features/admin/video-requests/components/admin-video-requests-client.tsx", "utf8");
assert.match(requestsClient, /needs_source: "بحاجة إلى مصدر"/, "the requests page has words for it");
assert.match(requestsClient, /type Status = [^;]*"needs_source"/, "and its own status type can express it");
assert.match(requestsClient, /needs_source: "border-amber-800 bg-amber-700 text-white"/, "with a badge that reads on the light card this page renders");
assert.match(requestsClient, /r\.status === "needs_source"/, "and it counts as needing review there too");

console.log("Needs-source state contracts passed.");

// The note in the type file is load-bearing: without it the next person adds a member,
// the compiler stays quiet, and a surface falls through to a default. Assert it exists
// and that it names the surfaces, so it is not tidied away as noise.
assert.match(sharedTypeRaw, /The compiler will not help you add a member here/, "the type carries the warning about non-exhaustive consumers");
for (const surface of ["saved-videos-panel.tsx", "/admin/queues", "/admin/video/requests", "app/api/admin/videos/route.ts"]) {
  assert.ok(sharedTypeRaw.includes(surface), `the note names ${surface} as a place to check`);
}
console.log("Status union warning contract passed.");
