import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isGeneralAudienceVideoMetadata } from "../../src/features/videos/services/video-audience-visibility";
import { evaluateVideoCatalogPublication, generatedVideoCatalogSlug, resolveSocialVideoMediaUrl } from "../../src/features/social/services/video-catalog-publication-policy";
import { clearRevalidatedSocialApprovalDeferrals, shouldScheduleSocialPublishRetry } from "../../src/features/social/services/social-publish-recovery-policy";

const videoUrl = "https://res.cloudinary.com/zikr/video/upload/v123/auto-kids-episode.mp4";
const kidsMetadata = {
  generator: "zikr_internal_video_factory",
  videoGenerationRequestId: "request-1",
  generatedVideoUrl: videoUrl,
  mediaState: "cloudinary_master",
  audience: "kids",
  kidsVideoQaStatus: "passed",
  contentFormat: "series_episode",
  aiMode: "original_kids_story",
  sourceType: "original_kids_fiction",
  automatedVideoQa: {
    status: "passed",
    engine: "zikr_video_factory",
    engineVersion: "2026-11-07-auto-qa-v1",
    reviewedAt: "2026-11-14T12:00:00.000Z",
    snapshotHash: "a".repeat(64),
    checks: { sourceVerified: true, audioReviewed: true, visualsReviewed: true, captionsReviewed: true, rightsReviewed: true },
  },
  approvalStatus: "approved",
  approvalReviewerId: "system:zikr-video-factory",
  approvalReviewedAt: "2026-11-14T12:00:00.000Z",
  approvalSnapshotHash: "a".repeat(64),
  qualityReview: {
    sourceVerified: true,
    audioReviewed: true,
    visualsReviewed: true,
    captionsReviewed: true,
    rightsReviewed: true,
    reviewedAt: "2026-11-14T12:00:00.000Z",
    mode: "automated",
    reviewerId: "system:zikr-video-factory",
    engine: "zikr_video_factory",
    engineVersion: "2026-11-07-auto-qa-v1",
    snapshotHash: "a".repeat(64),
  },
  seriesId: "salim-nour",
  seriesTitle: "Salim and Nour",
  seasonNumber: 1,
  episodeNumber: 1,
  learningObjective: "Practice kindness and cooperation",
};
const kidsRow = { published: true, metadata: kidsMetadata };
const kidsInput = {
  contentId: "request-1",
  requestAudience: "kids",
  queuedVideoUrl: videoUrl,
  queueAudience: "kids",
  queueKidsContentQaStatus: "passed",
  masterBytesVerified: true,
  row: kidsRow,
};

assert.equal(evaluateVideoCatalogPublication(kidsInput).status, "approved");
const mismatchedRequestAudienceInput = { ...kidsInput, requestAudience: "general" };
const requestAudienceMismatch = evaluateVideoCatalogPublication(mismatchedRequestAudienceInput);
assert.equal(requestAudienceMismatch.status, "blocked",
  "a general generation request must not be dispatched through a Kids queue/catalog row");
if (requestAudienceMismatch.status === "blocked") {
  assert.equal(requestAudienceMismatch.reason, "The generation request audience does not match the published video catalog audience.");
}
assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  queueAudience: " children ",
  queueKidsContentQaStatus: " PASSED ",
  row: { published: true, metadata: {
    ...kidsMetadata,
    audience: " KIDS ",
    kidsVideoQaStatus: " PASSED ",
  } },
}).status, "approved", "catalog and queue must share normalized Kids audience and QA markers");
assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  row: { published: true, metadata: { ...kidsMetadata, sourceType: undefined } },
}).status, "blocked", "catalog must enforce the complete Kids series-episode source contract");

assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  row: { published: true, metadata: {
    ...kidsMetadata,
    approvalReviewerId: "system:zikr-video-factory",
    qualityReview: { ...kidsMetadata.qualityReview, mode: "automated" },
  } },
}).status, "approved", "a complete current automated QA result is sufficient for Kids delivery without a human reviewer");
assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  row: { published: true, metadata: { ...kidsMetadata, approvalSnapshotHash: "b".repeat(64) } },
}).status, "blocked", "catalog automated QA approval must match the current request snapshot");
assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  row: { published: true, metadata: { ...kidsMetadata, automatedVideoQa: { status: "passed", snapshotHash: "b".repeat(64) } } },
}).status, "blocked", "catalog automated QA must match the current request snapshot");
assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  row: { published: true, metadata: {
    ...kidsMetadata,
    qualityReview: { ...kidsMetadata.qualityReview, snapshotHash: "b".repeat(64) },
  } },
}).status, "blocked", "the catalog QA snapshot must match the current source and media fingerprint");
assert.equal(evaluateVideoCatalogPublication({ ...kidsInput, row: null }).status, "pending");
assert.equal(evaluateVideoCatalogPublication({ ...kidsInput, row: { ...kidsRow, published: false } }).status, "pending");
assert.equal(evaluateVideoCatalogPublication({ ...kidsInput, queueKidsContentQaStatus: null }).status, "blocked");
assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  row: { published: true, metadata: { ...kidsMetadata, kidsVideoQaStatus: "blocked" } },
}).status, "blocked");
assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  row: { published: true, metadata: { ...kidsMetadata, automatedVideoQa: { status: "failed" } } },
}).status, "blocked");
assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  row: { published: true, metadata: { ...kidsMetadata, audience: "general" } },
}).status, "blocked");
assert.equal(evaluateVideoCatalogPublication({ ...kidsInput, queueAudience: "general" }).status, "blocked");
assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  row: { published: true, metadata: { ...kidsMetadata, generatedVideoUrl: "https://res.cloudinary.com/zikr/video/upload/v123/other.mp4" } },
}).status, "blocked");
assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  row: { published: true, metadata: { ...kidsMetadata, mediaState: "youtube_fallback" } },
}).status, "blocked");
assert.equal(evaluateVideoCatalogPublication({
  ...kidsInput,
  row: { published: true, metadata: { ...kidsMetadata, episodeNumber: 0 } },
}).status, "blocked");
assert.equal(evaluateVideoCatalogPublication({ ...kidsInput, queuedVideoUrl: "https://res.cloudinary.com/zikr/image/upload/v123/not-a-video.jpg" }).status, "blocked");
assert.equal(evaluateVideoCatalogPublication({ ...kidsInput, queueAudience: "other" }).status, "blocked");

const generalMetadata: Record<string, unknown> = {
  ...kidsMetadata,
  audience: "general",
  kidsVideoQaStatus: null,
};
delete generalMetadata.seriesId;
delete generalMetadata.seriesTitle;
delete generalMetadata.seasonNumber;
delete generalMetadata.episodeNumber;
delete generalMetadata.learningObjective;
const generalInput = {
  contentId: "request-1",
  requestAudience: "general",
  queuedVideoUrl: videoUrl,
  queueAudience: "general",
  queueKidsContentQaStatus: null,
  masterBytesVerified: true,
  row: { published: true, metadata: generalMetadata },
};
assert.equal(evaluateVideoCatalogPublication(generalInput).status, "approved");
// The bytes are the binding now: a row whose published file could not be verified against the
// approval refuses here, with the reason the resolver gave, rather than passing on a matching URL.
const unverifiedBytes = evaluateVideoCatalogPublication({
  ...generalInput,
  masterBytesVerified: false,
  masterBytesReason: "the published file's sha256 is " + "b".repeat(64) + " and the approval records " + "c".repeat(64),
});
assert.equal(unverifiedBytes.status, "blocked");
assert.equal(
  unverifiedBytes.status === "blocked" ? unverifiedBytes.reason : "",
  "The file this row would publish is not the file the approval describes: the published file's sha256 is " +
    "b".repeat(64) + " and the approval records " + "c".repeat(64) + ".",
);
const legacyGeneralInput = { ...generalInput, requestAudience: undefined };
assert.equal(evaluateVideoCatalogPublication(legacyGeneralInput).status, "approved",
  "legacy general requests without an audience marker remain general when queue and catalog are general");
const missingKidsAudienceInput = { ...kidsInput, requestAudience: undefined };
assert.equal(evaluateVideoCatalogPublication(missingKidsAudienceInput).status, "blocked",
  "a Kids catalog row must not inherit the legacy general-audience default");

const cleared = clearRevalidatedSocialApprovalDeferrals({
  videoCatalogApprovalBlocked: true,
  videoCatalogPublicationPending: true,
  videoCatalogApprovalReason: "pending",
  videoCatalogPublicationRetryAt: "2026-11-14T12:00:00.000Z",
}, ["youtube"]);
assert.equal(cleared.videoCatalogApprovalBlocked, false);
assert.equal(cleared.videoCatalogPublicationPending, false);
assert.equal(cleared.videoCatalogApprovalReason, null);
assert.equal(cleared.videoCatalogPublicationRetryAt, null);

