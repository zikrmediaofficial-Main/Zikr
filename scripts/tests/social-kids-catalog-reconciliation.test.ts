import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  buildKidsCatalogDeletionSyncPatch,
  buildKidsCatalogSyncFailureState,
  buildKidsSocialCatalogReconciliationQuery,
  isKidsCatalogReconciliationEnabled,
  isKidsSocialCatalogPublicationInSync,
  resolveKidsSocialCatalogPublicationSnapshot,
  shouldResetKidsCatalogSyncAfterPublicationChange,
} from "../../src/features/social/services/kids-social-catalog-reconciliation";

const queueItem = {
  id: "50000000-0000-4000-8000-000000000001",
  content_type: "kids_story_video",
  content_id: "60000000-0000-4000-8000-000000000001",
  video_url: "https://res.cloudinary.com/example/video/upload/kids.mp4",
  target_platforms: ["facebook", "youtube"],
  status: "published",
  published_at: "2026-11-15T10:00:00.000Z",
  created_at: "2026-11-15T09:00:00.000Z",
  updated_at: "2026-11-15T10:00:00.000Z",
  metadata: {
    audience: "kids",
    kidsContentQaStatus: "passed",
    platformResults: {
      facebook: { ok: true, remoteId: "facebook-post-123" },
      youtube: { ok: true, remoteId: "youtube-video-123" },
    },
  },
};

assert.equal(isKidsCatalogReconciliationEnabled({}), false);
assert.equal(isKidsCatalogReconciliationEnabled({ SOCIAL_KIDS_CATALOG_RECONCILIATION_ENABLED: "false" }), false);
assert.equal(isKidsCatalogReconciliationEnabled({ SOCIAL_KIDS_CATALOG_RECONCILIATION_ENABLED: " true " }), true);

const query = buildKidsSocialCatalogReconciliationQuery("2026-11-01T00:00:00.000Z", 25, 25);
assert.match(query, /^status=in\.\(published,partial\)&/);
assert.ok(query.includes("metadata->>audience=eq.kids"));
assert.ok(query.includes("metadata->>kidsContentQaStatus=eq.passed"));
assert.ok(query.includes("metadata->>kidsCatalogSyncStatus.is.null"));
assert.throws(
  () => buildKidsSocialCatalogReconciliationQuery("2026-11-01T00:00:00.000Z", 99, 25),
  /bounded scan/,
  "the final page must not read past the configured 100-row reconciliation ceiling",
);
assert.ok(query.includes("metadata->>kidsCatalogSyncStatus.eq.pending"));
assert.ok(query.includes("updated_at=gte.2026-11-01T00%3A00%3A00.000Z"));
assert.ok(query.includes("order=updated_at.asc,id.asc&limit=25&offset=25"));
assert.throws(() => buildKidsSocialCatalogReconciliationQuery("invalid", 0, 25), /valid reconciliation cutoff/);
assert.throws(() => buildKidsSocialCatalogReconciliationQuery("2026-11-01T00:00:00Z", 100, 25), /bounded scan/);
assert.throws(() => buildKidsSocialCatalogReconciliationQuery("2026-11-01T00:00:00Z", 0, 26), /page size/);

