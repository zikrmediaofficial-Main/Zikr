import assert from "node:assert/strict";
import { getKidsQuizQuestions, isKidsContentType, KIDS_CONTENT_TYPES, normalizeKidsVideoEmbedUrl, parseKidsQuizData } from "../../src/features/kids/services/kids-content-validation";
import { requireSupabaseRows } from "../../src/lib/supabase/array-response";
import { kidsContent } from "../../src/features/kids/data/content";
import { readFileSync } from "node:fs";
import { stripComments, stripSqlComments } from "../lib/source-code.mjs";
import { classifyKidsVideoGenerationRequestId, getConfirmedPublicKidsVideoSocialPlatforms, isPublicKidsVideoSocialQueueRow, resolveKidsVideoSocialPublication } from "../../src/features/social/services/kids-video-social-visibility";
import { loadKidsSocialQueueRows } from "../../src/features/social/services/kids-video-social-query";
import {
  normalizeOfflineKidsRows,
  shouldUseOfflineKidsContentForNetworkError,
  shouldUseOfflineKidsContentForStatus,
} from "../../src/features/kids/services/kids-offline-content";
import { isSocialPlatformDeletionCurrent } from "../../src/features/social/services/social-deletion-visibility";
import {
  buildKidsStoryAgeReviewPatch,
  getFallbackKidsContentBySlug,
  hasKidsEnglishContent,
  isKidsContentPubliclyVisible,
  mergeKidsContentWithFallback,
  prepareKidsFallbackContent,
  shouldTreatKidsContentLookupAsUnavailable,
  classifyKidsDetailRead,
} from "../../src/features/kids/services/kids-content-visibility";
import { isKidsVideoGenerationRequestContent } from "../../src/features/kids/services/kids-video-request-visibility";

for (const status of [408, 429, 500, 502, 503, 504]) {
  assert.equal(
    shouldUseOfflineKidsContentForStatus(status),
    true,
    `transient HTTP ${status} failures should use the validated offline Kids snapshot`,
  );
}
for (const status of [400, 401, 403, 404, 422]) {
  assert.equal(
    shouldUseOfflineKidsContentForStatus(status),
    false,
    `authoritative HTTP ${status} responses must not resurrect hidden Kids content`,
  );
}

assert.equal(shouldUseOfflineKidsContentForNetworkError(new TypeError("Failed to fetch")), true,
  "a fetch transport failure may use the last validated offline Kids snapshot");
assert.equal(shouldUseOfflineKidsContentForNetworkError(new SyntaxError("Unexpected token")), false,
  "malformed JSON must not fall back to stale Kids content");
assert.equal(shouldUseOfflineKidsContentForNetworkError(new Error("invalid response contract")), false,
  "invalid successful responses must fail closed instead of restoring stale Kids content");
for (const [publicStatus, visibilityStatus, expected] of [
  ["rejected", "rejected", true],
  ["fulfilled", "rejected", false],
  ["rejected", "fulfilled", false],
  ["fulfilled", "fulfilled", false],
] as const) {
  assert.equal(
    shouldTreatKidsContentLookupAsUnavailable(publicStatus, visibilityStatus),
    expected,
    "only a complete failure of both Kids lookups should become a transient server error",
  );
}
const kidsContentServiceSource = stripComments(readFileSync("src/features/kids/services/kids-content.ts", "utf8"));
assert.deepEqual(requireSupabaseRows([], "valid empty query"), []);
assert.deepEqual(requireSupabaseRows([{ id: "row-1" }], "valid query"), [{ id: "row-1" }]);
for (const invalidPayload of [undefined, null, {}, "[]", 0]) {
  assert.throws(
    () => requireSupabaseRows(invalidPayload, "Kids query"),
    /non-array response; refusing to treat it as an empty result/,
    "an empty or malformed HTTP body must not be confused with a valid empty PostgREST row set",
  );
}
assert.equal(
  (kidsContentServiceSource.match(/requireSupabaseRows</g) ?? []).length,
  4,
  "Kids list and detail reads must validate both public rows and service-role visibility rows",
);
assert.equal(hasKidsEnglishContent({ title_en: "Wudu steps", content_en: "Original educational content prepared for families." }), false);
assert.equal(hasKidsEnglishContent({ title_en: "Wudu steps", content_en: "Original educational content prepared for Zikr families." }), false);
assert.equal(hasKidsEnglishContent({ title_en: "Kindness story", content_en: "A child invites a classmate to join a game." }), true);
assert.equal(hasKidsEnglishContent({ title_en: "Kindness story", content_en: "   " }), false);
assert.ok(kidsContentServiceSource.includes("fallback.filter(hasKidsEnglishContent)"));
assert.ok(kidsContentServiceSource.includes("merged.filter(hasKidsEnglishContent)"));
assert.ok(kidsContentServiceSource.includes("!hasKidsEnglishContent(database.item)"));
const kidsOfflineServiceSource = stripComments(readFileSync("src/features/kids/services/kids-offline-content.ts", "utf8"));
assert.ok(kidsOfflineServiceSource.includes("items.filter(hasKidsEnglishContent)"));
const kidsOfflineSnapshot = JSON.parse(readFileSync("public/offline-content/v1/kids.json", "utf8")) as unknown[];
const englishOfflineKids = normalizeOfflineKidsRows(kidsOfflineSnapshot, "en");
assert.equal(englishOfflineKids.some((item) => item.slug === "game-wudu-steps"), false,
  "the English offline library must not expose the generic seed sentence as translated content");
assert.equal(englishOfflineKids.some((item) => item.slug === "story-kind-word"), true,
  "genuine English Kids content must remain available offline");
assert.equal(
  (kidsContentServiceSource.match(/shouldTreatKidsContentLookupAsUnavailable\(publicResult\.status, visibilityResult\.status\)/g) ?? []).length,
  2,
  "both Kids list and detail services must surface complete backend lookup failure instead of converting it to an empty result or 404",
);
const kidsListOfflineFallbackSource = stripComments(readFileSync("src/app/(ar)/kids/page.tsx", "utf8"));
assert.match(
  kidsListOfflineFallbackSource,
  /shouldUseOfflineKidsContentForStatus\(response\.status\)[\s\S]*?loadOfflineContent/,
  "Kids list pages must use the validated offline snapshot after transient HTTP failures",
);

const kidsAdminActionsSource = stripComments(readFileSync("src/app/(ar)/admin/kids/actions.ts", "utf8"));
assert.match(
  kidsAdminActionsSource,
  /revalidatePath\("\/api\/kids\/content"\)/,
  "publishing Kids content must invalidate the cached public list API as well as the page route",
);
// The detail page's decision tree moved into src/lib/kids/content-detail-loader.ts so a
// test can drive it with a fetch that never answers (kids-content-detail-never-hangs.test.ts
// covers the behaviour: a 5xx reaches the snapshot, a 404 does not). These two assertions
// hold the wiring between the page and that loader.
// The detail surface is the route file plus the client component it renders. The client moved
// out of page.tsx into kids-detail-client.tsx on 2026-12-15 so a registered game paints its
// shell before the network answers; the registry branch, the loader call and the 404 branch
// all moved with it. These assertions are about the surface, not about which of the two files
// holds the code, so they read both in render order. Nothing is relaxed: removing the code from
// both files still fails every assertion below.
const kidsDetailOfflineFallbackSource = [
  stripComments(readFileSync("src/app/(ar)/kids/[slug]/page.tsx", "utf8")),
  stripComments(readFileSync("src/app/(ar)/kids/[slug]/kids-detail-client.tsx", "utf8")),
].join("\n");
const kidsDetailLoaderSource = stripComments(readFileSync("src/lib/kids/content-detail-loader.ts", "utf8"));
assert.match(
  kidsDetailOfflineFallbackSource,
  /lookupOffline: \(\) => getOfflineKidsContentBySlug[\s\S]*?offlineAllowedForStatus: shouldUseOfflineKidsContentForStatus/,
  "Kids detail pages must hand the validated offline snapshot to the loader",
);
assert.match(
  kidsDetailLoaderSource,
  /offlineAllowedForStatus\(response\.status\)[\s\S]*?fromOffline/,
  "the detail loader must use the offline snapshot after transient HTTP failures",
);

const typesMigration = stripSqlComments(readFileSync("supabase/migrations/20261111003000_expand_kids_content_supported_types.sql", "utf8"));
const typeConstraintStart = typesMigration.toLowerCase().indexOf(
  "add constraint kids_content_type_check",
);
assert.ok(typeConstraintStart >= 0, "the Kids type migration must replace the canonical database check constraint");
const typeConstraintEnd = typesMigration.indexOf(";", typeConstraintStart);
const typeConstraintSql = typesMigration.slice(typeConstraintStart, typeConstraintEnd);
assert.deepEqual(
  [...typeConstraintSql.matchAll(/'([^']+)'/g)].map((match) => match[1]),
  [...KIDS_CONTENT_TYPES],
  "the admin-supported Kids types and the database constraint must remain identical",
);
for (const type of KIDS_CONTENT_TYPES) {
  assert.equal(isKidsContentType(type), true, `supported Kids type ${type} must pass validation`);
}
assert.equal(isKidsContentType("unsupported"), false, "unknown Kids content types must fail validation");
assert.equal(isKidsContentPubliclyVisible({ type: "story", metadata: { age_appropriate: true } }), true, "age-approved Kids stories remain publicly visible");
assert.equal(isKidsContentPubliclyVisible({ type: "story", metadata: { age_appropriate: false } }), false, "rejected Kids stories must not remain publicly visible");
assert.equal(isKidsContentPubliclyVisible({ type: "story", metadata: {} }), false, "legacy stories without explicit age approval must remain private until reviewed");
assert.equal(isKidsContentPubliclyVisible({ type: "unknown", metadata: {} }), false, "unsupported content types must not be exposed through the public Kids resolver");
assert.equal(isKidsContentPubliclyVisible({ type: "game", metadata: {} }), true, "non-story Kids content keeps its existing publication contract");

