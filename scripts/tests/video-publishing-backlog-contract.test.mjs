import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const worker = readFileSync(new URL("../jobs/social-publishing.ts", import.meta.url), "utf8");
const rebalanceAt = worker.indexOf("await rebalanceDueVideoPublishBacklog()");
const claimAt = worker.indexOf("claimPendingSocialPublishItems(limit");
assert.ok(rebalanceAt >= 0 && claimAt > rebalanceAt, "Backlog must be scheduled before the publisher claims rows.");
assert.ok(worker.includes("content_type=like.*_video"));
assert.ok(worker.includes("status=in.(queued,partial,processing,published)"));
assert.ok(worker.includes("scheduled_at: nextScheduledAt"));
assert.ok(worker.includes("metadata&order=created_at.asc,id.asc&limit=1000"), "Backlog balancing must inspect per-platform publication results.");
assert.ok(worker.includes("if ((rows ?? []).length >= 1000)"), "Backlog balancing must fail closed when the slot inventory may be truncated.");
assert.ok(worker.includes("function completedVideoPublishPlatforms"), "Confirmed remote IDs must be converted into completed target platforms.");
// Existing queue rows must preserve per-platform completion state, and the derivation must be the
// one place that decides what "published" means: it is handed the row id so a platform recorded as
// published without a remote id is reported on that row instead of being re-uploaded next pass.
assert.match(
  worker,
  /completed_platforms:\s*completedVideoPublishPlatforms\(row\.metadata,\s*row\.id\)/,
  "Existing queue rows must preserve per-platform completion state, and the row id must reach the derivation so a missing remote id is reported on its row.",
);
assert.ok(
  !/completedVideoPublishPlatforms\(row\.metadata\)/.test(worker),
  "No call may drop the row id: the missing-remote-id report is per row, and a call without one cannot name it.",
);
assert.ok(
  worker.includes("return publishedPlatforms(row)"),
  "The derivation must delegate to the film publish guard rather than keep a second opinion on what counts as published.",
);
assert.ok(worker.includes("targetPlatforms: (row.target_platforms ?? []).filter((platform) => !(row.completed_platforms ?? []).includes(platform))"), "Rescheduling must only allocate capacity for targets that still need delivery.");
assert.ok(worker.includes('Prefer: "return=representation"'));
assert.ok(worker.includes("backlogScheduleBlocked: true"), "Worker must fail closed when backlog scheduling fails.");
const generationWorker = readFileSync(new URL("../jobs/template-video-automation.ts", import.meta.url), "utf8");
assert.ok(generationWorker.includes("resolveWorkerDailyTarget(process.env.DAILY_VIDEO_TARGET)"));
assert.ok(generationWorker.includes("async function loadTemplateSelectionCatalog(now: Date)"), "Automation must load active immutable Template Studio versions before creating requests.");
// The promo campaign seeding these three assertions described was removed on 19 Dec 2026: a promo is
// rendered from the library, so the worker seeds no promotional request and has no promo capacity to
// reserve. The quota it shares with the other short-form types is still the ceiling, and it is still
// read before anything is inserted.
assert.ok(generationWorker.includes("const alreadySeededToday = dailyQuota.reservedCount;"));
assert.ok(generationWorker.includes("const remainingRunBatch = batchSize;"));
assert.ok(generationWorker.includes("Math.min(3, remainingRunBatch, remainingDailyQuota, urgent ? remainingDailyQuota : pacedAllowance)"));
assert.ok(generationWorker.indexOf("const dailyQuota = calculateDailyVideoQuotaState(todaysRows)") < generationWorker.indexOf("const remainingRunBatch = batchSize;"), "The daily quota must be read before a batch decides how much of it to use.");
assert.ok(!generationWorker.includes("seedWeeklyPromotionalVideoRequests"), "the worker must not seed a promotional request from a concept set");
assert.ok(generationWorker.includes("Run Now bypasses time-of-day pacing only. It never bypasses the daily quota."));
console.log("Video publishing backlog contract tests passed.");
