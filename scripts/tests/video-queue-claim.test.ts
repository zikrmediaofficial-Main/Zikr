import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { spawnSync } from "node:child_process";
import test from "node:test";

import {
  buildContentPublishQueueRecoveryFilter,
  buildProcessingVideoRequestLeaseFilter,
  buildUnpublishedVideoCatalogUpdateFilter,
  buildStaleVideoRequestRecoveryFilter,
  buildVideoRequestClaimFilter,
  buildVideoSocialQueueRecoveryClaimFilter,
  buildVideoSocialQueueRecoveryLeaseFilter,
  resolveClaimedLeaseVideoUrl,
  masterWriteNeedsContent,
  assertMasterWriteCarriesContent,
} from "../../src/features/videos/services/video-queue-claim";
import {
  createSerializedLeaseMutation,
  getVideoRequestLeaseHeartbeatIntervalMs,
  withVideoRequestLeaseHeartbeat,
} from "../../src/features/videos/services/video-lease-heartbeat";
import { isVideoPurgeLockResponseActive } from "../../src/features/videos/services/background-job-settings";
import { buildNextRowVersionUpdatedAt } from "../../src/lib/supabase/row-version";

const videoWorkerSource = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
const socialWorkerSource = stripComments(readFileSync("scripts/jobs/social-publishing.ts", "utf8"));
const backgroundJobsSource = stripComments(readFileSync("scripts/run-background-jobs.ts", "utf8"));
assert.match(videoWorkerSource, /resolveSocialPublishCutoff\(process\.env\.SOCIAL_PUBLISH_AFTER\)/);
assert.equal(
  (videoWorkerSource.match(/created_at=gte\.\$\{encodeURIComponent\(publishAfter\)\}/g) ?? []).length,
  3,
  "every pending, stale, and retry-wait social handoff recovery scan must honor the post-launch source cutoff",
);
assert.match(videoWorkerSource, /buildVideoSocialQueueRecoveryClaimFilter\(request, staleBefore, publishAfter\)/);

const now = "2026-11-11T22:59:00.000Z";
const updatedAt = "2026-11-11T22:40:00.000Z";
const socialPublishAfter = "2026-11-06T20:00:00.000Z";

test("CAS writes always advance their updated_at row-version token", () => {
  const sameMillisecond = new Date("2026-11-11T22:40:00.000Z");
  assert.equal(
    buildNextRowVersionUpdatedAt(updatedAt, sameMillisecond),
    "2026-11-11T22:40:00.001Z",
  );
  assert.equal(
    buildNextRowVersionUpdatedAt("2026-11-11T22:40:00.001Z", sameMillisecond),
    "2026-11-11T22:40:00.002Z",
  );
  assert.match(videoWorkerSource, /updated_at:\s*buildNextRowVersionUpdatedAt\(existing\.updated_at\)/);
  assert.match(videoWorkerSource, /updated_at:\s*buildNextRowVersionUpdatedAt\(latest\.updated_at\)/);
  assert.equal(
    (videoWorkerSource.match(/buildNextRowVersionUpdatedAt\(request\.updated_at \?\? null\)/g) ?? []).length,
    2,
    "both initial claims must advance the selected request revision",
  );
  assert.equal(
    (videoWorkerSource.match(/buildNextRowVersionUpdatedAt\(leaseUpdatedAt\)/g) ?? []).length,
    1,
    "the narrowed lease mutation path must advance its exact lease revision",
  );
  assert.match(videoWorkerSource, /buildNextRowVersionUpdatedAt\(claimUpdatedAt\)/);
  assert.match(videoWorkerSource, /buildNextRowVersionUpdatedAt\(leaseUpdatedAt \?\? null\)/);
  assert.match(videoWorkerSource, /updated_at:\s*buildNextRowVersionUpdatedAt\(existingVideo\?\.updated_at \?\? null\)/);
  assert.match(videoWorkerSource, /updated_at:\s*buildNextRowVersionUpdatedAt\(duplicate\.updated_at \?\? null\)/);

});