const approvedStaticKidsFallback = prepareKidsFallbackContent(kidsContent);
const explicitlyApprovedStaticStories = kidsContent.filter(
  (item) => item.type === "story" && item.metadata?.age_appropriate === true,
);
assert.equal(
  approvedStaticKidsFallback.filter((item) => item.type === "story").length,
  explicitlyApprovedStaticStories.length,
  "static fallback must retain only stories that already carry explicit age approval",
);
assert.equal(
  approvedStaticKidsFallback.some((item) => item.type === "story" && item.metadata?.age_appropriate !== true),
  false,
  "static fallback preparation must never manufacture age approval for unreviewed stories",
);
// The refusal path used to be kept exercised by requiring the SHIPPED bundle to hold one
// unreviewed story - `kidsContent.some(item => item.type === "story" && item.metadata
// ?.age_appropriate !== true)`. That was a guard pinned to a fixture living in the product data,
// and on 2026-12-22 the owner approved every bundled story, so the assertion forbade the product
// from ever being fully approved. The coverage is the property, not the bundle's contents: an
// unreviewed story is refused, and it is refused whatever the bundle happens to hold. So the
// unreviewed story is built here, as a legacy object with no metadata at all, and both layers are
// driven with it - the visibility rule and the fallback preparation that must not manufacture an
// approval for it.
const legacyUnreviewedStory = {
  slug: "legacy-unreviewed-story",
  title_ar: "قصة لم تُراجع بعد",
  title_en: "A story nobody has reviewed",
  type: "story" as const,
  age_group: "6-8" as const,
  content_ar: "محتوى بلا موافقة مسجلة على السن.",
};
assert.equal(
  isKidsContentPubliclyVisible(legacyUnreviewedStory),
  false,
  "an unreviewed legacy story must be refused by the visibility rule",
);
assert.equal(
  prepareKidsFallbackContent([legacyUnreviewedStory]).length,
  0,
  "an unreviewed legacy story must never enter the static fallback",
);
assert.equal(
  prepareKidsFallbackContent([...kidsContent, legacyUnreviewedStory]).some(
    (item) => item.slug === "legacy-unreviewed-story",
  ),
  false,
  "the fallback must drop the unreviewed story even beside an approved bundle",
);
assert.deepEqual(
  buildKidsStoryAgeReviewPatch({ reviewNote: "unsafe" }, true, false, "2026-11-14T13:00:00.000Z"),
  { metadata: { reviewNote: "unsafe", age_appropriate: false }, published: false, updated_at: "2026-11-14T13:00:00.000Z" },
  "rejecting an already-published Kids story must atomically unpublish it without deleting its content",
);
assert.deepEqual(
  buildKidsStoryAgeReviewPatch({ reviewNote: "approved" }, true, true, "2026-11-14T13:00:00.000Z"),
  { metadata: { reviewNote: "approved", age_appropriate: true }, published: true, updated_at: "2026-11-14T13:00:00.000Z" },
  "approving an already-published Kids story may preserve publication",
);
assert.equal(
  buildKidsStoryAgeReviewPatch({}, false, true, "2026-11-14T13:00:00.000Z").published,
  false,
  "age approval must not publish a previously unpublished Kids story",
);

