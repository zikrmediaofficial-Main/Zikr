import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { buildVideoApprovalHoldMetadata } from "../../src/features/videos/services/video-publish-approval";

// A video row the publisher skips for approval used to be indistinguishable from one that never ran: the
// scan checks approval before selecting, so the row was never claimed and nothing was ever written on it.
// The hold is a note on the row, not a gate - the scan re-checks approval every tick, so the row comes back
// by itself once the approval exists.

const held = buildVideoApprovalHoldMetadata({
  metadata: { automationKey: "abc:social-video" },
  reason: "Video held: the file on this row has not been approved for publishing yet.",
  at: "2026-12-14T09:55:00.000Z",
});
assert.ok(held, "a hold with a reason and a timestamp is written");
assert.equal(held?.approvalBlocked, true);
assert.equal(held?.approvalBlockedAt, "2026-12-14T09:55:00.000Z");
assert.match(String(held?.approvalBlockedReason), /not been approved/);
assert.equal(held?.automationKey, "abc:social-video", "the rest of the metadata survives");

// Refusals: no reason, bad timestamp. A hold nobody can explain is not a record.
assert.equal(buildVideoApprovalHoldMetadata({ metadata: null, reason: "  ", at: "2026-12-14T09:55:00.000Z" }), null);
assert.equal(buildVideoApprovalHoldMetadata({ metadata: null, reason: "سبب", at: "not-a-date" }), null);
// A row with no metadata at all still gets a hold rather than a throw.
assert.equal(buildVideoApprovalHoldMetadata({ metadata: null, reason: "سبب", at: "2026-12-14T09:55:00.000Z" })?.approvalBlocked, true);

// The hold must not fence the row out of the claim path. The scan selects on status and due time only; if it
// ever filtered on this flag, a held row would need a hand to clear it and an approval would not bring it back.
const worker = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
const scan = worker.slice(worker.indexOf("async function getPendingSocialPublishItems"), worker.indexOf("export async function markVideoApprovalHolds"));
assert.ok(scan.length > 0, "the claim scan is where the note must not become a gate");
assert.ok(!/approvalBlocked/.test(scan), "the claim scan does not filter on the hold flag, so an approved row comes back on its own");

// And the pass that writes the note is called before anything is claimed.
const job = stripComments(readFileSync("scripts/jobs/social-publishing.ts", "utf8"));
const queue = job.slice(job.indexOf("export async function processSocialPublishQueue"));
assert.match(queue, /markVideoApprovalHolds\(/, "the publisher writes the hold before it claims");
assert.ok(queue.indexOf("markVideoApprovalHolds(") < queue.indexOf("claimPendingSocialPublishItems("), "and before the claim, not after");

console.log("video approval hold: the reason is written on the row, and the row is not fenced out");