assert.equal(
  shouldScheduleSocialPublishRetry({
    facebookReelsNextAllowedAt: "2026-11-14T12:00:00.000Z",
    hasDeferredTargets: true,
    videoCatalogApprovalBlocked: true,
    videoCatalogPublicationPending: false,
    retryableOperationalFailures: true,
    hasTransientFailure: true,
    hasSuccesses: true,
  }),
  false,
  "a catalog-level block must suppress every automatic retry, including retries caused by another target's success, transient failure, or cooldown",
);
assert.equal(
  shouldScheduleSocialPublishRetry({
    facebookReelsNextAllowedAt: null,
    hasDeferredTargets: false,
    videoCatalogApprovalBlocked: false,
    videoCatalogPublicationPending: true,
    retryableOperationalFailures: false,
    hasTransientFailure: false,
    hasSuccesses: false,
  }),
  true,
  "a pending catalog publication remains eligible for bounded automatic revalidation",
);
assert.equal(
  shouldScheduleSocialPublishRetry({
    facebookReelsNextAllowedAt: null,
    hasDeferredTargets: false,
    videoCatalogApprovalBlocked: false,
    videoCatalogPublicationPending: false,
    retryableOperationalFailures: true,
    hasTransientFailure: false,
    hasSuccesses: true,
  }),
  true,
  "ordinary partial provider success with a retryable failure remains eligible for retry",
);


