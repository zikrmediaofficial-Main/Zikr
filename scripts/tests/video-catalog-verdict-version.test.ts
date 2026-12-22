import assert from "node:assert/strict";

import { canAttemptSocialPlatform } from "../../src/features/social/services/platform-availability";
import { VIDEO_CATALOG_PUBLICATION_GATE_VERSION, videoCatalogVerdictIsStale } from "../../src/features/social/services/video-catalog-verdict";

// The three rows from 2026-12-21: queued, no error, and a blocked verdict written by the gate that
// compared master URLs as strings. #1763 changed that gate; nothing re-judged them, because the only
// thing that ever re-judges a verdict is the film changing. They sat dead and nothing could say so.
const blockedByAnOlderGate = {
  videoCatalogApprovalBlocked: true,
  videoCatalogApprovalReason: "The catalog's master URL does not match the queued source media.",
};

const attempt = (metadata: Parameters<typeof canAttemptSocialPlatform>[0]["metadata"]) => canAttemptSocialPlatform({
  platform: "youtube",
  enabledPlatforms: ["youtube"],
  metadata,
  maxAttempts: 3,
});

assert.equal(videoCatalogVerdictIsStale(blockedByAnOlderGate), true, "a verdict with no recorded gate version is stale");
assert.equal(
  videoCatalogVerdictIsStale({ ...blockedByAnOlderGate, videoCatalogApprovalGateVersion: VIDEO_CATALOG_PUBLICATION_GATE_VERSION }),
  false,
  "a verdict from the running gate is current",
);
assert.equal(videoCatalogVerdictIsStale({}), false, "a row with no verdict is not stale, it is unjudged");

assert.equal(attempt(blockedByAnOlderGate), true, "a stale verdict makes the row a candidate again, so the gate re-judges it");
assert.equal(
  attempt({ ...blockedByAnOlderGate, videoCatalogApprovalGateVersion: VIDEO_CATALOG_PUBLICATION_GATE_VERSION }),
  false,
  "a verdict from the running gate still keeps the row out of the claim",
);
assert.equal(
  attempt({ videoCatalogApprovalBlocked: false, videoCatalogApprovalGateVersion: VIDEO_CATALOG_PUBLICATION_GATE_VERSION }),
  true,
  "an unblocked row is attemptable, as before",
);
assert.equal(attempt({ sourceMediaMissing: true }), false, "a missing source still refuses regardless of any verdict");

console.log("video-catalog-verdict-version: ok (a verdict carries the gate that wrote it, and a newer gate re-judges it)");