test("foreground lease writes and heartbeat renewals serialize on the latest row revision", async () => {
  let revision = 1;
  let activeWrites = 0;
  let maxConcurrentWrites = 0;
  const observedRevisions: number[] = [];

  const mutateLease = createSerializedLeaseMutation(async () => {
    const expectedRevision = revision;
    activeWrites += 1;
    maxConcurrentWrites = Math.max(maxConcurrentWrites, activeWrites);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(
      revision,
      expectedRevision,
      "a concurrent lease write must not race another write using the same row revision",
    );
    revision += 1;
    observedRevisions.push(expectedRevision);
    activeWrites -= 1;
    return revision;
  });

  const [heartbeatResult, foregroundResult] = await Promise.all([
    mutateLease(),
    mutateLease(),
  ]);

  assert.deepEqual(observedRevisions, [1, 2]);
  assert.equal(maxConcurrentWrites, 1);
  assert.deepEqual([heartbeatResult, foregroundResult], [2, 3]);
  assert.match(
    videoWorkerSource,
    /const patchProcessingRequestWithLease = createSerializedLeaseMutation\(async/,
    "the worker must serialize heartbeat and foreground compare-and-set writes",
  );
});

test("pending video claim is fenced by the exact selected row version", () => {
  assert.equal(
    buildVideoRequestClaimFilter({
      id: "request/1",
      status: "pending",
      updated_at: updatedAt,
      next_retry_at: "2026-11-12T01:00:00.000Z",
    }, now),
    "id=eq.request%2F1&status=eq.pending&updated_at=eq.2026-11-11T22%3A40%3A00.000Z",
  );
});

test("retry_wait claim rechecks that next_retry_at is due in the atomic update", () => {
  assert.equal(
    buildVideoRequestClaimFilter({
      id: "retry-1",
      status: "retry_wait",
      updated_at: updatedAt,
      next_retry_at: "2026-11-11T22:58:00.000Z",
    }, now),
    "id=eq.retry-1&status=eq.retry_wait&updated_at=eq.2026-11-11T22%3A40%3A00.000Z&next_retry_at=lte.2026-11-11T22%3A59%3A00.000Z",
  );
});

test("future or missing retry time cannot be claimed", () => {
  assert.equal(
    buildVideoRequestClaimFilter({
      id: "retry-future",
      status: "retry_wait",
      updated_at: updatedAt,
      next_retry_at: "2026-11-11T23:00:00.000Z",
    }, now),
    null,
  );
  assert.equal(
    buildVideoRequestClaimFilter({
      id: "retry-missing",
      status: "retry_wait",
      updated_at: updatedAt,
      next_retry_at: null,
    }, now),
    null,
  );
});

test("claim refuses missing or invalid row versions and unexpected statuses", () => {
  assert.equal(buildVideoRequestClaimFilter({ id: "missing", status: "pending" }, now), null);
  assert.equal(buildVideoRequestClaimFilter({ id: "invalid", status: "pending", updated_at: "not-a-date" }, now), null);
  assert.equal(buildVideoRequestClaimFilter({ id: "processing", status: "processing", updated_at: updatedAt }, now), null);
});

test("stale recovery is fenced by the exact timestamp that was selected as stale", () => {
  const staleBefore = "2026-11-11T22:30:00.000Z";
  const staleFilter = buildStaleVideoRequestRecoveryFilter("stale/1", "2026-11-11T22:29:00.000Z", staleBefore) ?? "";
  assert.match(staleFilter, /id=eq\.stale%2F1/, "the filter names the row that was read");
  assert.match(staleFilter, /status=eq\.processing/, "only a processing row is recovered");
  assert.match(staleFilter, /updated_at=eq\.2026-11-11T22%3A29%3A00\.000Z/, "and only at the version that was read");
  // The property, not the shape: recovery must not depend on the row being empty. Requiring an empty row
  // made the one stuck shape that actually happens - a row left mid-render holding an older master - the
  // one shape nothing recovered.
  assert.ok(
    !staleFilter.includes("video_url"),
    "recovery must not require video_url to be null; a stuck row that still holds a master is recoverable",
  );
  assert.equal(
    buildStaleVideoRequestRecoveryFilter("fresh", "2026-11-11T22:31:00.000Z", staleBefore),
    null,
  );
  assert.equal(buildStaleVideoRequestRecoveryFilter("missing", null, staleBefore), null);
});

test("pause-lock release is fenced by the exact processing lease", () => {
  assert.equal(
    buildProcessingVideoRequestLeaseFilter("request-2", updatedAt),
    "id=eq.request-2&status=eq.processing&video_url=is.null&updated_at=eq.2026-11-11T22%3A40%3A00.000Z",
  );
  assert.equal(buildProcessingVideoRequestLeaseFilter("request-2", null), null);
});

const generatedVideoUrl = "https://res.cloudinary.com/example/video/upload/v1/auto-request-4.mp4";

test("a claimed row's own video_url becomes the lease fence, so a re-render is not abandoned", () => {
  // Regression: the claim sets status=processing but leaves video_url alone, so a
  // re-render of a used row still carries its previous master. Seeding the lease
  // from null made the fence demand video_url=is.null, every post-render write
  // missed, and the worker abandoned a finished render as a "stale worker".
  const previousMaster = "https://res.cloudinary.com/dcuveyab9/video/upload/v1797160756/auto-request-9-2c8423ada73f27ae.mp4";
  assert.equal(resolveClaimedLeaseVideoUrl(previousMaster), previousMaster);
  assert.equal(resolveClaimedLeaseVideoUrl("  " + previousMaster + "  "), previousMaster);
  assert.equal(resolveClaimedLeaseVideoUrl(null), null);
  assert.equal(resolveClaimedLeaseVideoUrl(undefined), null);
  assert.equal(resolveClaimedLeaseVideoUrl(""), null);
  // A URL the fence cannot express is reported by the caller and fenced as null.
  assert.equal(resolveClaimedLeaseVideoUrl("https://example.com/video/upload/v1/x.mp4"), null);
  assert.equal(resolveClaimedLeaseVideoUrl("not a url"), null);

  const fence = buildProcessingVideoRequestLeaseFilter("request-9", updatedAt, resolveClaimedLeaseVideoUrl(previousMaster));
  assert.ok(fence && fence.includes("video_url=eq." + encodeURIComponent(previousMaster)));
  assert.ok(
    fence && !fence.includes("video_url=is.null"),
    "the fence must pin the URL the row holds, not demand a NULL it never had",
  );
});

test("the worker seeds its lease fence from the claimed row and reports a lost compare-and-set", () => {
  assert.match(
    videoWorkerSource,
    /let\s+leaseVideoUrl\s*:\s*string\s*\|\s*null\s*=\s*resolveClaimedLeaseVideoUrl\(claimed\[0\]\.video_url\)/,
    "the post-claim lease starts from the video_url the claim left on the row",
  );
  assert.ok(
    videoWorkerSource.includes("&select=id,updated_at,video_url"),
    "the claim reads back the video_url it left in place",
  );
  assert.ok(
    videoWorkerSource.includes("describeVideoRequestLeaseMismatch(") &&
      videoWorkerSource.includes("expected updated_at=") &&
      videoWorkerSource.includes("row now status="),
    "a lost compare-and-set reports what it compared against what the row now holds",
  );
  assert.ok(
    !videoWorkerSource.includes("another worker owns the current queue lease"),
    "the abandon path must not name a cause it never checked",
  );
});

test("processing video lease follows its exact persisted Cloudinary URL", () => {
  assert.equal(
    buildProcessingVideoRequestLeaseFilter("request-4", updatedAt, generatedVideoUrl),
    "id=eq.request-4&status=eq.processing&video_url=eq." +
      encodeURIComponent(generatedVideoUrl) +
      "&updated_at=eq.2026-11-11T22%3A40%3A00.000Z",
  );
  assert.equal(
    buildProcessingVideoRequestLeaseFilter("request-4", updatedAt, new URL(["https:", "", "invalid-host", "video.mp4"].join("/")).toString()),
    null,
    "a non-Cloudinary URL must not become a processing lease",
  );
});

test("a write that replaces the master must carry the content that describes it", () => {
  const otherUrl = "https://res.cloudinary.com/example/video/upload/v2/auto-request-4-b.mp4";
  // The duplicate-cancel shape: video_url moves to a new file and no content is sent. Before this rule the
  // row ended up naming the new file while its stored content still carried a review of the old one.
  assert.equal(
    masterWriteNeedsContent({ nextVideoUrl: otherUrl, currentVideoUrl: generatedVideoUrl, patchHasContent: false }),
    true,
    "a new master without content is refused",
  );
  assert.equal(
    masterWriteNeedsContent({ nextVideoUrl: generatedVideoUrl, currentVideoUrl: generatedVideoUrl, patchHasContent: false }),
    false,
    "writing the same master again is not a replacement",
  );
  assert.equal(
    masterWriteNeedsContent({ nextVideoUrl: otherUrl, currentVideoUrl: generatedVideoUrl, patchHasContent: true }),
    false,
    "the completion path sends the verdict it just built, so it passes",
  );
  assert.equal(
    masterWriteNeedsContent({ nextVideoUrl: null, currentVideoUrl: generatedVideoUrl, patchHasContent: false }),
    false,
    "clearing the master has nothing for a review to describe",
  );
  assert.equal(
    masterWriteNeedsContent({ nextVideoUrl: otherUrl, currentVideoUrl: null, patchHasContent: false }),
    true,
    "a first master written without content is the same defect",
  );
});

test("a write that moves the master without the verdict for it throws", () => {
  const oldUrl = "https://res.cloudinary.com/example/video/upload/v1/auto-request-4.mp4";
  const newUrl = "https://res.cloudinary.com/example/video/upload/v2/auto-request-4-b.mp4";
  // Tonight's shape, at the point it would have been caught: the row is being pointed at a new file and the
  // patch carries nothing about that file. Before f4778180 this write went through and left the row naming
  // one file while its stored review described another.
  assert.throws(
    () => assertMasterWriteCarriesContent({
      requestId: "request-4",
      nextVideoUrl: newUrl,
      currentVideoUrl: oldUrl,
      patchHasContent: false,
    }),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      return message.includes("Refusing to write a new master for request-4") &&
        message.includes(newUrl) &&
        message.includes(oldUrl);
    },
    "a new master with the old content is refused, and the message names both files",
  );

  // The same write with the content built for the new file is the completion path, and it passes.
  assert.doesNotThrow(() => assertMasterWriteCarriesContent({
    requestId: "request-4",
    nextVideoUrl: newUrl,
    currentVideoUrl: oldUrl,
    patchHasContent: true,
  }));
  // Writing the same master again, or clearing it, is not a replacement.
  assert.doesNotThrow(() => assertMasterWriteCarriesContent({
    requestId: "request-4", nextVideoUrl: oldUrl, currentVideoUrl: oldUrl, patchHasContent: false,
  }));
  assert.doesNotThrow(() => assertMasterWriteCarriesContent({
    requestId: "request-4", nextVideoUrl: null, currentVideoUrl: oldUrl, patchHasContent: false,
  }));
});