const snapshot = resolveKidsSocialCatalogPublicationSnapshot(queueItem);
assert.deepEqual(snapshot, { status: "published", platforms: ["facebook", "youtube"], publishedAt: "2026-11-15T10:00:00.000Z" });
const partialSnapshot = { status: "partial" as const, platforms: ["facebook" as const], publishedAt: "2026-11-15T10:00:00.000Z" };
const expandedPartialSnapshot = { status: "partial" as const, platforms: ["facebook" as const, "youtube" as const], publishedAt: "2026-11-15T10:00:00.000Z" };
const publishedSnapshot = { status: "published" as const, platforms: ["facebook" as const, "youtube" as const], publishedAt: "2026-11-15T10:00:00.000Z" };
assert.equal(
  shouldResetKidsCatalogSyncAfterPublicationChange("synced", partialSnapshot, publishedSnapshot),
  true,
  "a previously synced partial publication must be requeued when the final provider succeeds",
);
assert.equal(
  shouldResetKidsCatalogSyncAfterPublicationChange("synced", partialSnapshot, expandedPartialSnapshot),
  true,
  "a newly confirmed provider target must reopen a previously synced partial snapshot",
);
assert.equal(
  shouldResetKidsCatalogSyncAfterPublicationChange("synced", partialSnapshot, partialSnapshot),
  false,
  "an unchanged partial publication must not be needlessly requeued",
);
assert.equal(
  shouldResetKidsCatalogSyncAfterPublicationChange("synced", snapshot!, {
    ...snapshot!,
    publishedAt: "2026-11-15T10:05:00.000Z",
  }),
  true,
  "a republished video with the same platforms must reopen catalog sync when its confirmed timestamp changes",
);
assert.equal(
  shouldResetKidsCatalogSyncAfterPublicationChange("pending", partialSnapshot, publishedSnapshot),
  false,
  "an already pending sync remains pending without a redundant state transition",
);
assert.equal(
  shouldResetKidsCatalogSyncAfterPublicationChange("held", partialSnapshot, publishedSnapshot),
  false,
  "a manual reconciliation hold must not be silently cleared by a provider retry",
);
const partialQueueItem = {
  ...queueItem,
  status: "partial",
  metadata: {
    ...queueItem.metadata,
    platformResults: {
      facebook: { ok: true, remoteId: "facebook-post-123" },
      youtube: { ok: false, error: "temporary provider failure" },
    },
  },
};
assert.deepEqual(
  resolveKidsSocialCatalogPublicationSnapshot(partialQueueItem),
  { status: "partial", platforms: ["facebook"], publishedAt: "2026-11-15T10:00:00.000Z" },
  "partial queue rows with a confirmed provider ID must remain eligible for catalog reconciliation",
);
assert.deepEqual(
  resolveKidsSocialCatalogPublicationSnapshot({ ...queueItem, status: "processing" }),
  { status: "published", platforms: ["facebook", "youtube"], publishedAt: "2026-11-15T10:00:00.000Z" },
  "the live in-flight row must resolve to a published snapshot after every target has a confirmed remote ID",
);
assert.deepEqual(
  resolveKidsSocialCatalogPublicationSnapshot({
    ...queueItem,
    status: "processing",
    metadata: {
      ...queueItem.metadata,
      platformResults: {
        facebook: { ok: true, remoteId: "facebook-post-123" },
        youtube: { ok: false, error: "temporary provider failure" },
      },
    },
  }),
  { status: "partial", platforms: ["facebook"], publishedAt: "2026-11-15T10:00:00.000Z" },
  "the live publishing path must persist confirmed partial successes without waiting for the scheduled reconciler",
);
assert.equal(
  resolveKidsSocialCatalogPublicationSnapshot({ ...queueItem, metadata: { ...queueItem.metadata, audience: "general" } }),
  null,
  "general-audience videos do not enter the Kids catalog reconciler",
);
assert.equal(
  resolveKidsSocialCatalogPublicationSnapshot({ ...queueItem, metadata: { ...queueItem.metadata, kidsContentQaStatus: "pending" } }),
  null,
  "Kids rows without a current QA pass must not be reconciled",
);
assert.equal(
  resolveKidsSocialCatalogPublicationSnapshot({
    ...queueItem,
    metadata: { ...queueItem.metadata, platformResults: { facebook: { ok: true, remoteId: "facebook-post-123" } } },
  }),
  null,
  "a published row with a missing target result is inconsistent and must be held",
);
assert.deepEqual(
  resolveKidsSocialCatalogPublicationSnapshot({
    ...queueItem,
    status: "processing",
    metadata: {
      ...queueItem.metadata,
      platformResults: { facebook: { ok: true, remoteId: "facebook-post-123" } },
    },
  }),
  { status: "partial", platforms: ["facebook"], publishedAt: "2026-11-15T10:00:00.000Z" },
  "the in-flight processing row must still sync a confirmed partial provider result after queue finalization",
);
assert.equal(
  resolveKidsSocialCatalogPublicationSnapshot({
    ...queueItem,
    target_platforms: ["facebook", "facebook"],
  }),
  null,
  "duplicate provider targets must not be treated as a complete publication",
);

