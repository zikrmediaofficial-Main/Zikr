import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
const migration = readFileSync("supabase/migrations/20261218140000_video_request_needs_source_status.sql", "utf8");
assert.match(migration, /check \(status in \([^)]*'needs_source'\)\)/, "the status check allows needs_source");
const route = readFileSync("src/app/api/admin/videos/route.ts", "utf8");
assert.match(route, /value: 'needs_source'/, "the API counts it");
assert.match(route, /failed: failedCount \+ cancelledCount \+ needsSourceCount/, "it counts with needs review, not with open work");
assert.match(route, /open: Math\.max\(0, total - completedCount - failedCount - cancelledCount - needsSourceCount\)/, "and it is excluded from in-progress");
const panel = readFileSync("src/features/admin/video-studio/components/saved-videos-panel.tsx", "utf8");
assert.match(panel, /needs_source: \{ label: "بحاجة إلى مصدر"/, "the panel has words for it");
assert.match(panel, /statuses: \["failed", "cancelled", "needs_source"\]/, "and the needs-review filter includes it");

console.log("Video request rejection contracts passed.");