test("the duplicate-cancel write sends its content", () => {
  // The wiring, not just the rule: the worker's cancel-duplicate patch must carry content, or the rule above
  // would throw at render time instead of the row staying consistent.
  const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
  const cancel = worker.slice(worker.indexOf('error_message: "Duplicate generated content; publication skipped"') - 900);
  assert.match(
    cancel,
    /status: "cancelled",[\s\S]{0,400}content: request\.content/,
    "the cancel-duplicate patch sends the content built for the URL it writes",
  );
});

test("pending social queue handoffs can be claimed immediately by exact row version", () => {
  assert.equal(
    buildVideoSocialQueueRecoveryClaimFilter({
      id: "request/4",
      status: "processing",
      video_url: generatedVideoUrl,
      created_at: socialPublishAfter,
      updated_at: updatedAt,
      content: { socialQueueEnqueueStatus: "pending" },
    }, "2026-11-11T23:00:00.000Z", socialPublishAfter),
    "id=eq.request%2F4&status=eq.processing&video_url=eq." +
      encodeURIComponent(generatedVideoUrl) +
      "&updated_at=eq.2026-11-11T22%3A40%3A00.000Z&created_at=eq.2026-11-06T20%3A00%3A00.000Z&content->>socialQueueEnqueueStatus=eq.pending",
  );
});

