import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

/**
 * A row passed over by the claim must say why, and the boolean must not be able to disagree.
 *
 * On 2026-12-22 row 5e1e2445 was due at 04:30Z, stayed queued, and published at 06:32Z. In between,
 * the 06:15Z run printed `social row past due and still queued: 5e1e2445...` and, in the same run,
 * its claim selection took nothing - and nothing recorded why. The reason existed only as a
 * `return false` inside canAttemptSocialPlatform, and a boolean cannot be read after the fact.
 *
 * This pins the two things that make the reason reachable: the boolean is derived from the reason
 * function rather than duplicating it, and every path that drops a row reports the drop.
 */

const availability = stripComments(readFileSync("src/features/social/services/platform-availability.ts", "utf8"));
const selection = stripComments(readFileSync("src/features/social/services/social-queue-selection.ts", "utf8"));
const publishing = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
const worker = stripComments(readFileSync("scripts/jobs/social-publishing.ts", "utf8"));

// The boolean is the reason, or null. If they were written twice they would drift, and the drift
// would be invisible: the same row allowed by one and refused by the other.
assert.ok(
  availability.includes("export function explainSocialPlatformAttempt("),
  "platform-availability.ts must export explainSocialPlatformAttempt: the claim path needs the reason, not only the verdict",
);
assert.ok(
  /canAttemptSocialPlatform\(input:[\s\S]{0,400}?return explainSocialPlatformAttempt\(input\) === null;/.test(availability),
  "canAttemptSocialPlatform must return explainSocialPlatformAttempt(input) === null, so the verdict and the reason are one judgement",
);

// Every drop path reports. These are the reasons a row can be passed over, and each one used to be
// a bare `continue`.
for (const reason of [
  "source_media_missing",
  "no_attemptable_platform",
  // "video_not_approved" left this list on 2026-12-27 with the content gates: selection no longer
  // passes a video over for want of an approval, so it has no reason to report.
  "batch_full",
  "limit_zero",
]) {
  assert.ok(
    selection.includes(`reason: "${reason}"`),
    `social-queue-selection.ts must report "${reason}" when it passes a row over: a row dropped without a reason is the case nobody could explain`,
  );
}
assert.ok(
  selection.includes("onReject?"),
  "selectEligibleSocialPublishItems must accept an onReject callback, or the reasons have nowhere to go",
);

// The callback is threaded from the worker to the selection, so a caller cannot drop it silently.
assert.ok(
  publishing.includes("onReject?: (entry: { id: string; reason: string; detail?: string }) => void"),
  "getPendingSocialPublishItems and claimPendingSocialPublishItems must accept onReject and pass it to the selection",
);


// And the worker writes it down in a form a person reads.
//
// Asserted as a property, not as a spelling. This used to match one exact concatenation, so when the
// line gained a `::warning::` prefix to become an annotation the guard failed while the behaviour it
// defends was intact and better: a line per passed-over row, carrying the id and the reason, now
// findable from the public API. A check pinned to a spelling reports on the spelling.
//
// What it holds instead: inside the claim call, a log line carries the row id and the reason, and it
// is emitted as an annotation. It still fails if a row is passed over with no line at all, or if the
// id or the reason drops out of it - those are the properties, and the wording is free.
const claimCallback = worker.match(/claimPendingSocialPublishItems\([\s\S]{0,700}?\)\s*[;,]?\s*\}/);
assert.ok(claimCallback, "the worker must call claimPendingSocialPublishItems with a callback");
const rejectionLine = claimCallback[0].match(/console\.log\(([\s\S]{0,400}?)\);/);
assert.ok(rejectionLine, "the claim callback must log a line for a passed-over row, or the reason is recorded nowhere");
const logged = rejectionLine[1];
assert.ok(logged.includes("entry.id"), "the passed-over row's line must carry its id, or nobody can find the row");
assert.ok(logged.includes("entry.reason"), "the passed-over row's line must carry the reason, or the line explains nothing");
assert.ok(
  /::(?:warning|notice|error)::/.test(logged),
  "the passed-over row's line must be a workflow annotation, or it is only visible in a step log that answers 403 signed out",
);

// The same shape, elsewhere in this file: two assertions that pinned exact source text with exact
// whitespace. They are tolerant of reformatting now, because a guard that breaks when a line is
// rewrapped is testing the formatter.
assert.match(
  publishing,
  /getPendingSocialPublishItems\(\s*limit,\s*enabledPlatforms,\s*onReject\s*\)/,
  "claimPendingSocialPublishItems must forward onReject to getPendingSocialPublishItems, or the logger never sees a reason",
);
assert.match(
  publishing,
  /onReject,\s*\}\);\s*$/m,
  "the final selection must be given onReject; the probe call inside hasEnoughCandidates must not be, or every row is reported twice",
);

console.log("Social claim reason contract passed: the verdict is derived from the reason, every drop path reports, and the worker writes the reason down.");
