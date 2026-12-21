import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { inspectVideoQueueItemApproval } from "../../src/features/videos/services/video-publish-approval";

const requestBase = {
  status: "completed",
  category: "quran",
  video_url: "https://res.cloudinary.com/x/video/upload/v1/auto-q.mp4",
  source_hash: "source-hash-1",
  content_hash: "content-hash-1",
  template_version: "2026.1",
};

const override = {
  approved: true,
  approvedBy: "admin-owner-1",
  approvedByRole: "admin",
  approvedAt: "2026-12-02T00:20:00.000Z",
  reason: "reviewed the file myself",
  skippedChecks: ["rightsReviewed"],
};

function inspect(content: Record<string, unknown>) {
  return inspectVideoQueueItemApproval({
    contentType: "quran_video",
    contentId: "99fce204-0419-4764-af17-8e9b3e5f40a9",
    queuedVideoUrl: requestBase.video_url,
    request: { ...requestBase, content: { audience: "general", ...content } } as never,
  });
}

// The owner's own press approves the item even when the automated review is incomplete.
const approved = inspect({ ownerApprovalOverride: override });
assert.equal(approved.approved, true);
assert.equal(approved.approvalStatus, "owner_override");
assert.deepEqual(approved.missingChecks, []);

// Kids content the owner approved: the override settles it, the record stays visible.
const kids = inspect({ audience: "kids", kidsVideoQaStatus: "failed", ownerApprovalOverride: override });
assert.equal(kids.approved, true);

// Without the record nothing changes: the automated gate still blocks.
const withoutOverride = inspect({ qualityReview: {} });
assert.equal(withoutOverride.approved, false);
assert.ok(withoutOverride.missingChecks.length > 0);

// A half-written record never counts as an owner approval.
for (const broken of [
  { ...override, approved: false },
  { ...override, approvedBy: "  " },
  { ...override, approvedAt: "" },
  { ...override, reason: "" },
]) {
  const result = inspect({ ownerApprovalOverride: broken });
  assert.equal(result.approved, false, "malformed owner override must not approve");
}

// The admin action is owner-only, needs an explicit confirm and a reason, and is audited.
const route = stripComments(readFileSync("src/app/api/admin/video-generation/route.ts", "utf8"));
assert.match(route, /action === 'owner_approve'/);
assert.match(route, /ownerAuth\.profile\.role !== 'admin' && ownerAuth\.profile\.role !== 'super_admin'/);
assert.match(route, /body\.confirm !== true/);
assert.match(route, /ownerReason\.length < 3/);
assert.match(route, /video_generation\.owner_override_approval/);
assert.match(route, /admin_approve_video_generation_request/);

console.log("video-owner-approval-override: ok");