test("pre-activation completed renders cannot be re-enqueued into the post-launch social queue", () => {
  const candidate = {
    id: "old-request",
    status: "processing",
    video_url: generatedVideoUrl,
    created_at: "2026-11-06T19:59:59.999Z",
    updated_at: updatedAt,
    content: { socialQueueEnqueueStatus: "pending" },
  };
  assert.equal(
    buildVideoSocialQueueRecoveryClaimFilter(candidate, "2026-11-11T23:00:00.000Z", socialPublishAfter),
    null,
    "a pre-activation render must not be converted into a new post-cutoff social queue row",
  );
  assert.equal(
    buildVideoSocialQueueRecoveryClaimFilter({ ...candidate, created_at: undefined }, "2026-11-11T23:00:00.000Z", socialPublishAfter),
    null,
    "missing source creation time must fail closed",
  );
  assert.equal(
    buildVideoSocialQueueRecoveryClaimFilter({ ...candidate, created_at: "not-a-date" }, "2026-11-11T23:00:00.000Z", socialPublishAfter),
    null,
    "invalid source creation time must fail closed",
  );
  assert.equal(
    buildVideoSocialQueueRecoveryClaimFilter({ ...candidate, created_at: socialPublishAfter }, "2026-11-11T23:00:00.000Z", "not-a-date"),
    null,
    "invalid cutoff must fail closed",
  );
});

test("stale social queue handoffs are recoverable but live leases are not", () => {
  const staleBefore = "2026-11-11T23:00:00.000Z";
  const candidate = {
    id: "request-5",
    status: "processing",
    video_url: generatedVideoUrl,
    created_at: socialPublishAfter,
    updated_at: updatedAt,
    content: { socialQueueEnqueueStatus: "processing" },
  };
  assert.ok(buildVideoSocialQueueRecoveryClaimFilter(candidate, staleBefore, socialPublishAfter));
  assert.equal(
    buildVideoSocialQueueRecoveryClaimFilter({
      ...candidate,
      updated_at: "2026-11-11T23:00:01.000Z",
    }, staleBefore, socialPublishAfter),
    null,
    "a non-stale processing lease must remain owned by the current worker",
  );
  assert.equal(
    buildVideoSocialQueueRecoveryClaimFilter({
      ...candidate,
      updated_at: "not-a-date",
    }, staleBefore, socialPublishAfter),
    null,
  );
  assert.equal(
    buildVideoSocialQueueRecoveryClaimFilter({
      ...candidate,
      content: { socialQueueEnqueueStatus: "queued" },
    }, staleBefore, socialPublishAfter),
    null,
  );
});

test("retry_wait handoffs are adopted by the recovery worker without rerendering", () => {
  assert.equal(
    buildVideoSocialQueueRecoveryClaimFilter({
      id: "request-7",
      status: "retry_wait",
      video_url: generatedVideoUrl,
      created_at: socialPublishAfter,
      updated_at: "2026-11-11T22:59:59.000Z",
      content: { socialQueueEnqueueStatus: "processing" },
    }, "2026-11-11T23:00:00.000Z", socialPublishAfter),
    "id=eq.request-7&status=eq.retry_wait&video_url=eq." +
      encodeURIComponent(generatedVideoUrl) +
      "&updated_at=eq.2026-11-11T22%3A59%3A59.000Z&created_at=eq.2026-11-06T20%3A00%3A00.000Z&content->>socialQueueEnqueueStatus=eq.processing",
  );
});

test("social queue recovery lease is fenced by the exact URL, marker, and row version", () => {
  assert.equal(
    buildVideoSocialQueueRecoveryLeaseFilter("request-6", generatedVideoUrl, updatedAt),
    "id=eq.request-6&status=eq.processing&video_url=eq." +
      encodeURIComponent(generatedVideoUrl) +
      "&updated_at=eq.2026-11-11T22%3A40%3A00.000Z&content->>socialQueueEnqueueStatus=eq.processing",
  );
  assert.equal(buildVideoSocialQueueRecoveryLeaseFilter("request-6", null, updatedAt), null);
  assert.equal(buildVideoSocialQueueRecoveryLeaseFilter("request-6", generatedVideoUrl, null), null);
});