const socialSource = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
const availabilitySource = readFileSync("src/features/social/services/platform-availability.ts", "utf8");
assert.match(availabilitySource, /videoCatalogApprovalBlocked === true/);
assert.match(socialSource, /videoCatalogApprovalBlocked: true/);
assert.match(socialSource, /videoCatalogPublicationPending: true/);
assert.match(socialSource, /const operationalFailures = failures\.filter\(failure => !failure\.providerCallSkipped && !deferredFailures\.includes\(failure\)\);/);
assert.match(socialSource, /if \(videoCatalogApprovalReason\) errorMessages\.push\(videoCatalogApprovalReason\);/);
assert.match(socialSource, /shouldScheduleSocialPublishRetry\(\{/);
// Policy 2026-12-27: the audience comparison was part of the catalog gate, which the owner removed.
// The catalog policy module still owns the rule (asserted above); the publisher no longer applies it.
assert.equal(
  socialSource.includes("requestAudience: requestContent?.audience"),
  false,
  "the publish path must not compare audiences any more (policy 2026-12-27)",
);

const processStart = socialSource.indexOf("async function processSocialPublishItem");
const processCatalogGate = socialSource.indexOf("const videoCatalogApproval = await checkVideoCatalogPublication(item);", processStart);
const processSourceApproval = socialSource.indexOf("recordWrittenPostSourcePublication(item, await checkWrittenPostSourceApproval(item));", processStart);
assert.ok(processStart >= 0 && processCatalogGate > processStart && processCatalogGate < processSourceApproval,
  "the queue must verify catalog publication before recording the source verdict and dispatching to platforms");
const platformStart = socialSource.indexOf("async function publishPlatform");
const platformCatalogGate = socialSource.indexOf("const catalogApproval = await checkVideoCatalogPublication(item);", platformStart);
const platformProviderCall = socialSource.indexOf("const publication =", platformStart);
assert.ok(platformStart >= 0 && platformCatalogGate > platformStart && platformCatalogGate < platformProviderCall,
  "each platform must revalidate catalog publication immediately before provider dispatch");
assert.match(socialSource, /row\.published !== true/);
assert.match(socialSource, /published=eq\.true/);
const generalVideoMetadataCases: Array<[unknown, boolean, string]> = [
  [null, true, "legacy SQL-null metadata remains a general video"],
  [undefined, true, "missing metadata remains a legacy general video"],
  [{}, true, "legacy metadata without an audience remains general"],
  [{ audience: null }, true, "a null audience remains a legacy general video"],
  [{ generator: "zikr_internal_video_factory" }, false, "internal generated videos must declare an explicit audience"],
  [{ generator: "zikr_internal_video_factory", audience: null }, false, "an internal generated video with a null audience must fail closed"],
  [{ audience: "general" }, true, "the canonical general audience remains visible"],
  [{ audience: "kids" }, false, "Kids audience is excluded from the general catalog"],
  [0, false, "numeric metadata must fail closed instead of becoming a legacy general video"],
  [true, false, "boolean metadata must fail closed instead of becoming a legacy general video"],
  [{ audience: "Kids" }, false, "case-variant Kids audience fails closed"],
  [{ audience: " kids " }, false, "whitespace-variant Kids audience fails closed"],
  [{ audience: "child" }, false, "unknown child audience fails closed"],
  [{ audience: "children" }, false, "unknown children audience fails closed"],
  [{ audience: "" }, false, "an empty audience is not silently treated as general"],
  [["kids"], false, "non-object metadata fails closed"],
  ["kids", false, "non-object metadata fails closed"],
];
for (const [metadata, expected, message] of generalVideoMetadataCases) {
  assert.equal(isGeneralAudienceVideoMetadata(metadata), expected, message);
}
const generalVideoServiceSource = readFileSync("src/features/videos/services/videos.ts", "utf8");
assert.match(generalVideoServiceSource, /metadata->>audience\.eq\.general/);
assert.doesNotMatch(generalVideoServiceSource, /metadata->>audience\.neq\.kids/);
// The audience check itself lives in the shared predicate (video-public-visibility.ts),
// which is exercised behaviourally by video-public-visibility.test.ts. Here we only pin
// that both public reads delegate to that one predicate, so list and detail cannot drift.
assert.match(generalVideoServiceSource, /isPubliclyServedVideo\(row\)/);
assert.match(generalVideoServiceSource, /if \(!isPubliclyServedVideo\(rows\[0\]\)\) return null;/);
assert.match(generalVideoServiceSource, /selectPubliclyServedVideoSlugs\(rows\)/);

console.log("Social video catalog publication and Kids QA gates passed.");

// A re-render mints a new Cloudinary master while the published catalog row
// keeps the first one (hadith 20788, 2026-12-02: the social row carried the
// second master and the gate blocked it forever on a URL mismatch).
const firstMaster = "https://res.cloudinary.com/zikr/video/upload/v1796143404/auto-hadith-1-ee45ec8b.mp4";
const secondMaster = "https://res.cloudinary.com/zikr/video/upload/v1796160856/auto-hadith-1-fe82a7b9.mp4";
assert.equal(
  resolveSocialVideoMediaUrl({ queuedVideoUrl: secondMaster, catalogVideoUrl: firstMaster }),
  firstMaster,
  "the published catalog master wins over a newer render",
);
assert.equal(
  resolveSocialVideoMediaUrl({ queuedVideoUrl: firstMaster, catalogVideoUrl: firstMaster }),
  firstMaster,
  "a matching pair is left alone",
);
assert.equal(
  resolveSocialVideoMediaUrl({ queuedVideoUrl: secondMaster, catalogVideoUrl: null }),
  secondMaster,
  "without a published catalog master the queued media is kept",
);
assert.equal(
  resolveSocialVideoMediaUrl({ queuedVideoUrl: secondMaster, catalogVideoUrl: "https://example.com/video.mp4" }),
  secondMaster,
  "an untrusted catalog URL never replaces the queued media",
);
assert.equal(generatedVideoCatalogSlug("7F1AC35E-09AF-4149-87B1-885313CD68B2"), "zikr-7f1ac35e-09af-4149-87b1-885313cd68b2");

const workerSource = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
// The property, not the spelling: the worker imports both policy functions from that module.
// Pinning the exact named-import list made this go red the moment the same module also exported
// something the worker needed - a test that fails when the code improves is measuring the wrong
// thing. Any import from that module that names both is a pass.
const policyImport = workerSource.match(/import \{([^}]*)\} from "\.\.\/\.\.\/src\/features\/social\/services\/video-catalog-publication-policy";/);
assert.ok(policyImport, "the worker imports the video catalog publication policy");
for (const name of ["generatedVideoCatalogSlug", "resolveSocialVideoMediaUrl"]) {
  assert.match(policyImport[1], new RegExp(`\\b${name}\\b`), `the worker imports ${name} from the publication policy`);
}
const queueFunction = workerSource.slice(workerSource.indexOf("async function queueSocialItems("));
assert.match(queueFunction, /resolveSocialVideoMediaUrl\(\{ queuedVideoUrl: videoUrl, catalogVideoUrl: catalogMasterUrl \}\)/,
  "the worker must resolve the queued media against the published catalog master");
assert.ok(!/video_url: videoUrl/.test(queueFunction.slice(0, queueFunction.indexOf("export async function recoverPendingVideoSocialQueueEnqueues"))),
  "the queue payload must carry the resolved media URL, not the raw render URL");
console.log("video-catalog-publication-policy: social media alignment ok");