assert.equal(normalizeKidsVideoEmbedUrl("https://www.youtube.com/embed/dQw4w9WgXcQ"), "https://www.youtube.com/embed/dQw4w9WgXcQ", "standard HTTPS YouTube embed URLs must remain supported");
assert.equal(normalizeKidsVideoEmbedUrl("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"), "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "privacy-enhanced YouTube embeds must remain supported");
for (const unsafeUrl of [
  "javascript:alert(1)",
  "http://www.youtube.com/embed/dQw4w9WgXcQ",
  "https://www.youtube.com/shorts/dQw4w9WgXcQ",
  "https://www.youtube.com.evil.test/embed/dQw4w9WgXcQ",
  "https://evil.test/embed/dQw4w9WgXcQ",
  "https://user@www.youtube.com/embed/dQw4w9WgXcQ",
  "https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1",
]) {
  assert.equal(normalizeKidsVideoEmbedUrl(unsafeUrl), null, `unsafe Kids video URL must be rejected: ${unsafeUrl}`);
}

const databaseItems = [
  { slug: "story-live", type: "story", metadata: { age_appropriate: true }, source: "database" },
];
const fallbackItems = [
  { slug: "story-live", type: "story", metadata: { age_appropriate: true }, source: "fallback" },
  { slug: "story-unpublished", type: "story", source: "fallback" },
  { slug: "story-inactive", type: "story", source: "fallback" },
  { slug: "story-static-only", type: "story", metadata: { age_appropriate: true }, source: "fallback" },
];
const knownDatabaseSlugs = new Set(["story-live", "story-unpublished", "story-inactive"]);

assert.deepEqual(
  mergeKidsContentWithFallback(databaseItems, fallbackItems, knownDatabaseSlugs),
  [
    { slug: "story-live", type: "story", metadata: { age_appropriate: true }, source: "database" },
    { slug: "story-static-only", type: "story", metadata: { age_appropriate: true }, source: "fallback" },
  ],
  "database-backed unpublished or inactive slugs must not be resurrected by static fallback",
);
assert.equal(
  getFallbackKidsContentBySlug("story-unpublished", fallbackItems, knownDatabaseSlugs),
  null,
  "an unpublished database slug must return no static fallback",
);
assert.equal(
  getFallbackKidsContentBySlug("story-inactive", fallbackItems, knownDatabaseSlugs),
  null,
  "an inactive database slug must return no static fallback",
);
assert.equal(
  getFallbackKidsContentBySlug("story-static-only", fallbackItems, knownDatabaseSlugs)?.slug,
  "story-static-only",
  "curated static-only content remains available when no database row owns the slug",
);

const publicFallbackItems = [
  { slug: "approved-story", type: "story", metadata: { age_appropriate: true } },
  { slug: "unapproved-story", type: "story", metadata: { age_appropriate: false } },
  { slug: "legacy-story", type: "story", metadata: {} },
  { slug: "public-game", type: "game", metadata: {} },
];
assert.deepEqual(
  mergeKidsContentWithFallback([], publicFallbackItems, new Set()),
  [publicFallbackItems[0], publicFallbackItems[3]],
  "only age-approved stories and non-story Kids content may be returned publicly",
);
assert.equal(
  getFallbackKidsContentBySlug("unapproved-story", publicFallbackItems, new Set()),
  null,
  "unapproved fallback stories must not be exposed by detail lookup",
);
assert.equal(
  getFallbackKidsContentBySlug("legacy-story", publicFallbackItems, new Set()),
  null,
  "legacy fallback stories without explicit age approval must remain private",
);
assert.deepEqual(
  parseKidsQuizData("{\"questions\":[{\"text\":\"من ربك؟\",\"options\":[\"الله\",\"غير ذلك\"],\"correctAnswer\":0}]}"),
  { questions: [{ text: "من ربك؟", options: ["الله", "غير ذلك"], correctAnswer: 0 }] },
  "valid Kids quiz JSON must normalize into the shape consumed by the detail page",
);
assert.throws(
  () => parseKidsQuizData("{\"questions\":[{\"q\":\"من ربك؟\",\"answers\":[\"الله\"],\"reward\":\"نجمة\"}]}"),
  /بيانات اللعبة/,
  "the former placeholder shape must be rejected instead of saving a quiz that renders empty",
);
assert.throws(
  () => parseKidsQuizData("{\"questions\":[{\"text\":\"من ربك؟\",\"options\":[\"الله\",\"غير ذلك\"],\"correctAnswer\":2}]}"),
  /بيانات اللعبة/,
  "quiz answers must point to an existing option",
);

const localizedQuiz = {
  questions: [{
    text: "من ربك؟",
    options: ["الله", "غير ذلك"],
    correctAnswer: 0,
    textEn: "Who is your Lord?",
    optionsEn: ["Allah", "Something else"],
  }],
};
assert.deepEqual(
  getKidsQuizQuestions(localizedQuiz, true),
  [{ text: "Who is your Lord?", options: ["Allah", "Something else"], correctAnswer: 0 }],
  "the English player must receive a complete translation with the same option indexes as the Arabic question",
);
assert.deepEqual(getKidsQuizQuestions({ questions: [{ ...localizedQuiz.questions[0], textEn: "   " }] }, true), [], "blank English question text must not render as an empty prompt");
assert.deepEqual(getKidsQuizQuestions({ questions: [{ ...localizedQuiz.questions[0], optionsEn: [] }] }, true), [], "an empty English option list must not pass Array.every vacuously");
assert.deepEqual(getKidsQuizQuestions({ questions: [{ ...localizedQuiz.questions[0], optionsEn: ["Allah"] }] }, true), [], "English options must preserve the Arabic option count and answer index");
assert.deepEqual(getKidsQuizQuestions({ questions: [{ ...localizedQuiz.questions[0], optionsEn: ["Allah", "   "] }] }, true), [], "blank translated answer choices must be rejected");
assert.deepEqual(getKidsQuizQuestions({ questions: [{ text: "  ", options: ["A", "B"], correctAnswer: 0 }] }, false), [], "blank legacy Arabic questions must not render");

const adminAction = stripComments(readFileSync("src/app/(ar)/admin/kids/actions.ts", "utf8"));
const adminManager = stripComments(readFileSync("src/features/admin/components/kids-content-manager.tsx", "utf8"));
const imageField = stripComments(readFileSync("src/features/admin/components/cloudinary-image-upload-field.tsx", "utf8"));
const cloudinaryUploadRoute = stripComments(readFileSync("src/app/api/admin/cloudinary/image/route.ts", "utf8"));

assert.ok(adminAction.includes("isKidsContentType(type)"), "the Kids admin action must use the shared supported-type contract");
const typeLabelsStart = adminManager.indexOf("const typeLabels: Record<KidsContentType, string> = {");
const typeLabelsEnd = adminManager.indexOf("\n};", typeLabelsStart);
const typeLabelsSource = adminManager.slice(typeLabelsStart, typeLabelsEnd);
const managerTypes = typeLabelsSource.split("\n").map((line) => line.trim().match(/^([a-z_]+):/)?.[1]).filter(Boolean);
assert.deepEqual(managerTypes, [...KIDS_CONTENT_TYPES], "the Kids admin selector must expose exactly the shared supported content types");
assert.ok(adminManager.includes("isKidsContentType(type) ? typeLabels[type] : type"), "type-count labels must narrow database strings before indexing the shared type map");
assert.ok(adminManager.includes("isKidsContentType(item.type) ? typeLabels[item.type] : item.type"), "record labels must narrow database strings before indexing the shared type map");

assert.ok(adminManager.includes('fileName="featured_image_file"'), "the Kids form must submit the selected file to its validated server action");
assert.ok(imageField.includes("name={fileName}"), "the image field must include the server-action file input name");
assert.equal(imageField.includes("fetch("), false, "Kids media must not upload before the server validates the slug");
assert.match(adminManager, /<Field name="content_en" label="المحتوى بالإنجليزية \(اختياري\)" textarea/,
  "the Kids admin form must expose the optional English body that the public English locale requires");
assert.ok(adminAction.includes('content_en: value(formData, "content_en")'),
  "the Kids admin action must persist the English body supplied by the form");

// The detail surface is the route file plus the client component it renders; the client moved
// out of page.tsx into kids-detail-client.tsx on 2026-12-15 and the detail logic moved with it.
const kidsDetailPage = [
  stripComments(readFileSync("src/app/(ar)/kids/[slug]/page.tsx", "utf8")),
  stripComments(readFileSync("src/app/(ar)/kids/[slug]/kids-detail-client.tsx", "utf8")),
].join("\n");
const kidsQuizValidation = stripComments(readFileSync("src/features/kids/services/kids-content-validation.ts", "utf8"));
const kidsDetailLayout = stripComments(readFileSync("src/app/(ar)/kids/[slug]/layout.tsx", "utf8"));
// The sitemap's entries are built in lib/seo/sitemap-entries and served by the route, and this guard is
// about the builder's behaviour - that Kids URLs come from the visibility-aware resolver with a stable
// canonical locale - not about which file holds it. It reads both, so the assertion survives the builder
// moving between them, which it did on 19 December when the sitemap bake gave the builder a second caller.
const kidsSitemap = [stripComments(readFileSync("src/lib/seo/sitemap-entries.ts", "utf8")), stripComments(readFileSync("src/app/sitemap.ts", "utf8"))].join("\n");
const kidsDetailApi = stripComments(readFileSync("src/app/api/kids/content/[slug]/route.ts", "utf8"));
const kidsContentApi = stripComments(readFileSync("src/app/api/kids/content/route.ts", "utf8"));
const kidsVideosApi = stripComments(readFileSync("src/app/api/kids/videos/route.ts", "utf8"));
const kidsVideoListPage = stripComments(readFileSync("src/app/(ar)/kids/videos/page.tsx", "utf8"));
const kidsVideoDetailPage = stripComments(readFileSync("src/app/(ar)/kids/videos/[slug]/page.tsx", "utf8"));
assert.ok(kidsVideoListPage.includes("getKidsGeneratedVideos(60)") && kidsVideoListPage.includes(".catch((error) => {"), "the public Kids video list must recover from Supabase read failures instead of returning HTTP 500");
assert.ok(kidsVideoListPage.includes("videosUnavailable") && kidsVideoListPage.includes("مكتبة الفيديوهات غير متاحة مؤقتًا"), "the Kids video list must distinguish an unavailable backend from a genuinely empty library");
assert.ok(kidsVideoDetailPage.includes("type KidsVideoLookup =") && kidsVideoDetailPage.includes("status: \"loaded\"") && kidsVideoDetailPage.includes("status: \"error\""), "the Kids detail loader must distinguish a database miss from a backend failure");
assert.ok(kidsVideoDetailPage.includes("return { status: \"loaded\", video: await getKidsGeneratedVideoBySlug(slug) }") && kidsVideoDetailPage.includes("return { status: \"error\" }"), "the detail loader must preserve successful null results and report thrown service failures separately");
assert.ok(kidsVideoDetailPage.includes("if (result.status === \"error\")") && kidsVideoDetailPage.includes("تعذر تحميل الفيديو مؤقتًا") && kidsVideoDetailPage.includes("الفيديو غير موجود"), "the public detail page must not disguise backend outages as missing content");
assert.ok(kidsVideoDetailPage.includes("result.status === \"error\" ? \"الفيديو غير متاح مؤقتًا\""), "metadata must distinguish transient lookup errors from genuine missing videos");

assert.match(kidsVideoDetailPage, /sandbox="allow-scripts allow-same-origin allow-presentation"/, "the public Kids video detail iframe must be sandboxed to the trusted player capabilities");
assert.match(kidsVideoDetailPage, /referrerPolicy="strict-origin-when-cross-origin"/, "the public Kids video detail iframe must not leak full referrer paths");
assert.match(kidsVideoDetailPage, /loading="lazy"/, "the public Kids video detail iframe must load lazily");

assert.ok(kidsVideosApi.includes("loadKidsSocialQueueRows(requestIds"), "the Kids video feed must read the complete paginated Kids social history");
assert.ok(kidsVideosApi.includes("status=eq.completed"), "only completed generation requests may supply public Kids story metadata");
assert.ok(kidsVideosApi.includes("isKidsVideoGenerationRequestContent(content)"), "linked request text must be validated as Kids content before it is exposed");
assert.ok(
  kidsVideosApi.includes("classifyKidsVideoGenerationRequestId"),
  "the Kids feed must classify generation request IDs before constructing Supabase filters",
);
assert.deepEqual(
  classifyKidsVideoGenerationRequestId("123e4567-e89b-42d3-a456-426614174000"),
  { kind: "valid", id: "123e4567-e89b-42d3-a456-426614174000" },
  "a valid UUID must be normalized and admitted to the bounded request lookup",
);
assert.deepEqual(classifyKidsVideoGenerationRequestId(null), { kind: "missing" });
assert.deepEqual(classifyKidsVideoGenerationRequestId(undefined), { kind: "missing" });
assert.deepEqual(classifyKidsVideoGenerationRequestId(""), { kind: "missing" });
for (const invalidId of [
  "not-a-uuid",
  "  ",
  "123e4567-e89b-42d3-a456-426614174000,evil",
  "123e4567-e89b-02d3-a456-426614174000",
  "123e4567-e89b-42d3-0456-426614174000",
  123,
  {},
]) {
  assert.deepEqual(
    classifyKidsVideoGenerationRequestId(invalidId),
    { kind: "invalid" },
    "malformed request IDs must never enter the Kids feed Supabase filters",
  );
}
assert.ok(
  kidsVideosApi.includes('return state.kind === "valid" ? [state.id] : [];') &&
    kidsVideosApi.includes('const requestId = requestIdState.kind === "valid" ? requestIdState.id : "";') &&
    kidsVideosApi.includes('const socialQueueRows = requestIdState.kind === "valid"') &&
    kidsVideosApi.includes("socialQueueByRequestId.get(requestId)"),
  "only validated UUIDs may be used for request and social queue lookups",
);
assert.ok(kidsVideosApi.includes("resolveKidsVideoSocialPublication"), "the Kids video feed must aggregate all original and supplemental social queue rows");
assert.ok(kidsVideosApi.includes("socialPublicationReadStatus"), "the Kids feed must expose whether its social publication state was verified");
assert.ok(kidsVideosApi.includes("socialQueueReadSucceeded = true"), "stored social badges must be used only after a successful live queue read");
assert.ok(kidsVideosApi.includes("Promise.allSettled"), "a social queue read failure must be distinguishable from a legitimate empty result");
assert.doesNotMatch(kidsVideosApi, /status=in\.\(published,partial\)/, "queued, processing and failed supplemental rows must participate in live publication reconciliation");

// All queue states are read so live failed/pending rows can override stale catalog metadata.


assert.equal(isKidsVideoGenerationRequestContent({ audience: "kids", type: "kids_story_episode" }), true);
assert.equal(isKidsVideoGenerationRequestContent({ sourceType: "story", type: "story" }), true, "the validated legacy story source contract must remain supported when no audience is recorded");
assert.equal(isKidsVideoGenerationRequestContent({ audience: "general", sourceType: "story", type: "story" }), false, "an explicitly general story must never be treated as Kids content");
assert.equal(isKidsVideoGenerationRequestContent({ audience: "adult", sourceType: "story", type: "story" }), false, "an explicitly non-Kids audience must fail closed");
assert.equal(isKidsVideoGenerationRequestContent({ audience: "general", sourceType: "article", type: "article" }), false);
assert.equal(isKidsVideoGenerationRequestContent(null), false);
assert.equal(isPublicKidsVideoSocialQueueRow({ content_type: "kids_video", status: "published", target_platforms: ["youtube"], published_at: "2026-11-11T12:00:00.000Z", metadata: { audience: "kids" } }), true);
assert.equal(isPublicKidsVideoSocialQueueRow({
  content_type: "kids_video",
  status: "partial",
  target_platforms: ["youtube"],
  published_at: "2026-11-11T12:00:00.000Z",
  metadata: { audience: "kids", platformResults: { youtube: { ok: true, remoteId: "yt-video-123" } } },
}), true, "partial rows are public only when a requested platform has a confirmed remote ID");
assert.equal(isPublicKidsVideoSocialQueueRow({
  content_type: "kids_video",
  status: "partial",
  published_at: "2026-11-11T12:00:00.000Z",
  metadata: { audience: "kids", platformResults: {} },
}), false, "retryable partial rows with no confirmed platform publication must remain private");
assert.equal(isPublicKidsVideoSocialQueueRow({
  content_type: "kids_video",
  status: "partial",
  published_at: null,
  metadata: { audience: "kids", platformResults: { youtube: { ok: true, remoteId: "yt-video-123" } } },
}), false, "a partial row without a publication timestamp must remain private");
for (const status of ["queued", "processing", "failed"]) {
  assert.equal(isPublicKidsVideoSocialQueueRow({ content_type: "kids_video", status, metadata: { audience: "kids" } }), false, `${status} social drafts must not be exposed through the public Kids feed`);
}
assert.equal(isPublicKidsVideoSocialQueueRow({ content_type: "written_post", status: "published", metadata: { audience: "kids" } }), false);
assert.equal(isPublicKidsVideoSocialQueueRow({ content_type: "kids_video", status: "published", metadata: { audience: "general" } }), false);

const deletedYoutubeRow = {
  status: "published",
  target_platforms: ["youtube", "facebook"],
  metadata: {
    audience: "kids",
    platformResults: {
      youtube: { ok: true, remoteId: "yt-video-123" },
      facebook: { ok: true, remoteId: "fb-video-123" },
    },
    platformDeletions: {
      youtube: { status: "deleted", remoteId: "yt-video-123" },
    },
  },
};
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms(deletedYoutubeRow),
  ["facebook"],
  "a confirmed remote deletion must remove only that platform from the public Kids publication badge",
);

const retriedOtherPlatformAfterDeletion = {
  ...deletedYoutubeRow,
  published_at: "2026-11-11T12:10:00.000Z",
  metadata: {
    ...deletedYoutubeRow.metadata,
    platformDeletions: {
      youtube: {
        status: "deleted",
        remoteId: "yt-video-123",
        deletedAt: "2026-11-11T12:06:00.000Z",
      },
    },
  },
};
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms(retriedOtherPlatformAfterDeletion),
  ["facebook"],
  "a later retry on another platform must not resurrect a deleted provider post when the shared row timestamp advances",
);