const deletedFacebookQueueItem = {
  ...queueItem,
  metadata: {
    ...queueItem.metadata,
    platformDeletions: {
      facebook: {
        status: "deleted",
        remoteId: "facebook-post-123",
        deletedAt: "2026-11-15T10:30:00.000Z",
      },
    },
  },
};
assert.deepEqual(
  resolveKidsSocialCatalogPublicationSnapshot(deletedFacebookQueueItem),
  { status: "partial", platforms: ["youtube"], publishedAt: "2026-11-15T10:00:00.000Z" },
  "catalog reconciliation must exclude a provider post whose exact remote ID was confirmed deleted",
);
const staleFacebookDeletionQueueItem = {
  ...queueItem,
  metadata: {
    ...queueItem.metadata,
    platformDeletions: {
      facebook: {
        status: "deleted",
        remoteId: "facebook-post-from-an-older-publication",
        deletedAt: "2026-11-15T10:30:00.000Z",
      },
    },
  },
};
assert.deepEqual(
  resolveKidsSocialCatalogPublicationSnapshot(staleFacebookDeletionQueueItem),
  { status: "published", platforms: ["facebook", "youtube"], publishedAt: "2026-11-15T10:00:00.000Z" },
  "a deletion marker for an older remote ID must not hide the current provider publication",
);

const manuallyHeldDeletionQueueItem = {
  ...deletedFacebookQueueItem,
  metadata: {
    ...deletedFacebookQueueItem.metadata,
    manualReconciliationPlatforms: ["facebook"],
  },
};
assert.equal(
  resolveKidsSocialCatalogPublicationSnapshot(manuallyHeldDeletionQueueItem),
  null,
  "manual provider reconciliation must take precedence over an automatic catalog deletion snapshot",
);
assert.equal(
  resolveKidsSocialCatalogPublicationSnapshot({
    ...partialQueueItem,
    metadata: {
      ...partialQueueItem.metadata,
      manualReconciliationPlatforms: ["youtube"],
    },
  }),
  null,
  "a provider-level manual reconciliation hold must block even a partial catalog snapshot",
);
assert.equal(
  resolveKidsSocialCatalogPublicationSnapshot({
    ...partialQueueItem,
    metadata: {
      ...partialQueueItem.metadata,
      kidsCatalogSyncManualReconciliationRequired: true,
    },
  }),
  null,
  "a catalog-level manual reconciliation hold must block automatic snapshot writes",
);

const deletionSyncPatch = buildKidsCatalogDeletionSyncPatch(
  "kids_story_video",
  { audience: "kids", kidsCatalogSyncStatus: "synced", kidsCatalogSyncAttempts: 7 },
  { status: "deleted", remoteId: "facebook-post-123" },
);
assert.deepEqual(deletionSyncPatch, {
  kidsCatalogSyncStatus: "pending",
  kidsCatalogSyncAttempts: 0,
  kidsCatalogSyncLastAttemptAt: null,
  kidsCatalogSyncLastError: null,
  kidsCatalogSyncSyncedAt: null,
});
assert.deepEqual(
  buildKidsCatalogDeletionSyncPatch(
    "kids_story_video",
    { audience: "kids", kidsCatalogSyncStatus: "held" },
    { status: "deleted", remoteId: "facebook-post-123" },
  ),
  {},
  "manual catalog reconciliation holds must not be cleared by an automatic delete event",
);
assert.deepEqual(
  buildKidsCatalogDeletionSyncPatch(
    "kids_story_video",
    {
      audience: "kids",
      kidsCatalogSyncStatus: "synced",
      manualReconciliationPlatforms: ["facebook"],
    },
    { status: "deleted", remoteId: "facebook-post-123" },
  ),
  {},
  "a provider-level manual reconciliation hold must not be cleared by catalog retry metadata",
);
assert.deepEqual(
  buildKidsCatalogDeletionSyncPatch(
    "kids_story_video",
    {
      audience: "kids",
      kidsCatalogSyncStatus: "synced",
      kidsCatalogSyncManualReconciliationRequired: true,
    },
    { status: "deleted", remoteId: "facebook-post-123" },
  ),
  {},
  "a catalog-level manual reconciliation hold must not be cleared by an automatic deletion event",
);
assert.deepEqual(
  buildKidsCatalogDeletionSyncPatch(
    "kids_story_video",
    { audience: "kids", kidsCatalogSyncStatus: "synced" },
    { status: "failed", remoteId: "facebook-post-123" },
  ),
  {},
  "failed remote deletions must not reopen catalog synchronization",
);
assert.deepEqual(
  buildKidsCatalogDeletionSyncPatch(
    "general_video",
    { audience: "general", kidsCatalogSyncStatus: "synced" },
    { status: "deleted", remoteId: "facebook-post-123" },
  ),
  {},
  "general-audience video deletions must not enter the Kids catalog reconciliation path",
);

