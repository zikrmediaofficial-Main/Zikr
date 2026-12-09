import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");

const start = worker.indexOf("export async function revalidateLegacyRendersWithP08(");
assert.ok(start >= 0, "the worker must expose the pre-gate revalidation pass");
const end = worker.indexOf("export async function processTemplateVideoQueue(");
assert.ok(end > start, "the pass must be defined next to the queue processor");
const block = worker.slice(start, end);

assert.ok(
  block.includes("content->videoTechnicalQa=is.null"),
  "only rows with no verified P08 snapshot may be measured",
);
assert.ok(
  block.includes("createVideoTechnicalQaSnapshot(filePath, row.id, temp)"),
  "the stored file must be measured with the same P08 gate as a fresh render",
);
assert.ok(
  block.includes("&status=eq.completed&updated_at=eq."),
  "the snapshot write must be guarded by the row version it measured",
);
assert.ok(
  block.includes("social_publish_queue?content_id=eq."),
  "a render that already reached a platform must never be rendered again",
);
assert.ok(block.includes('status: "pending"'), "a genuinely rejected unpublished render is queued again");
assert.ok(!block.includes('status: "failed"'), "the pass must never bury a render in a terminal failure");

const call = worker.indexOf("await revalidateLegacyRendersWithP08(3)");
assert.ok(call > end, "the queue processor must run the pass");
const callBlock = worker.slice(Math.max(0, call - 500), call + 500);
assert.ok(callBlock.includes("catch (error)"), "a revalidation failure must never stop the render queue");

console.log("P08 pre-gate revalidation contract passed.");