const republishedWithOlderSharedTimestamp = {
  ...retriedOtherPlatformAfterDeletion,
  published_at: "2026-11-11T12:00:00.000Z",
  metadata: {
    ...retriedOtherPlatformAfterDeletion.metadata,
    platformResults: {
      ...retriedOtherPlatformAfterDeletion.metadata.platformResults,
      youtube: { ok: true, remoteId: "yt-video-789" },
    },
  },
};
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms(republishedWithOlderSharedTimestamp),
  ["youtube", "facebook"],
  "a new provider post ID must supersede the deletion record for the old post even when the shared row timestamp is older",
);
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms({
    ...deletedYoutubeRow,
    metadata: {
      ...deletedYoutubeRow.metadata,
      platformDeletions: {
        youtube: { status: "deleted" },
        facebook: { status: "deleted" },
      },
    },
  }),
  [],
  "when every remote post is deleted, the Kids feed must not report any platform as published",
);
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms({
    status: "published",
    target_platforms: ["youtube", "facebook"],
    metadata: { audience: "kids", platformDeletions: { youtube: { status: "deleted", deletedAt: "2026-11-11T12:06:00.000Z" } } },
  }),
  ["facebook"],
  "legacy published rows without a result ledger must still exclude platforms with confirmed deletion records",
);
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms({
    status: "published",
    target_platforms: ["youtube"],
    metadata: { audience: "kids", platformResults: { youtube: { ok: false, remoteId: null } } },
  }),
  [],
  "an explicit failed result ledger must not fall back to optimistic target_platforms",
);
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms({
    status: "published",
    target_platforms: ["youtube"],
    metadata: {
      audience: "kids",
      platformResults: { youtube: { ok: true, remoteId: "yt-held", requiresReconciliation: true } },
    },
  }),
  [],
  "a platform awaiting manual reconciliation must not be advertised as a confirmed Kids publication",
);
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms({
    status: "published",
    target_platforms: ["youtube"],
    metadata: { audience: "kids", platformResults: { facebook: { ok: true, remoteId: "fb-not-targeted" } } },
  }),
  [],
  "a result ledger entry outside target_platforms must not create a public Kids badge",
);
const legacyArraySuccessRow = {
  status: "published",
  target_platforms: ["youtube", "facebook"],
  published_at: "2026-11-11T12:00:00.000Z",
  metadata: {
    audience: "kids",
    platformResults: [
      { platform: "youtube", ok: true, remoteId: "yt-array-123" },
      { platform: "facebook", ok: false, remoteId: null, error: "temporary provider failure" },
    ],
  },
};
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms(legacyArraySuccessRow),
  ["youtube"],
  "legacy array-shaped result ledgers must expose only platforms with confirmed remote IDs",
);
assert.equal(
  isPublicKidsVideoSocialQueueRow({ ...legacyArraySuccessRow, content_type: "kids_video" }),
  true,
  "a confirmed legacy array-shaped publication must remain visible in the Kids feed",
);
assert.deepEqual(
  resolveKidsVideoSocialPublication([{ ...legacyArraySuccessRow, content_type: "kids_video" }], null, true),
  { status: "partial", platforms: ["youtube"], publishedAt: "2026-11-11T12:00:00.000Z" },
  "array-shaped partial results must not be promoted to all requested platforms",
);
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms({
    ...legacyArraySuccessRow,
    metadata: {
      audience: "kids",
      platformResults: [{ platform: "youtube", ok: false, remoteId: null, error: "provider failure" }],
    },
  }),
  [],
  "a non-empty array result ledger with no confirmed delivery must not fall back to target_platforms",
);

const socialPublisherSource = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
const kidsCatalogPolicySource = stripComments(readFileSync("src/features/social/services/kids-social-catalog-reconciliation.ts", "utf8"));
const kidsSocialSyncStart = socialPublisherSource.indexOf("async function syncKidsSocialPublicationToCatalog");
const kidsSocialSyncEnd = socialPublisherSource.indexOf("async function markKidsCatalogSyncState", kidsSocialSyncStart);
const kidsSocialSyncSource = kidsSocialSyncStart >= 0 && kidsSocialSyncEnd > kidsSocialSyncStart
  ? socialPublisherSource.slice(kidsSocialSyncStart, kidsSocialSyncEnd)
  : "";
assert.match(
  kidsCatalogPolicySource,
  /normalizeSocialPlatformResults\(item\.metadata\?\.platformResults\)/,
  "Kids catalog synchronization must normalize legacy object/array result ledgers before deriving publication state",
);
assert.match(
  kidsSocialSyncSource,
  /resolveKidsSocialCatalogPublicationSnapshot\(queueItem\)/,
  "the catalog writer must consume the tested publication snapshot instead of duplicating result parsing",
);

const originalYoutubeQueueRow = {
  content_type: "kids_video",
  status: "published",
  target_platforms: ["youtube"],
  published_at: "2026-11-11T12:00:00.000Z",
  metadata: { audience: "kids", platformResults: { youtube: { ok: true, remoteId: "yt-video-123" } } },
};
const supplementalFacebookQueueRow = {
  content_type: "kids_video",
  status: "published",
  target_platforms: ["facebook"],
  published_at: "2026-11-11T12:05:00.000Z",
  metadata: { audience: "kids", platformResults: { facebook: { ok: true, remoteId: "fb-video-456" } } },
};
assert.deepEqual(
  resolveKidsVideoSocialPublication([supplementalFacebookQueueRow, originalYoutubeQueueRow], null, true),
  { status: "published", platforms: ["youtube", "facebook"], publishedAt: "2026-11-11T12:05:00.000Z" },
  "a newer supplemental row must not hide a confirmed platform from the original Kids video queue row",
);
const pendingSupplementalRow = {
  ...supplementalFacebookQueueRow,
  status: "queued",
  published_at: null,
  metadata: { audience: "kids", platformResults: {} },
};
const partialWithoutPublishedAt = {
  content_type: "kids_video",
  status: "partial",
  target_platforms: ["youtube"],
  published_at: null,
  metadata: { audience: "kids", platformResults: { youtube: { ok: true, remoteId: "yt-video-unversioned" } } },
};
assert.equal(isPublicKidsVideoSocialQueueRow(partialWithoutPublishedAt), false, "a partial row without a publication timestamp must remain private");
assert.equal(resolveKidsVideoSocialPublication([partialWithoutPublishedAt], null, true), null, "an unversioned remote success must not create a public platform badge");
assert.deepEqual(
  resolveKidsVideoSocialPublication([pendingSupplementalRow, originalYoutubeQueueRow], null, true),
  { status: "partial", platforms: ["youtube"], publishedAt: "2026-11-11T12:00:00.000Z" },
  "a pending supplemental target must not erase the original confirmed publication",
);
const deletedYoutubeSupplementalRow = {
  content_type: "kids_video",
  status: "partial",
  target_platforms: ["youtube"],
  published_at: null,
  metadata: { audience: "kids", platformDeletions: { youtube: { status: "deleted", deletedAt: "2026-11-11T12:06:00.000Z" } } },
};
assert.equal(
  resolveKidsVideoSocialPublication([originalYoutubeQueueRow, deletedYoutubeSupplementalRow], null, true),
  null,
  "a confirmed deletion in any supplemental row must override an older success for that platform",
);
const republishedYoutubeQueueRow = {
  ...originalYoutubeQueueRow,
  published_at: "2026-11-11T12:10:00.000Z",
  metadata: { audience: "kids", platformResults: { youtube: { ok: true, remoteId: "yt-video-789" } } },
};
assert.deepEqual(
  resolveKidsVideoSocialPublication([
    republishedYoutubeQueueRow,
    originalYoutubeQueueRow,
    deletedYoutubeSupplementalRow,
  ], null, true),
  { status: "published", platforms: ["youtube"], publishedAt: "2026-11-11T12:10:00.000Z" },
  "a later confirmed republish must supersede an older confirmed deletion for the same platform",
);
const republishedAfterDeletionSameRow = {
  ...originalYoutubeQueueRow,
  published_at: "2026-11-11T12:10:00.000Z",
  metadata: {
    audience: "kids",
    platformResults: { youtube: { ok: true, remoteId: "yt-video-789" } },
    platformDeletions: { youtube: { status: "deleted", deletedAt: "2026-11-11T12:06:00.000Z" } },
  },
};
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms(republishedAfterDeletionSameRow),
  ["youtube"],
  "a later publication on a reused queue row must supersede an older deletion record",
);
assert.deepEqual(
  resolveKidsVideoSocialPublication([republishedAfterDeletionSameRow], null, true),
  { status: "published", platforms: ["youtube"], publishedAt: "2026-11-11T12:10:00.000Z" },
  "same-row republishing must preserve the latest confirmed remote publication",
);

const oldRemoteDeletion = {
  status: "deleted",
  remoteId: "yt-video-123",
  deletedAt: "2026-11-11T12:06:00.000Z",
};
assert.equal(
  isSocialPlatformDeletionCurrent(oldRemoteDeletion, null, "2026-11-11T12:10:00.000Z"),
  false,
  "an older deletion with a known provider ID must not hide a later legacy delivery whose current remote ID is absent",
);
assert.equal(
  isSocialPlatformDeletionCurrent(oldRemoteDeletion, "yt-video-123", "2026-11-11T12:10:00.000Z"),
  true,
  "an exact matching provider ID remains deleted even when a shared queue timestamp advances",
);
assert.equal(
  isSocialPlatformDeletionCurrent(oldRemoteDeletion, "yt-video-789", "2026-11-11T12:00:00.000Z"),
  false,
  "a deletion for a different provider ID must not hide the current delivery",
);
assert.equal(
  isSocialPlatformDeletionCurrent({ status: "deleted", remoteId: "yt-video-123" }, null, "not-a-timestamp"),
  true,
  "missing or invalid timestamps must fail closed when no current provider ID can disambiguate the delivery",
);

const legacyRepublishedAfterRemoteDeletion = {
  ...originalYoutubeQueueRow,
  published_at: "2026-11-11T12:10:00.000Z",
  metadata: {
    audience: "kids",
    platformDeletions: { youtube: oldRemoteDeletion },
  },
};
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms(legacyRepublishedAfterRemoteDeletion),
  ["youtube"],
  "a later legacy Kids publication must not be hidden by an older deletion record that contains only the previous provider ID",
);
const sameRemoteIdStillDeleted = {
  ...originalYoutubeQueueRow,
  metadata: {
    audience: "kids",
    platformResults: { youtube: { ok: true, remoteId: "yt-video-123" } },
    platformDeletions: { youtube: oldRemoteDeletion },
  },
};
assert.deepEqual(
  getConfirmedPublicKidsVideoSocialPlatforms(sameRemoteIdStillDeleted),
  [],
  "a confirmed deletion must still hide the exact provider delivery it removed",
);