test("a stale worker lease cannot update after recovery and a newer claim", () => {
  const oldLease = buildProcessingVideoRequestLeaseFilter("request-3", updatedAt);
  const recoveredAt = "2026-11-11T23:10:00.000Z";
  const newClaim = buildVideoRequestClaimFilter({
    id: "request-3",
    status: "retry_wait",
    updated_at: recoveredAt,
    next_retry_at: "2026-11-11T23:11:00.000Z",
  }, "2026-11-11T23:12:00.000Z");
  const newLease = buildProcessingVideoRequestLeaseFilter("request-3", "2026-11-11T23:12:00.000Z");

  assert.match(oldLease ?? "", /status=eq\.processing/);
  assert.match(oldLease ?? "", /updated_at=eq\.2026-11-11T22%3A40%3A00\.000Z/);
  assert.match(newClaim ?? "", /status=eq\.retry_wait/);
  assert.match(newLease ?? "", /updated_at=eq\.2026-11-11T23%3A12%3A00\.000Z/);
  assert.notEqual(oldLease, newLease);
});

test("Video Factory verifier accepts the lease-fenced hash claim before site registration", () => {
  const result = spawnSync(process.execPath, ["scripts/verify-video-factory.mjs"], {
    encoding: "utf8",
  });
  assert.equal(
    result.status,
    0,
    [result.stdout, result.stderr].filter(Boolean).join("\n") ||
      "Video Factory verifier must accept the current lease-based worker contract",
  );
});

test("lease heartbeat interval stays inside one third of the stale-recovery window", () => {
  assert.equal(getVideoRequestLeaseHeartbeatIntervalMs(5), 100_000);
  assert.equal(getVideoRequestLeaseHeartbeatIntervalMs(30), 600_000);
});

test("long-running render renews its exact processing lease while the provider is active", async () => {
  let renewals = 0;
  let finishOperation: ((value: string) => void) | undefined;
  const operation = new Promise<string>((resolve) => {
    finishOperation = resolve;
  });
  const task = withVideoRequestLeaseHeartbeat({
    intervalMs: 5,
    renew: async () => { renewals += 1; },
  }, () => operation);

  await new Promise((resolve) => setTimeout(resolve, 25));
  finishOperation?.("rendered");
  assert.equal(await task, "rendered");
  assert.ok(renewals >= 1, "the provider operation must renew its lease before it can become stale");
});

test("lease loss aborts an in-flight worker operation immediately", async () => {
  const leaseLost = new Error("lease lost");
  let observedSignal: AbortSignal | undefined;
  const task = withVideoRequestLeaseHeartbeat({
    intervalMs: 5,
    renew: async () => { throw leaseLost; },
  }, async (signal) => {
    observedSignal = signal;
    await new Promise<never>((_resolve, reject) => {
      const abort = () => reject(signal.reason);
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
    });
  });
  const rejected = assert.rejects(task, leaseLost);
  await new Promise((resolve) => setTimeout(resolve, 25));
  await rejected;
  assert.ok(observedSignal?.aborted, "lease loss must abort the active operation immediately");
});

test("an uncertain heartbeat transport failure aborts the active operation and stops retries", async () => {
  const transportError = new Error("temporary database outage");
  let renewalAttempts = 0;
  let reportedErrors = 0;
  let observedSignal: AbortSignal | undefined;
  const task = withVideoRequestLeaseHeartbeat({
    intervalMs: 5,
    renew: async () => {
      renewalAttempts += 1;
      throw transportError;
    },
    onRenewalError: () => { reportedErrors += 1; },
  }, async (signal) => {
    observedSignal = signal;
    await new Promise<never>((_resolve, reject) => {
      const abort = () => reject(signal.reason);
      if (signal.aborted) abort();
      else signal.addEventListener("abort", abort, { once: true });
    });
  });

  const rejected = assert.rejects(task, transportError);
  await new Promise((resolve) => setTimeout(resolve, 25));
  await rejected;
  assert.ok(observedSignal?.aborted, "an uncertain renewal must abort provider work immediately");
  assert.equal(renewalAttempts, 1, "the worker must not continue retrying an unconfirmed lease");
  assert.equal(reportedErrors, 1, "the renewal failure must be reported once");
});

test("a lost processing lease prevents a completed render from advancing to publication", async () => {
  const leaseLost = new Error("lease lost");
  const task = withVideoRequestLeaseHeartbeat({
    intervalMs: 5,
    renew: async () => { throw leaseLost; },
  }, () => new Promise<string>((resolve) => setTimeout(() => resolve("rendered"), 25)));

  await assert.rejects(task, leaseLost);
});

test("the video worker wraps rendering in the lease heartbeat before claiming the content hash", () => {
  const renderPosition = videoWorkerSource.indexOf("const rendered = await withLeaseHeartbeat((signal) => renderVideo(request, signal));");
  const hashClaimPosition = videoWorkerSource.indexOf(
    "await patchProcessingRequestWithLease({ content_hash: rendered.contentHash });",
  );
  assert.ok(renderPosition >= 0 && hashClaimPosition > renderPosition);
  assert.match(
    videoWorkerSource,
    /renew: \(\) => \{\s*lastHeartbeatRenewalAt = Date\.now\(\);\s*return patchProcessingRequestWithLease\(\{\}\);\s*\}/,
    "the heartbeat renews the exact processing lease and records when it did",
  );
  assert.match(videoWorkerSource, /onRenewalError: \(error\) => console\.warn/);
});