const matchingMetadata = {
  socialPublication: {
    status: "published",
    platforms: ["youtube", "facebook"],
    publishedAt: "2026-11-15T10:00:00.000Z",
  },
};
assert.equal(isKidsSocialCatalogPublicationInSync(matchingMetadata, snapshot!), true);
assert.equal(
  isKidsSocialCatalogPublicationInSync({
    socialPublication: {
      status: "published",
      platforms: ["facebook", "youtube"],
      publishedAt: "2026-11-15T09:00:00.000Z",
    },
  }, snapshot!),
  false,
  "matching platforms with an older publication timestamp must be reconciled",
);
assert.equal(
  isKidsSocialCatalogPublicationInSync({
    socialPublication: { status: "partial", platforms: ["facebook"], publishedAt: "2026-11-15T10:00:00.000Z" },
  }, snapshot!),
  false,
);
assert.equal(
  isKidsSocialCatalogPublicationInSync({
    socialPublication: { status: "published", platforms: ["facebook", "youtube"], publishedAt: "invalid" },
  }, snapshot!),
  false,
);

const firstFailure = buildKidsCatalogSyncFailureState({}, "CAS conflict", "2026-11-15T10:00:00.000Z");
assert.deepEqual(firstFailure, {
  status: "pending",
  attempts: 1,
  lastAttemptAt: "2026-11-15T10:00:00.000Z",
  lastError: "CAS conflict",
  manualReconciliationRequired: false,
});
const finalFailure = buildKidsCatalogSyncFailureState(
  { kidsCatalogSyncAttempts: 7 },
  "Catalog row changed",
  "2026-11-15T11:00:00.000Z",
);
assert.equal(finalFailure.status, "held");
assert.equal(finalFailure.attempts, 8);
assert.equal(finalFailure.manualReconciliationRequired, true);

const service = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
const reconcilerStart = service.indexOf("export async function reconcilePublishedKidsVideoCatalog");
const reconcilerEnd = service.indexOf("\nasync function syncYouTubeVideoReferenceToCatalog", reconcilerStart);
assert.ok(reconcilerStart >= 0 && reconcilerEnd > reconcilerStart, "the catalog reconciler must be present as an isolated service path");
const reconciler = service.slice(reconcilerStart, reconcilerEnd);
assert.ok(reconciler.includes("checkVideoCatalogPublication(item)"), "the reconciler must revalidate the current request and automated Kids QA approval");
assert.ok(reconciler.includes("syncKidsSocialPublicationToCatalog(item, item.metadata ?? {})"));
assert.ok(reconciler.includes("markKidsCatalogSyncState"));
assert.ok(reconciler.includes("hasEnoughCandidates: () => false"), "the bounded inventory must be read before row writes");
assert.ok(
  reconciler.includes('resolveSocialPublishCutoff(process.env.SOCIAL_KIDS_CATALOG_RECONCILIATION_AFTER ?? "1970-01-01T00:00:00.000Z")'),
  "catalog reconciliation must use its own cutoff instead of SOCIAL_PUBLISH_AFTER",
);
assert.doesNotMatch(reconciler, /publishFacebook|publishToFacebook|publishToYoutube/, "catalog reconciliation must not call external providers");

const socialRoute = stripComments(readFileSync("src/app/api/admin/social/route.ts", "utf8"));
assert.ok(
  socialRoute.includes("buildKidsCatalogDeletionSyncPatch(item.content_type, item.metadata, existingDeletions[platform])"),
  "a confirmed remote deletion must reopen the Kids catalog mirror for reconciliation",
);

const workflow = readFileSync(".github/workflows/publish-social.yml", "utf8");
assert.ok(
  workflow.includes("SOCIAL_KIDS_CATALOG_RECONCILIATION_AFTER: ${{ vars.SOCIAL_KIDS_CATALOG_RECONCILIATION_AFTER || '1970-01-01T00:00:00.000Z' }}"),
  "the scheduled social worker must receive the independent catalog reconciliation cutoff",
);
assert.match(
  workflow,
  /SOCIAL_KIDS_CATALOG_RECONCILIATION_ENABLED:\s*\$\{\{\s*vars\.SOCIAL_KIDS_CATALOG_RECONCILIATION_ENABLED\s*\|\|\s*'false'\s*\}\}/,
  "the production publisher must pass through the opt-in catalog-only reconciliation flag and keep it disabled by default",
);