for (const explicitLedger of [
  {},
  [],
  "malformed",
  [
    { platform: "youtube", ok: false, remoteId: null, error: "first delivery result" },
    { platform: "youtube", ok: true, remoteId: "yt-duplicate-success" },
  ],
  {
    youtube: { ok: true, remoteId: "yt-manual-review", requiresReconciliation: true },
  },
]) {
  const rowWithExplicitEmptyOrMalformedLedger = {
    ...originalYoutubeQueueRow,
    metadata: {
      audience: "kids",
      platformResults: explicitLedger,
    },
  };
  assert.deepEqual(
    getConfirmedPublicKidsVideoSocialPlatforms(rowWithExplicitEmptyOrMalformedLedger),
    [],
    "an explicit empty or malformed result ledger must not fall back to target_platforms",
  );
}
const sameTimestampPublication = {
  ...originalYoutubeQueueRow,
  published_at: "2026-11-11T12:06:00.000Z",
};
const sameTimestampDeletedRow = {
  ...deletedYoutubeSupplementalRow,
  metadata: {
    audience: "kids",
    platformDeletions: {
      youtube: { status: "deleted", deletedAt: "2026-11-11T12:06:00.000Z" },
    },
  },
};
assert.equal(
  resolveKidsVideoSocialPublication([sameTimestampDeletedRow, sameTimestampPublication], null, true),
  null,
  "a publication at the exact deletion timestamp must not resurrect a deleted Kids social post",
);
assert.equal(
  resolveKidsVideoSocialPublication([sameTimestampPublication, sameTimestampDeletedRow], null, true),
  null,
  "equal-timestamp publication/deletion resolution must be independent of queue row order",
);
const storedLegacyPublication = { status: "published", platforms: ["youtube"], publishedAt: "2026-11-10T12:00:00.000Z" };
assert.equal(
  resolveKidsVideoSocialPublication([], storedLegacyPublication, false),
  null,
  "a failed live queue read must not resurrect a stale catalog publication badge",
);
assert.deepEqual(
  resolveKidsVideoSocialPublication([], storedLegacyPublication, true),
  storedLegacyPublication,
  "a successful empty live query may retain the legacy catalog fallback",
);
assert.equal(
  resolveKidsVideoSocialPublication([{
    content_type: "kids_video",
    status: "failed",
    target_platforms: ["youtube"],
    published_at: null,
    metadata: { audience: "kids", platformResults: {} },
  }], storedLegacyPublication, true),
  null,
  "a live failed queue row must override stale catalog publication metadata",
);