test("normal post-render catalog and social queue work renews the processing lease", () => {
  assert.ok(videoWorkerSource.includes("const withLeaseHeartbeat = <T>(operation: (signal: AbortSignal) => Promise<T>)"));
  assert.match(
    videoWorkerSource,
    /renew: \(\) => \{\s*lastHeartbeatRenewalAt = Date\.now\(\);\s*return patchProcessingRequestWithLease\(\{\}\);\s*\}/,
    "the heartbeat renews the exact processing lease and records when it did",
  );

  const siteRegistrationCall = "await withLeaseHeartbeat((signal) => registerGeneratedVideoOnSite(";
  assert.equal(
    videoWorkerSource.split(siteRegistrationCall).length - 1,
    2,
    "both canonical recovery and normal site registration must keep the lease alive",
  );
  assert.ok(
    videoWorkerSource.includes("withLeaseHeartbeat(\n          (signal) => queueSocialItems(request, rendered.videoUrl, signal),\n        )"),
    "social queue insertion must keep the processing lease alive until durable",
  );
  // Duplicate canonical-media recovery intentionally runs after the candidate request is
  // cancelled and is covered separately by the row-level CAS contract below.
});

test("duplicate media recovery releases held rows after cancellation using per-row compare-and-set", () => {
  const duplicateRecoveryStart = videoWorkerSource.indexOf("if (canRecover && qaApproval)");
  const duplicateRecoveryEnd = videoWorkerSource.indexOf("if (!qaApproval)", duplicateRecoveryStart);
  const cancelStatusPosition = videoWorkerSource.indexOf('status: "cancelled"', duplicateRecoveryStart);
  const recoveryAssignmentPosition = videoWorkerSource.indexOf(
    "socialQueueRecovery = await restoreMissingMediaSocialQueueItems(",
    duplicateRecoveryStart,
  );
  const recoveryFunctionStart = videoWorkerSource.indexOf("async function restoreMissingMediaSocialQueueItems");
  const recoveryFunctionEnd = videoWorkerSource.indexOf("async function findSocialQueueByAutomationKey", recoveryFunctionStart);
  const recoveryFunction = videoWorkerSource.slice(recoveryFunctionStart, recoveryFunctionEnd);

  assert.ok(duplicateRecoveryStart >= 0 && duplicateRecoveryEnd > duplicateRecoveryStart);
  assert.ok(cancelStatusPosition > duplicateRecoveryStart && cancelStatusPosition < duplicateRecoveryEnd);
  assert.ok(recoveryAssignmentPosition > cancelStatusPosition && recoveryAssignmentPosition < duplicateRecoveryEnd);
  assert.match(
    recoveryFunction,
    /buildVideoSocialQueueUpdateFilter\(item\.id, item\.status, item\.updated_at\)/,
    "each held social row must be restored only against its selected status and row revision",
  );
  assert.match(
    recoveryFunction,
    /metadata->>sourceMediaMissing=eq\.true/,
    "recovery must continue to require the source-media hold marker",
  );
  assert.doesNotMatch(
    videoWorkerSource.slice(recoveryAssignmentPosition, videoWorkerSource.indexOf(";", recoveryAssignmentPosition)),
    /withLeaseHeartbeat/,
    "a cancelled duplicate request cannot renew a processing-only lease while unrelated canonical queue rows are repaired",
  );
});


test("failed social enqueue remains recoverable and cannot complete the video request", () => {
  const queueCall = videoWorkerSource.indexOf("queueSocialItems(request, rendered.videoUrl, signal)");
  const failureHandler = videoWorkerSource.indexOf("catch (socialError)", queueCall);
  const pendingMarker = videoWorkerSource.indexOf('socialQueueEnqueueStatus: "pending"', failureHandler);
  const continuePosition = videoWorkerSource.indexOf("continue;", pendingMarker);
  const completionPosition = videoWorkerSource.indexOf(
    'status: "completed"',
    continuePosition,
  );
  assert.ok(queueCall >= 0 && failureHandler > queueCall);
  assert.ok(pendingMarker > failureHandler, "enqueue failure must persist a pending recovery marker");
  assert.ok(continuePosition > pendingMarker, "enqueue failure must leave the generation row processing");
  assert.ok(completionPosition > continuePosition, "the completed transition must only occur after the failure branch continues");
  assert.ok(videoWorkerSource.includes("recoverPendingVideoSocialQueueEnqueues("));
  assert.ok(videoWorkerSource.includes("content->>socialQueueEnqueueStatus=eq.pending"));
  assert.ok(videoWorkerSource.includes("content->>socialQueueEnqueueStatus=eq.processing"));
  assert.ok(videoWorkerSource.includes("buildVideoSocialQueueRecoveryClaimFilter(request, staleBefore, publishAfter)"));
  assert.ok(videoWorkerSource.includes("resolveSocialPublishCutoff(process.env.SOCIAL_PUBLISH_AFTER)"));
  assert.equal((videoWorkerSource.match(/created_at=gte\.\$\{encodeURIComponent\(publishAfter\)\}/g) ?? []).length, 3);
  assert.ok(videoWorkerSource.includes("buildVideoSocialQueueRecoveryLeaseFilter("));
  assert.ok(videoWorkerSource.includes("status=in.(processing,retry_wait)"));
  assert.ok(videoWorkerSource.includes("catch (handoffPersistError)"));
  assert.ok(videoWorkerSource.includes("catch (completionError)"));
});