const envExample = readFileSync(".env.example", "utf8");
assert.match(envExample, /^SOCIAL_KIDS_CATALOG_RECONCILIATION_AFTER=1970-01-01T00:00:00.000Z$/m);
const environmentDocs = readFileSync("docs/environment-variables.md", "utf8");
assert.ok(
  environmentDocs.includes("catalog reconciliation runs before the external publishing gate"),
  "catalog-only reconciliation must be independent of the Admin auto-publish and SOCIAL_PUBLISH_ENABLED gates",
);

const worker = stripComments(readFileSync("scripts/jobs/social-publishing.ts", "utf8"));
assert.ok(worker.includes("export async function reconcileKidsCatalogMetadata"), "the social job must expose an isolated catalog-only reconciliation entry point");
const catalogEntryStart = worker.indexOf("export async function reconcileKidsCatalogMetadata()");
const catalogEntryEnd = worker.indexOf("export async function syncSocialInsights()", catalogEntryStart);
const catalogEntry = catalogEntryStart >= 0 && catalogEntryEnd > catalogEntryStart
  ? worker.slice(catalogEntryStart, catalogEntryEnd)
  : "";
assert.ok(catalogEntry.includes("isKidsCatalogReconciliationEnabled(process.env)"), "catalog reconciliation must require its own explicit opt-in");
assert.ok(catalogEntry.includes("isVideoPurgeInProgress()"), "catalog reconciliation must fail closed during a video purge");
assert.ok(catalogEntry.includes("reconcilePublishedKidsVideoCatalog()"), "the catalog-only entry point must invoke the bounded service reconciler");
assert.doesNotMatch(catalogEntry, /publishFacebook|publishToFacebook|publishToYoutube/, "catalog-only reconciliation must never call external providers");
const providerQueueStart = worker.indexOf("export async function processSocialPublishQueue");
assert.ok(providerQueueStart >= 0, "the provider queue worker must remain independently callable");
assert.doesNotMatch(worker.slice(providerQueueStart), /reconcilePublishedKidsVideoCatalog\(\)/, "provider queue processing must not own catalog-only reconciliation");

const runner = stripComments(readFileSync("scripts/run-background-jobs.ts", "utf8"));
const processSocialStart = runner.indexOf("async function processSocial(");
const processSocialEnd = runner.indexOf("async function recordAutomationRun", processSocialStart);
const processSocial = processSocialStart >= 0 && processSocialEnd > processSocialStart
  ? runner.slice(processSocialStart, processSocialEnd)
  : "";
const reconciliationCall = processSocial.indexOf("reconcileKidsCatalogMetadata()");
const publishingGate = processSocial.indexOf('if (!settings.autoPublish || process.env.SOCIAL_PUBLISH_ENABLED !== "true")');
const providerQueueCall = processSocial.indexOf("processSocialPublishQueue(batchSize)");
assert.ok(reconciliationCall >= 0 && publishingGate > reconciliationCall, "catalog-only reconciliation must run before the external publishing gate");
assert.ok(providerQueueCall > publishingGate, "provider queue processing must remain behind both external publishing gates");
const operations = readFileSync("docs/admin/SOCIAL_PUBLISHING_OPERATIONS.md", "utf8");
assert.ok(operations.includes("SOCIAL_KIDS_CATALOG_RECONCILIATION_ENABLED"));
assert.ok(operations.includes("SOCIAL_KIDS_CATALOG_RECONCILIATION_AFTER"));
assert.ok(operations.includes("does not call Facebook/YouTube"));
assert.ok(workflow.includes("cloudinary_ready=false"), "missing Cloudinary credentials must disable provider publishing without aborting the catalog-only worker");
assert.ok(workflow.includes("catalog-only Kids reconciliation may still run"), "the publisher preflight must preserve the internal catalog-only path when Cloudinary is unavailable");

console.log("Kids social catalog reconciliation policy and safety contracts passed.");