const kidsSocialPostsApi = stripComments(readFileSync("src/app/api/kids/social-posts/route.ts", "utf8"));
// The route asked `process.env.VERCEL_ENV === "production"`, and VERCEL_ENV is never set on
// Cloudflare Workers, so in production the route took the preview branch and answered an empty
// feed: a misconfiguration presented as legitimate emptiness. The rule this asserts is that the
// route tells production apart from preview, not which expression it uses to do it, so it accepts
// either the old comparison or the shared environment helper.
assert.match(
  kidsSocialPostsApi,
  /(?:process\.env\.VERCEL_ENV === "production"|isProductionDeployment\(\))/,
  "a missing service-role key must be visible in production",
);
assert.match(kidsSocialPostsApi, /status: 503/, "a missing production service-role key must not silently produce an empty Kids posts feed");
assert.match(kidsSocialPostsApi, /return NextResponse\.json\(\[\]/, "preview and development may retain their intentional empty-feed fallback");
assert.equal(
  (kidsSocialPostsApi.match(/requireSupabaseRows</g) ?? []).length,
  2,
  "Kids social queue and source lookups must reject malformed/empty HTTP bodies instead of returning a false empty feed",
);
const kidsHomePage = stripComments(readFileSync("src/app/(ar)/kids/page.tsx", "utf8"));
const kidsVideoService = stripComments(readFileSync("src/features/videos/services/videos.ts", "utf8"));
const kidsVideoSocialDetailService = stripComments(readFileSync("src/features/social/services/kids-video-social-detail.ts", "utf8"));
const kidsSocialQueryService = stripComments(readFileSync("src/features/social/services/kids-video-social-query.ts", "utf8"));
assert.match(kidsVideoService, /resolveKidsVideoSocialPublicationForDetail/);
assert.match(kidsVideoSocialDetailService, /loadKidsSocialQueueRows\(\[requestIdState\.id\], request\)/, "the Kids video detail route must reconcile every page of live social queue history using a validated request UUID");
assert.match(kidsVideoSocialDetailService, /reason: "queue_read_failed"/, "the Kids video detail must preserve an explicit unavailable state when the queue read fails");
assert.match(kidsSocialQueryService, /metadata->>audience=eq\.kids/, "the shared Kids social queue reader must never use general-audience rows");
assert.match(kidsSocialQueryService, /order=created_at\.desc,id\.desc/, "the shared Kids social queue reader must use a stable keyset order");
assert.match(kidsSocialQueryService, /KIDS_SOCIAL_QUEUE_MAX_ROWS = 5_000/, "an oversized social history must fail closed instead of returning a truncated badge");
assert.doesNotMatch(kidsVideoService, /limit=600/, "the Kids video detail must not silently truncate supplemental publication history");
assert.match(kidsVideoService, /socialPublication:\s*socialPublicationResolution\.publication[\s\S]*socialPublicationReadStatus:\s*socialPublicationResolution\.status/, "the Kids video detail response must replace stale catalog badges and preserve read availability");
assert.match(kidsVideoDetailPage, /نص منشور مُجهّز/, "unpublished generated copy must be labelled as prepared copy, not a published post");
assert.match(kidsVideoDetailPage, /لم يتم نشره بعد/, "the Kids video detail page must state when a generated caption has no confirmed platform delivery");
assert.match(kidsVideoDetailPage, /تعذر التحقق من حالة النشر/, "the Kids video detail page must not label an unavailable social queue as unpublished");
const kidsGamesAdminPage = stripComments(readFileSync("src/app/(ar)/admin/kids/games/page.tsx", "utf8"));
const kidsLevelsAdminPage = stripComments(readFileSync("src/app/(ar)/admin/kids/levels/page.tsx", "utf8"));
const kidsContentData = stripComments(readFileSync("src/features/kids/data/content.ts", "utf8"));

assert.match(adminAction, /age_appropriate: ageAppropriate/);
assert.ok(adminAction.includes("buildKidsStoryAgeReviewPatch"), "age-review rejection must use the tested publication-state transition");
assert.ok(adminAction.includes('revalidatePath("/api/kids/social-posts")') && adminAction.includes('revalidatePath("/sitemap-index.xml")'), "age-review decisions must invalidate public Kids social and sitemap caches");
assert.match(adminAction, /if \(!Array\.isArray\(existingSlug\)/, "Kids slug preflight must reject malformed PostgREST responses before media upload");
assert.match(adminAction, /!Array\.isArray\(saved\)\s*\|\|\s*saved\.length !== 1/, "Kids inserts must verify exactly one returned row before reporting success");
assert.match(adminManager, /if \(!Array\.isArray\(rowsResult\.value\)\)/, "Kids admin list must not treat malformed row data as a successful empty list");
const imageUploadPosition = adminAction.indexOf("await uploadCloudinaryImage");
assert.ok(imageUploadPosition > 0, "Kids image upload path must remain present");
const storyApprovalPosition = adminAction.indexOf('if (type === "story" && published && !ageAppropriate)');
assert.ok(storyApprovalPosition > 0 && storyApprovalPosition < imageUploadPosition, "unapproved Kids stories must be rejected before publication or media upload");
const videoRequiredPosition = adminAction.indexOf('if (type === "video" && !videoUrl)');
assert.ok(videoRequiredPosition > 0 && videoRequiredPosition < imageUploadPosition, "video content must require a validated YouTube embed before media upload");
const duplicateSlugCheckPosition = adminAction.indexOf("/rest/v1/kids_content?select=id&slug=eq.");
assert.ok(
  duplicateSlugCheckPosition > 0 && duplicateSlugCheckPosition < imageUploadPosition,
  "duplicate Kids slugs must be rejected before uploading media",
);
assert.doesNotMatch(adminAction, /on_conflict=slug|resolution=merge-duplicates/, "the add-only Kids form must never silently overwrite an existing published slug");
assert.ok(adminAction.includes('requestedPublicId = slug + "-" + randomUUID()') && adminAction.includes("publicId: requestedPublicId"), "each Kids upload must use a unique Cloudinary asset id");
const mediaPermissionPosition = adminAction.indexOf('requireAdminPermission("media.manage")');
assert.ok(mediaPermissionPosition > 0 && mediaPermissionPosition < imageUploadPosition, "image upload must retain the media.manage permission gate");
assert.ok(adminAction.includes("audit event unavailable after content save"), "audit failure must not report a committed Kids insert as failed or skip cache revalidation");
assert.ok(cloudinaryUploadRoute.includes("randomUUID()"), "generic Cloudinary uploads must use collision-resistant default public ids");
assert.ok(cloudinaryUploadRoute.includes("audit event unavailable after upload"), "audit failure must not report a completed media upload as failed");
assert.ok(cloudinaryUploadRoute.includes("4 * 1024 * 1024"), "the generic upload route must stay within the Vercel request-body ceiling");
assert.ok(cloudinaryUploadRoute.includes("حجم الصورة يجب ألا يتجاوز 4 ميجابايت."), "the generic upload validation message must match its enforced 4 MB limit");
assert.equal(cloudinaryUploadRoute.includes("8 ميجابايت"), false, "the upload route must not advertise a size that the server rejects");
assert.ok(adminManager.includes('supabaseServerAdminCount("kids_content")'), "the Kids admin total must come from an exact database count rather than the 300-row sample");
assert.ok(adminManager.includes("totalCount !== null ? totalCount"), "the Kids admin total must distinguish an unavailable count from zero");
assert.ok(adminManager.includes("آخر 300 سجل"), "the Kids admin list must disclose its bounded sample size");
assert.ok(adminManager.includes('{ok ? totalCount === null ? `عرض ${rows.length} سجل؛ الإجمالي غير متاح` : `عرض ${rows.length} من ${totalCount} سجل` : "غير متاح"}'), "the Kids list must distinguish displayed sample size from total rows");
// The empty state moved into AdminTable, which chooses between "unavailable" and "empty" from the
// `unavailable` prop. The property is the same one: an empty read and a failed read must not look alike.
assert.ok(adminManager.includes("unavailable={!ok}"), "the Kids table must be told when the read failed");
assert.ok(adminManager.includes('emptyTitle="لا توجد سجلات في قاعدة البيانات حتى الآن."'), "the Kids table must carry its own empty title");
const adminTableSource = stripComments(readFileSync("src/features/admin/components/ui/admin-table.tsx", "utf8"));
assert.ok(adminTableSource.includes('unavailable ? "البيانات غير متاحة حاليًا." : emptyTitle'), "AdminTable must prefer the unavailable message over the empty one");
assert.ok(adminManager.includes('label="بيانات الاختبار (مطلوبة عند اختيار نوع اختبار)"'), "the quiz field must explain that quiz records require structured questions");
const mediaAssetLimits = stripComments(readFileSync("src/features/media/services/media-asset-limits.ts", "utf8"));
assert.ok(imageField.includes("MAX_MEDIA_IMAGE_BYTES") && mediaAssetLimits.includes("3 * 1024 * 1024"), "the Kids server-action upload must use the shared 3 MB limit below the 4 MB action body limit");

assert.ok(
  adminAction.indexOf("const quizData = type === \"quiz\" ? parseKidsQuizData(value(formData, \"quiz_data\")) : null;") < imageUploadPosition,
  "invalid quiz JSON must be rejected before uploading an image",
);
const quizRequiredPosition = adminAction.indexOf("if (type === \"quiz\" && !quizData)");
assert.ok(quizRequiredPosition > 0 && quizRequiredPosition < imageUploadPosition, "a quiz record must require a valid non-empty question set before media upload");
assert.match(adminAction, /formData\.get\("age_appropriate"\) === "on"/, "age approval must be true only for a checked checkbox");
assert.match(adminAction, /formData\.get\("published"\) === "on"/, "publication must be true only for a checked checkbox");
assert.match(adminAction, /if \(published \|\| ageAppropriate\) await requireAdminStepUp\("content\.publish"/, "publishing a Kids item or approving its age suitability must require the dedicated content.publish permission and MFA step-up");
assert.doesNotMatch(adminAction, /formData\.has\("(?:age_appropriate|published)"\)/, "false checkbox values must never be interpreted as approval or publication");
assert.match(adminAction, /const quizData = type === "quiz" \? parseKidsQuizData[\s\S]*?: null;/, "non-quiz Kids records must not persist quiz metadata");
assert.ok(
  adminAction.indexOf("if (type === \"game\" && !isRegisteredGameId(gameId))") < imageUploadPosition,
  "an invalid game registry ID must be rejected before uploading an image",
);
assert.match(adminManager, /name="age_appropriate"/);
assert.match(adminManager, /automationApprovalRequiredCount/);
assert.match(adminManager, /اعتماد ملاءمة القصة للعمر قبل النشر/);
assert.ok(adminManager.includes('label="رابط فيديو تعليمي (مطلوب عند اختيار نوع فيديو)"'), "the admin UI must identify the required video URL for video content");
assert.match(adminManager, /"text":"من ربك؟","options":\["الله","غير ذلك"\],"correctAnswer":0/, "the admin quiz example must match the Kids detail player contract");
assert.doesNotMatch(adminManager, /"q":|"answers":/, "the admin quiz example must not use unsupported question keys");
assert.doesNotMatch(kidsDetailPage, /getKidsItemBySlug/, "the client must not resurrect a static fallback after the visibility-aware API returns 404");
assert.match(kidsDetailPage, /getKidsQuizQuestions/, "the detail page must use the tested localized quiz validator");
assert.match(kidsDetailPage, /if \(!contentSlug\)/, "the detail loader must use its normalized slug consistently");
assert.match(kidsDetailPage, /slug: contentSlug/, "the detail page must pass its normalized slug to the loader");
assert.match(
  stripComments(readFileSync("src/lib/kids/content-detail-loader.ts", "utf8")),
  /encodeURIComponent\(slug\)/,
  "the detail request must encode the normalized slug it was given",
);
assert.match(kidsDetailPage, /\}, \[contentSlug, isEnglish\]\);/, "the detail loader dependencies must include every captured slug and locale value");
assert.match(kidsDetailPage, /setContent\(null\)/, "a hidden or unavailable database slug must remain unavailable in the detail page");
assert.match(kidsQuizValidation, /Number\.isInteger\(correctAnswer\)[\s\S]*?correctAnswer >= options\.length/, "the shared Kids quiz validator must reject out-of-range answers");
assert.match(kidsDetailPage, /getKidsQuizQuestions/, "the detail page must use the tested localized quiz validator");
// The resolver, not the exact argument list: the read is cacheable now (a no-store read throws
// inside this route's static generation context), and pinning the closing parenthesis made a
// correct call look like a different resolver. A different resolver still fails this.
// The resolver, not the exact argument list: the read is cacheable now (a no-store read throws
// inside this route's static generation context), and one read now serves both the metadata and
// the layout body through cache(), so the route names the shared resolver rather than the raw
// reader. A different resolver still fails this.
assert.match(kidsDetailLayout, /getKidsDetailContent\(slug\)/, "SEO metadata must use the same visibility-aware resolver as the page");
assert.doesNotMatch(kidsDetailLayout, /getKidsContentBySlug\(/, "the route must read through the shared per-request resolver, not the raw reader");
assert.match(kidsDetailLayout, /title:\s*item\.title_ar\s*\|\|\s*item\.title_en/, "Kids SEO metadata must use the localized KidsItem title fields");
assert.doesNotMatch(kidsDetailLayout, /item\.title(?!_)/, "Kids SEO metadata must not reference a non-existent generic title field");
assert.ok(kidsDetailLayout.includes("robots: { index: false, follow: false }"), "hidden or unavailable Kids slugs must not be indexed as generic 200 pages");
// Three states, three assertions. This was one line - `if (!item) notFound()` - because the
// layout flattened every outcome into "no item", and on 2026-12-22 that turned a database it
// could not reach into a page it said did not exist: /kids served 200 with 126 KB while every
// item under it answered 404, including slugs that are in the bundled content and need no row.
//
// HIDDEN and ABSENT stay 404s - hiding existence is deliberate and must not become a 500 that
// leaks the row. A FAILED read is its own third state: neither a 404 nor a 200 carrying a
// "not found" card. kids-detail-read-cost.test.ts forces that failure through a mocked fetch,
// because a guard that waits for the project to be restricted passes by accident the day it is
// fixed.
assert.equal(classifyKidsDetailRead({ ok: true, item: { slug: "hidden-story" } }), "item");
assert.equal(classifyKidsDetailRead({ ok: true, item: null }), "missing");
assert.equal(classifyKidsDetailRead({ ok: false, error: new Error("Supabase REST 402") }), "unavailable");
assert.match(kidsDetailLayout, /outcome === "missing"\) notFound\(\)/, "hidden or absent Kids slugs must resolve as 404s before rendering the client page");
assert.match(kidsDetailLayout, /outcome === "unavailable"\) return <KidsUnavailableCard/, "a read that failed must answer its own state, not the not-found page");
assert.doesNotMatch(kidsDetailLayout, /if \(!item\) notFound\(\)/, "a failed read must not be flattened into a missing page again");
assert.ok(kidsSitemap.includes('getKidsContent("ar")'), "the sitemap must source Kids URLs through the visibility-aware resolver with a stable canonical locale");
assert.equal(kidsSitemap.includes("getKidsContent()"), false, "the sitemap must not vary its Kids URL inventory by the requesting visitor locale");
assert.ok(kidsSitemap.includes("`/kids/${item.slug}`"), "active published Kids content must have discoverable sitemap entries");
assert.match(kidsContentData, /content_ar:\s*row\.content_ar\s*\?\?\s*row\.summary_ar/, "Kids metadata must map the live summary_ar field into the shared content model");
assert.doesNotMatch(kidsDetailLayout, /supabaseServerAnonRequest/, "SEO metadata must not bypass database visibility checks");
assert.match(kidsDetailApi, /private, no-store/, "Kids detail responses must not serve stale content after deactivation or age-review changes");
for (const [name, route] of [["Kids list", kidsContentApi], ["Kids videos", kidsVideosApi], ["Kids social posts", kidsSocialPostsApi]]) {
  assert.ok(route.includes("private, no-store"), `${name} responses must not keep deactivated or age-rejected content in a shared CDN cache`);
  assert.equal(route.includes("stale-while-revalidate"), false, `${name} responses must not serve stale visibility decisions`);
}
assert.ok(kidsHomePage.includes("useState<KidsItem[]>([])"), "the public Kids home page must not render static fallback records before database visibility is checked");
assert.equal(kidsHomePage.includes("useState(kidsContent)"), false, "static fallback data must come through the visibility-aware server resolver");
assert.ok(kidsHomePage.includes('setContentStatus("error")'), "the Kids home page must fail closed when its visibility-aware list request fails");
assert.ok(kidsHomePage.includes("contentStatus === \"ready\" && featuredContent.length > 0"), "the Kids home page must wait for the verified list before rendering content cards");
const homeTypeLabelsStart = kidsHomePage.indexOf("const contentTypeLabels = {");
const homeTypeLabelsEnd = kidsHomePage.indexOf("} as const;", homeTypeLabelsStart);
const homeTypeLabelsSource = kidsHomePage.slice(homeTypeLabelsStart, homeTypeLabelsEnd);
const homeIconStart = kidsHomePage.indexOf("const contentTypeIcons:");
const homeIconEnd = kidsHomePage.indexOf("\n};", homeIconStart);
const homeIconSource = kidsHomePage.slice(homeIconStart, homeIconEnd);
for (const type of KIDS_CONTENT_TYPES) {
  assert.ok(homeTypeLabelsSource.includes(type + ":"), "the Kids home page must label every supported content type");
  assert.ok(homeIconSource.includes(type + ":"), "the Kids home page must provide an icon for every supported content type");
}
assert.match(kidsHomePage, /contentItems\.filter\(\(item\) => isKidsContentType\(item\.type\)\)/, "the Kids home page must include every supported published content type");
assert.match(kidsHomePage, /const visibleContent = featuredContent\.slice\(0, visibleContentCount\)/, "the Kids home page must page through the full published content list");
assert.match(kidsHomePage, /visibleContent\.map\(/, "the Kids home page must render the currently visible database-backed content");
assert.match(kidsHomePage, /visibleContent\.length < featuredContent\.length/, "the Kids home page must expose a continuation while content remains");
assert.match(kidsHomePage, /setVisibleContentCount\(\(count\) => Math\.min\(count \+ 12, featuredContent\.length\)\)/, "the Kids home page must reveal the next bounded content batch");
assert.doesNotMatch(kidsHomePage, /featuredContent\.map\(/, "the Kids home page must not bypass its bounded visible-content slice");
assert.doesNotMatch(kidsHomePage, /\.slice\(0,\s*6\)/, "the Kids home page must not silently hide all but six database records");
assert.match(kidsHomePage, /generatedKidsStatus/);
assert.match(kidsHomePage, /kidsWrittenPostsStatus/);
assert.match(kidsHomePage, /setGeneratedKidsStatus\("error"\)/);
assert.match(kidsHomePage, /setKidsWrittenPostsStatus\("error"\)/);
assert.match(kidsHomePage, /role="alert"/);
assert.match(kidsHomePage, /if \(!response\.ok\) throw new Error/);
const kidsVideoListStart = kidsVideoService.indexOf("export async function getKidsGeneratedVideos");
const kidsVideoDetailStart = kidsVideoService.indexOf("export async function getKidsGeneratedVideoBySlug", kidsVideoListStart);
const kidsVideoListSource = kidsVideoListStart >= 0 && kidsVideoDetailStart > kidsVideoListStart
  ? kidsVideoService.slice(kidsVideoListStart, kidsVideoDetailStart)
  : "";
const kidsVideoDetailEnd = kidsVideoService.indexOf("export async function getInternalGeneratedVideos", kidsVideoDetailStart);
const kidsVideoDetailSource = kidsVideoDetailStart >= 0 && kidsVideoDetailEnd > kidsVideoDetailStart
  ? kidsVideoService.slice(kidsVideoDetailStart, kidsVideoDetailEnd)
  : "";
assert.match(kidsVideoListSource, /Supabase is not configured; Kids generated videos are unavailable/);
assert.match(kidsVideoListSource, /Kids generated video query returned an invalid row set/);
assert.doesNotMatch(kidsVideoListSource, /\.catch\(\(\) => \[\]\)/);
assert.match(kidsVideoDetailSource, /Supabase is not configured; Kids generated video details are unavailable/);
assert.match(kidsVideoDetailSource, /Kids generated video detail query returned an invalid row set/);
assert.doesNotMatch(kidsVideoDetailSource, /\.catch\(\(\) => \[\]\)/);
assert.ok(kidsGamesAdminPage.includes('supabaseServerAdminCount("kids_games")'), "the Kids games total must use an exact count rather than the 100-row sample");
assert.ok(kidsGamesAdminPage.includes("منشور / مميز (عدد دقيق)"), "published/featured game counts must be exact counts, not the 100-row sample");
assert.ok(kidsGamesAdminPage.includes('supabaseServerAdminCount("kids_games", { column: "published", value: "true" })') &&
  kidsGamesAdminPage.includes('supabaseServerAdminCount("kids_games", { column: "featured", value: "true" })'),
  "published and featured counts must come from exact status-filtered counts");
assert.ok(kidsGamesAdminPage.includes("آخر 100 سجل"), "the game comparison table must disclose its bounded sample size");
assert.ok(kidsGamesAdminPage.includes('gamesResult.status === "fulfilled" && missingRuntime.length > 0'), "runtime mismatch warnings must not be inferred from a failed games query");
assert.ok(kidsGamesAdminPage.includes('gamesResult.status === "fulfilled" && missingDatabase.length > 0'), "missing database game warnings must only appear after a successful read");
// The ternary became a named flag when the table moved to the shared component; the distinction it
// protects is the same one: an unreadable games list must not read as a missing game.
assert.ok(kidsLevelsAdminPage.includes("gamesReadable ?") && kidsLevelsAdminPage.includes("لعبة غير معروفة") && kidsLevelsAdminPage.includes("غير متاح"), "level rows must distinguish unavailable game metadata from a real missing game");
assert.ok(kidsLevelsAdminPage.includes("gamesReadable"), "the levels table must decide from the games read result");

assert.match(adminManager, /name="published" type="checkbox" defaultChecked=\{false\}/, "Kids content must default to draft until an editor explicitly publishes it");
const service = stripComments(readFileSync("src/features/kids/services/kids-content.ts", "utf8"));
const kidsSearchMigration = stripSqlComments(readFileSync("supabase/migrations/20261208210000_kids_content_in_the_library_search.sql", "utf8"));
const offlineExporter = stripComments(readFileSync("scripts/export-offline-content.mjs", "utf8"));
type OfflineKidsRow = {
  type?: string;
  slug?: string;
  metadata?: { age_appropriate?: unknown };
};
type OfflineManifest = {
  datasets?: { kids?: { count?: number } };
  routes?: unknown[];
};
const offlineKidsSnapshot = JSON.parse(readFileSync("public/offline-content/v1/kids.json", "utf8")) as OfflineKidsRow[];
const offlineManifest = JSON.parse(readFileSync("public/offline-content/v1/manifest.json", "utf8")) as OfflineManifest;
assert.match(service, /published=eq\.true&is_active=eq\.true/, "public Kids queries must include active state");
assert.match(service, /select=\*&published=eq\.true&is_active=eq\.true/, "the Kids page must preserve every active published content type");
const kidsVisibilitySource = stripComments(readFileSync("src/features/kids/services/kids-content-visibility.ts", "utf8"));
assert.match(kidsVisibilitySource, /metadata\.age_appropriate === true/, "public Kids story visibility must require explicit age-suitability approval");
assert.ok(
  kidsContentServiceSource.includes("prepareKidsFallbackContent(dedupeBySlug(kidsContent))"),
  "static fallback must pass through the explicit age-approval filter before public use",
);
assert.doesNotMatch(
  kidsContentServiceSource,
  /age_appropriate:\s*true/,
  "static fallback preparation must never manufacture an age-approval flag",
);
assert.ok(kidsContentServiceSource.includes("FALLBACK_KIDS_CONTENT.find"), "fallback detail lookup must use the same age-approved curated list");
assert.match(service, /isKidsContentPubliclyVisible/, "public Kids services must reject unsupported types even when the database RLS policy is unavailable");
assert.match(service, /FALLBACK_KIDS_CONTENT\.filter\(isKidsContentPubliclyVisible\)/, "static fallback lists must apply the same supported-type visibility gate");
assert.match(service, /if \(!fallback \|\| !isKidsContentPubliclyVisible\(fallback\)\) return null/, "static fallback detail routes must not bypass supported-type visibility");
assert.doesNotMatch(service, /type=eq\.story/, "the Kids page must not regress to a story-only database feed");
assert.match(service, /supabaseServerAdminRequest[\s\S]*?select=slug/, "fallback visibility must consult database-owned slugs");
assert.match(service, /mergeKidsContentWithFallback\(database\.items, FALLBACK_KIDS_CONTENT, database\.knownSlugs\)/);
assert.match(service, /getFallbackKidsContentBySlug\(cleanSlug, FALLBACK_KIDS_CONTENT, database\.knownSlugs\)/);
assert.equal(offlineKidsSnapshot.some((item: OfflineKidsRow) => item.type === "story" && item.metadata?.age_appropriate !== true), false, "the committed offline Kids corpus must not contain unapproved stories");
assert.equal(offlineManifest.datasets?.kids?.count, offlineKidsSnapshot.length, "the offline manifest must match the filtered Kids corpus count");
assert.ok(offlineManifest.routes?.every((route: unknown) => {
  const match = typeof route === "string" ? route.match(/^\/kids\/([^/]+)$/) : null;
  const item = match ? offlineKidsSnapshot.find((row: OfflineKidsRow) => row.slug === match[1]) : null;
  return !item || item.type !== "story" || item.metadata?.age_appropriate === true;
}), "offline route inventory must not include a path to an unapproved story still present in the corpus");
assert.match(offlineExporter, /previousKidsRows[\s\S]*blockedKidsRoutes/, "offline refresh must remember previously exported unapproved story routes");
assert.match(offlineExporter, /rows = rows\.filter\(\(row\) => row && \(row\.type !== 'story' \|\| row\.metadata\?\.age_appropriate === true\)\)/, "offline refresh must filter unapproved stories even when a service-role key bypasses RLS");
assert.match(offlineExporter, /const blockedRoutes = new Set\(\[\.\.\.blockedKidsRoutes, \.\.\.blockedPublishedContentRoutes\]\)/, "offline refresh must merge Kids and published-content route revocations");
assert.match(offlineExporter, /previous\.routes\.filter\(\(route\) => !blockedRoutes\.has\(route\)\)/, "offline refresh must remove routes for unapproved stories");
// The companion reaches Kids content through public.search_library now, so the contract lives in
// the function that serves it rather than in a query string in the retriever: the rows admitted
// are the same ones the Kids pages show, and an unapproved story is not among them.
assert.match(kidsSearchMigration, /from public\.kids_content t, q[\s\S]*?t\.published and t\.is_active/, "AI retrieval must only use active, published Kids content");
assert.match(kidsSearchMigration, /\(t\.type <> 'story' or t\.metadata->>'age_appropriate' = 'true'\)/, "AI retrieval must only use age-approved Kids stories");

const migration = stripSqlComments(readFileSync("supabase/migrations/20261110212000_kids_content_public_read_respects_active_state.sql", "utf8"));
assert.match(migration, /drop policy if exists "kids_content_public_read"/i);
assert.match(migration, /published\s+is\s+true[\s\S]*is_active\s+is\s+true/i, "public Kids RLS must require published and active content");
assert.match(migration, /kids_content\.published\s+is\s+true[\s\S]*kids_content\.is_active\s+is\s+true/i, "the share counter must use the same published and active visibility contract");
assert.match(migration, /type\s*<>\s*'story'[\s\S]*metadata->>'age_appropriate'\s*=\s*'true'/i, "public Kids RLS must require age approval for stories");
assert.match(migration, /kids_content\.type\s*<>\s*'story'[\s\S]*kids_content\.metadata->>'age_appropriate'\s*=\s*'true'/i, "the share counter must use the same age-approved story visibility contract");

assert.match(migration, /security invoker\s+set search_path = ''/i, "the service-role share counter must use invoker privileges and an empty search path");
assert.doesNotMatch(migration, /security definer/i, "public share-count code must not introduce a definer entry point");



const offlineKidsRows = normalizeOfflineKidsRows([
  { id: "approved-story", slug: "approved-story", title_ar: "قصة معتمدة", title_en: "Approved story", type: "story", age_group: "6-8", content_ar: "نص", content_en: "Text", published: true, is_active: true, metadata: { age_appropriate: true } },
  { id: "unapproved-story", slug: "unapproved-story", title_ar: "قصة غير معتمدة", type: "story", age_group: "6-8", content_ar: "نص", published: true, is_active: true, metadata: { age_appropriate: false } },
  { id: "legacy-story", slug: "legacy-story", title_ar: "قصة قديمة", type: "story", age_group: "6-8", content_ar: "نص", published: true, is_active: true, metadata: {} },
  { id: "inactive-game", slug: "inactive-game", title_ar: "لعبة غير نشطة", type: "game", age_group: "6-8", content_ar: "نص", published: true, is_active: false, metadata: {} },
  { id: "unpublished-game", slug: "unpublished-game", title_ar: "لعبة غير منشورة", type: "game", age_group: "6-8", content_ar: "نص", published: false, is_active: true, metadata: {} },
  { id: "missing-published", slug: "missing-published", title_ar: "نشر غير محدد", type: "game", age_group: "6-8", content_ar: "نص", is_active: true, metadata: {} },
  { id: "missing-active", slug: "missing-active", title_ar: "تفعيل غير محدد", type: "game", age_group: "6-8", content_ar: "نص", published: true, metadata: {} },
  { id: "public-game", slug: "public-game", title_ar: "لعبة", title_en: "Game", type: "game", age_group: "6-8", content_ar: "نص", content_en: "Text", published: true, is_active: true, metadata: {} },
], "ar");
assert.deepEqual(
  offlineKidsRows.map((item) => item.slug),
  ["approved-story", "public-game"],
  "offline Kids fallback must expose only published active supported content and explicitly age-approved stories",
);
assert.deepEqual(
  normalizeOfflineKidsRows([
    { id: "arabic-only", slug: "arabic-only", title_ar: "عربي فقط", type: "story", age_group: "6-8", content_ar: "نص", published: true, is_active: true, metadata: { age_appropriate: true } },
  ], "en"),
  [],
  "English offline Kids content must require both an English title and body",
);
const kidsHomeOfflineSource = stripComments(readFileSync("src/app/(ar)/kids/page.tsx", "utf8"));
const kidsDetailOfflineSource = [
  stripComments(readFileSync("src/app/(ar)/kids/[slug]/page.tsx", "utf8")),
  stripComments(readFileSync("src/app/(ar)/kids/[slug]/kids-detail-client.tsx", "utf8")),
].join("\n");
assert.match(kidsHomeOfflineSource, /if \(!response\.ok\) \{[\s\S]*?setContentStatus\("error"\)[\s\S]*?return;/,
  "authoritative HTTP errors must remain unavailable rather than restoring stale Kids content");
assert.match(kidsHomeOfflineSource, /getOfflineKidsContent\(isEnglish \? "en" : "ar"\)/,
  "the Kids home page must use the validated offline snapshot after a network failure");
assert.match(kidsHomeOfflineSource, /shouldUseOfflineKidsContentForNetworkError\(error\)/,
  "the Kids home page must gate offline fallback on a fetch/body transport error");
assert.doesNotMatch(kidsHomeOfflineSource, /\.catch\(loadOfflineContent\)/,
  "malformed or invalid successful responses must not trigger offline fallback");
assert.match(kidsDetailOfflineSource, /getOfflineKidsContentBySlug\(contentSlug, isEnglish \? "en" : "ar"\)/,
  "the Kids detail page must resolve its slug from the validated offline snapshot after a network failure");
assert.match(kidsDetailOfflineSource, /offlineAllowedForNetworkError: shouldUseOfflineKidsContentForNetworkError/,
  "the Kids detail page must gate offline fallback on a fetch/body transport error");
// The decision tree moved into the loader so it can be driven with a request that never
// settles. The transport gate and the fail-closed rule are asserted on the loader, and
// their behaviour is exercised in kids-content-detail-never-hangs.test.ts.
const kidsDetailLoaderSourceForFallback = stripComments(readFileSync("src/lib/kids/content-detail-loader.ts", "utf8"));
assert.match(kidsDetailLoaderSourceForFallback, /offlineAllowedForNetworkError\(error\)[\s\S]*?fromOffline/,
  "the detail loader must gate offline fallback on a fetch/body transport error");
assert.doesNotMatch(kidsDetailOfflineSource, /catch \(error\)[\s\S]*?getOfflineKidsContentBySlug/,
  "unexpected detail-processing errors must fail closed rather than restoring an offline copy");


const kidsSocialQueueRows = (page: number, count: number) => Array.from({ length: count }, (_, index) => {
  const sequence = page * 500 + index;
  return {
    id: "queue-row-" + String(sequence).padStart(5, "0"),
    content_id: "video-request-1",
    content_type: "kids_video",
    body: "Kids caption",
    target_platforms: ["youtube"],
    status: "published",
    published_at: "2026-11-13T11:00:00.000Z",
    created_at: new Date(Date.UTC(2026, 10, 13, 12, 0, 0) - sequence * 1000).toISOString(),
    metadata: { audience: "kids" },
  };
});
const kidsSocialQueueRequests: string[] = [];
const completeKidsSocialHistory = await loadKidsSocialQueueRows(
  ["video-request-1", "video-request-1", "video-request-2"],
  async <T>(path: string) => {
    kidsSocialQueueRequests.push(path);
    const pageIndex = kidsSocialQueueRequests.length - 1;
    return (pageIndex === 0
      ? kidsSocialQueueRows(0, 500)
      : kidsSocialQueueRows(1, 101)) as T;
  },
);
assert.equal(completeKidsSocialHistory.length, 601, "Kids publication reconciliation must read beyond the former 600-row truncation boundary");
assert.equal(kidsSocialQueueRequests.length, 2, "Kids social history must fetch every page until a short page is returned");
assert.ok(kidsSocialQueueRequests[0].includes("metadata->>audience=eq.kids"), "Kids social history must remain scoped to Kids-only queue rows");
assert.ok(kidsSocialQueueRequests[0].includes("order=created_at.desc,id.desc"), "Kids social history must use a deterministic keyset order");
assert.ok(kidsSocialQueueRequests[1].includes("&or="), "later Kids social history pages must continue after the last created_at/id cursor");
assert.ok(kidsSocialQueueRequests[0].includes("limit=500"), "Kids social history must use bounded pages");
assert.deepEqual(
  await loadKidsSocialQueueRows([], async () => {
    throw new Error("an empty request-ID set must not query Supabase");
  }),
  [],
  "an empty Kids video request set must avoid an unnecessary queue read",
);

let oversizedPage = 0;
await assert.rejects(
  loadKidsSocialQueueRows(
    ["video-request-1"],
    async <T>() => kidsSocialQueueRows(oversizedPage++, 500) as T,
  ),
  /exceeded the safe scan limit/,
  "an oversized Kids social history must fail closed instead of silently truncating deletion or publication evidence",
);
assert.equal(oversizedPage, 11, "the bounded Kids history scan must detect rows beyond its 5,000-row safety limit");

const kidsVideoPublicReadMigration = stripSqlComments(readFileSync("supabase/migrations/20261114210000_restrict_public_kids_video_read_to_qa_passed.sql", "utf8"));
assert.match(kidsVideoPublicReadMigration, /DROP POLICY IF EXISTS videos_public_read ON public\.videos/i);
assert.match(kidsVideoPublicReadMigration, /CREATE POLICY videos_public_read[\s\S]*?TO anon, authenticated[\s\S]*?published IS TRUE/i);
assert.match(kidsVideoPublicReadMigration, /metadata IS NULL/i);
assert.match(kidsVideoPublicReadMigration, /jsonb_typeof\(metadata\) = 'object'/i);
assert.match(kidsVideoPublicReadMigration, /metadata->>'audience' IS NULL/i);
assert.match(kidsVideoPublicReadMigration, /metadata->>'audience' = 'general'/i);
assert.match(kidsVideoPublicReadMigration, /metadata->>'audience' = 'kids'/i);
assert.doesNotMatch(
  kidsVideoPublicReadMigration,
  /lower\(btrim\(coalesce\(metadata->>'audience', ''\)\)\) <> 'kids'/i,
  "unknown and malformed audience values must fail closed instead of being treated as general",
);
assert.match(kidsVideoPublicReadMigration, /metadata->>'generator' = 'zikr_internal_video_factory'/);
assert.match(kidsVideoPublicReadMigration, /metadata->>'kidsVideoQaStatus' = 'passed'/);
assert.match(kidsVideoPublicReadMigration, /metadata->'automatedVideoQa'->>'status' = 'passed'/);
assert.doesNotMatch(
  kidsVideoPublicReadMigration,
  /DELETE FROM public\.videos|TRUNCATE TABLE public\.videos|DROP TABLE public\.videos/i,
  "Kids video visibility hardening must preserve every existing video row",
);
const publicVideoService = stripComments(readFileSync("src/features/videos/services/videos.ts", "utf8"));
assert.match(publicVideoService, /metadata->>audience=eq\.kids/);
assert.match(publicVideoService, /metadata->>generator=eq\.zikr_internal_video_factory/);
assert.match(publicVideoService, /metadata->>kidsVideoQaStatus=eq\.passed/);
assert.match(publicVideoService, /metadata->automatedVideoQa->>status=eq\.passed/);

// ---------------------------------------------------- the story age gate, asserted both ways
//
// The owner approved the bundled stories on 2026-12-22 (Telegram message 223348354, «اه عادي»),
// and that approval is recorded in the content file next to the stories it covers. Two directions,
// because either one alone lets the gate rot: every bundled story now carries the flag, and a story
// WITHOUT one is still refused - so a story added later cannot ride in on this approval.
const bundledStories = kidsContent.filter((item) => item.type === "story");
assert.ok(bundledStories.length > 0, "the bundle must hold stories, or this proves nothing");
for (const story of bundledStories) {
  assert.equal(
    story.metadata?.age_appropriate,
    true,
    `the bundled story ${story.slug} must carry the approval flag itself rather than inherit it`,
  );
  assert.equal(
    isKidsContentPubliclyVisible(story),
    true,
    `the bundled story ${story.slug} must be publicly visible: it carries a recorded approval`,
  );
}
assert.equal(isKidsContentPubliclyVisible({ type: "story" }), false, "a story with no metadata must still be refused");
assert.equal(isKidsContentPubliclyVisible({ type: "story", metadata: {} }), false, "a story with an empty metadata object must still be refused");
assert.equal(isKidsContentPubliclyVisible({ type: "story", metadata: { age_appropriate: false } }), false, "a story explicitly marked not approved must be refused");
assert.equal(
  prepareKidsFallbackContent([{ slug: "later-story", type: "story" }]).length,
  0,
  "a story added later with no approval must not enter the bundled fallback",
);
// And the approval is recorded where the next reader finds it, rather than being an unexplained
// true in a data file.
const kidsContentSource = readFileSync("src/features/kids/data/content.ts", "utf8");
assert.match(kidsContentSource, /223348354/, "the content file must name the message the approval came from");
assert.match(kidsContentSource, /2026-12-22/, "the content file must carry the date of the approval");

console.log("Kids content visibility and fallback contracts passed.");
