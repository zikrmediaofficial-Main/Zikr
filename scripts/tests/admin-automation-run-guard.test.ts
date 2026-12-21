import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// The video automation run reads its batch size from admin_settings and passes it to
// the workflow as a real argument. That read used to swallow its error and fall back
// to 3, so a failed read started a run at a size nobody had configured: the only item
// on the audit list that acted on a wrong value instead of merely displaying one.
const source = stripComments(stripComments(readFileSync("src/app/(ar)/admin/system-actions.ts", "utf8")));

const action = source.slice(source.indexOf("export async function requestVideoAutomationRunAction"));
const batchRead = action.slice(action.indexOf("video_automation_batch_size"), action.indexOf("video_automation_enabled"));
const enabledRead = action.slice(action.indexOf("video_automation_enabled"), action.indexOf("video_automation_run_now"));

assert.ok(batchRead.length > 0 && enabledRead.length > 0, "both settings reads must still be in the action");

assert.ok(!batchRead.includes(".catch(() => [])"), "a failed batch-size read must not become an empty list");
assert.ok(batchRead.includes(".catch((error) =>"), "the batch-size read must handle its own failure");
assert.ok(batchRead.includes("throw new Error("), "a failed batch-size read must stop the action instead of picking a default");
assert.match(batchRead, /فلم يُطلب أي تشغيل/, "the refusal must say that no run was requested");
assert.match(batchRead, /console\.error\(/, "the failure must be logged with its cause");
assert.ok(
  batchRead.includes("Number(batchRows?.[0]?.value ?? 3)"),
  "the documented default of 3 may apply only when the read succeeded and no row is configured",
);

assert.ok(!enabledRead.includes(".catch(() => [])"), "a failed switch read must not become an empty list");
assert.ok(enabledRead.includes("throw new Error("), "a failed switch read must stop the action");

// The size that reaches the workflow is the size that was read, after clamping.
assert.match(action, /batch_size: String\(batchSize\)/, "the dispatched workflow must carry the resolved batch size");
assert.match(action, /Math\.min\(10, Math\.max\(1, rawBatch\)\)/, "the batch size must still be clamped to 1..10");
assert.match(
  action,
  /metadata: \{ requestedAt, batchSize,/,
  "the audit event must record the size the run actually used",
);

console.log("Admin automation run guard: a failed read refuses the run and says why.");