test("social publisher recovers durable video handoffs even while new video generation is disabled", () => {
  assert.match(
    videoWorkerSource,
    /export async function recoverPendingVideoSocialQueueEnqueues\(/,
    "the durable handoff recovery must be reusable by the independent social worker",
  );
  assert.ok(
    socialWorkerSource.includes("recoverPendingVideoSocialQueueEnqueues") &&
      socialWorkerSource.includes("./template-video-automation"),
    "the social worker must import the durable video handoff recovery",
  );
  const start = socialWorkerSource.indexOf("export async function processSocialPublishQueue");
  const body = socialWorkerSource.slice(start);
  const purgeLock = body.indexOf("if (await isVideoPurgeInProgress())");
  const recovery = body.indexOf("recoverPendingVideoSocialQueueEnqueues(");
  const cleanup = body.indexOf("retryPendingPublishedVideoCleanup(");
  // Anchored on the call, not on its full argument list. It was the full list, and adding a third
  // argument for the claim-reason logger made the anchor -1, so an order assertion failed for a
  // reason that had nothing to do with order. What this line is for is "the claim comes after the
  // recovery and the cleanup", and the call's start says that without pinning its signature.
  const claim = body.indexOf("claimPendingSocialPublishItems(limit, enabledPlatforms");
  assert.ok(
    start >= 0 && purgeLock >= 0 && recovery > purgeLock && cleanup > recovery && claim > cleanup,
    "the independent social worker must recover handoffs after the purge guard and before cleanup or queue claims",
  );
  assert.ok(
    !body.slice(purgeLock, recovery).includes("isVideoGenerationPaused") &&
      !body.slice(purgeLock, recovery).includes("video_automation_enabled"),
    "social handoff recovery must not be gated by the new-video generation toggle",
  );
  const processSocialStart = backgroundJobsSource.indexOf("async function processSocial");
  const processSocialEnd = backgroundJobsSource.indexOf("async function recordAutomationRun", processSocialStart);
  const processSocial = backgroundJobsSource.slice(processSocialStart, processSocialEnd);
  const reconciliationCall = processSocial.indexOf("reconcileKidsCatalogMetadata()");
  const publishingGate = processSocial.indexOf('if (!settings.autoPublish || process.env.SOCIAL_PUBLISH_ENABLED !== "true")');
  assert.ok(
    reconciliationCall >= 0 && publishingGate > reconciliationCall,
    "catalog-only reconciliation must run before the external publishing gates",
  );
  assert.ok(
    processSocial.includes('if (!settings.autoPublish || process.env.SOCIAL_PUBLISH_ENABLED !== "true")') &&
      processSocial.indexOf("processSocialPublishQueue(batchSize)") > publishingGate,
    "provider queue claims and video social handoff recovery remain inside the explicitly enabled social-publishing path",
  );
});

test("video social queue expansion preserves active publisher leases and compare-and-sets mutable rows", () => {
  const processingBranch = videoWorkerSource.match(
    /if\s*\(\s*existing\.status\s*===\s*["']processing["']\s*\)\s*\{([\s\S]*?)\n\s*\}/,
  )?.[1] ?? "";
  assert.match(processingBranch, /newlyEnabledTargets\.length\s*>\s*0/);
  assert.match(processingBranch, /queueSupplementalTargets\(newlyEnabledTargets\)/);
  assert.match(processingBranch, /return\s+\{\s*status:\s*["']queued["']\s*\}/);
  assert.match(videoWorkerSource, /buildVideoSocialQueueUpdateFilter\s*\(\s*existing\.id,\s*existing\.status,\s*existing\.updated_at\s*\)/);
  assert.match(videoWorkerSource, /const\s+latest\s*=\s*await\s+findSocialQueueByAutomationKey\(socialKey,\s*signal\)/);
  assert.match(videoWorkerSource, /queueSupplementalTargets\(latestNewTargets\)/);
  assert.match(
    videoWorkerSource,
    /await\s+withLeaseHeartbeat\s*\(\s*\(signal\)\s*=>\s*queueSocialItems\s*\(\s*request,\s*rendered\.videoUrl,\s*signal\s*\)\s*,?\s*\)/,
  );
});

test("Video queue priority verifier accepts rolling leases and recoverable social handoffs", () => {
  const result = spawnSync(process.execPath, ["scripts/verify-video-queue-priority.mjs"], {
    encoding: "utf8",
  });
  assert.equal(
    result.status,
    0,
    [result.stdout, result.stderr].filter(Boolean).join("\n") ||
      "Video queue priority verifier must accept the current lease-fenced worker contract",
  );
});

test("unpublished video catalog updates use the exact selected row revision", () => {
  assert.equal(
    buildUnpublishedVideoCatalogUpdateFilter("video/1", updatedAt),
    "id=eq.video%2F1&published=eq.false&updated_at=eq.2026-11-11T22%3A40%3A00.000Z",
  );
  assert.equal(
    buildUnpublishedVideoCatalogUpdateFilter("video-2", null),
    "id=eq.video-2&published=eq.false&updated_at=is.null",
  );
  assert.equal(buildUnpublishedVideoCatalogUpdateFilter("video-3", undefined), null);
  assert.equal(buildUnpublishedVideoCatalogUpdateFilter("video-4", "not-a-date"), null);
});

test("purged catalog recovery rechecks media state and compare-and-sets the catalog row", () => {
  const start = videoWorkerSource.indexOf("async function registerGeneratedVideoOnSite");
  const end = videoWorkerSource.indexOf("type MissingMediaSocialQueueRow", start);
  const registration = videoWorkerSource.slice(start, end);
  assert.ok(registration.includes("&select=id,published,updated_at,metadata&limit=1"));
  assert.ok(registration.includes('metadata.mediaState !== "purged"'));
  assert.ok(registration.includes("metadata.mediaPurgedFromPublished !== true"));
  assert.ok(registration.includes("buildUnpublishedVideoCatalogUpdateFilter(videoId, existingVideo?.updated_at)"));
  assert.ok(registration.includes('Prefer: "return=representation"'));
  assert.ok(registration.includes("if (!updatedVideoRows?.[0]?.id)"));

  const normalizedWorker = videoWorkerSource.replace(/\s+/g, " ");
  assert.ok(normalizedWorker.includes("await withLeaseHeartbeat((signal) => registerGeneratedVideoOnSite(request, rendered, {}, signal))"));
  assert.ok(normalizedWorker.includes("await withLeaseHeartbeat((signal) => registerGeneratedVideoOnSite( recoveredRequest, rendered, { recoverPurgedRecord: true }, signal, ))"));
});


test("site publication queue recovery compares the exact selected row revision", () => {
  assert.equal(
    buildContentPublishQueueRecoveryFilter({
      id: "queue id/1",
      status: "published",
      updated_at: updatedAt,
    }),
    "id=eq.queue%20id%2F1&status=eq.published&updated_at=eq.2026-11-11T22%3A40%3A00.000Z",
  );
  assert.equal(
    buildContentPublishQueueRecoveryFilter({
      id: "queue-2",
      status: "failed",
      updated_at: updatedAt,
    }),
    "id=eq.queue-2&status=eq.failed&updated_at=eq.2026-11-11T22%3A40%3A00.000Z",
  );
  assert.equal(
    buildContentPublishQueueRecoveryFilter({ id: "queue-3", status: "queued", updated_at: updatedAt }),
    null,
    "already queued or actively processing rows must not be reset by recovery",
  );
  assert.equal(
    buildContentPublishQueueRecoveryFilter({ id: "queue-4", status: "failed", updated_at: null }),
    null,
    "a missing row revision must fail closed",
  );
  assert.equal(
    buildContentPublishQueueRecoveryFilter({ id: "queue-5", status: "failed", updated_at: "invalid" }),
    null,
    "an invalid row revision must fail closed",
  );

  assert.ok(
    videoWorkerSource.includes("content_publish_queue?content_table=eq.videos") &&
      videoWorkerSource.includes("select=id,status,updated_at"),
    "the worker must read the revision that it will compare-and-set",
  );
  assert.ok(
    videoWorkerSource.includes("buildContentPublishQueueRecoveryFilter(existingQueue)"),
    "the worker must use the selected queue revision for recovery",
  );
  assert.ok(
    videoWorkerSource.includes('Prefer: "return=representation"') &&
      videoWorkerSource.includes("if (!recoveredQueue?.[0]?.id)"),
    "a lost recovery compare-and-set must be detected rather than reported as queued",
  );
});

test("social worker fails closed on malformed video-purge lock responses", () => {
  assert.equal(isVideoPurgeLockResponseActive([]), false, "an absent lock row is the only empty response");
  assert.equal(isVideoPurgeLockResponseActive([{ value: false }]), false);
  assert.equal(isVideoPurgeLockResponseActive([{ value: "false" }]), false);
  assert.equal(isVideoPurgeLockResponseActive([{ value: true }]), true);
  assert.equal(isVideoPurgeLockResponseActive([{ value: null }]), true);
  assert.equal(isVideoPurgeLockResponseActive([{ value: undefined }]), true);
  assert.equal(isVideoPurgeLockResponseActive([{}]), true);
  assert.equal(isVideoPurgeLockResponseActive([null]), true);
  assert.equal(isVideoPurgeLockResponseActive({ value: false }), true);
  assert.equal(isVideoPurgeLockResponseActive([{ value: false }, { value: false }]), true);
  assert.ok(
    socialWorkerSource.includes("purgeLeaseBlocksGeneration(lease)") &&
      !socialWorkerSource.includes("rows?.[0]?.value"),
    "the publisher must validate the complete PostgREST response before treating the purge lock as absent",
  );
});
